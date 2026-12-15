"use client";

import { useEffect, useState } from "react";
import { formatZurich, zurichParts, zurichToUtc } from "@/lib/hub/newsletter-flow";

type Transfer = {
  id: string;
  status: string;
  remoteId: string | null;
  webId: number | null;
  audienceId: string;
  testedAt?: string | Date | null;
  scheduledFor?: string | Date | null;
  sentAt?: string | Date | null;
};
type Audience = { id: string; name: string; members?: number | null };

const quarterHours = Array.from({ length: 96 }, (_, i) =>
  `${String(Math.floor(i / 4)).padStart(2, "0")}:${String((i % 4) * 15).padStart(2, "0")}`);

function mailchimpUrl(t: Transfer) {
  return t.webId ? `https://admin.mailchimp.com/campaigns/show/?id=${t.webId}` : "https://admin.mailchimp.com/campaigns/";
}

async function post(path: string, body: unknown) {
  const response = await fetch(path, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || "Aktion fehlgeschlagen. Bitte erneut versuchen.");
  return data;
}

/**
 * Step 3 after the Mailchimp draft exists: test mail, then send now or schedule.
 * Every send needs a test mail of this draft and an explicit confirmation of
 * list and recipient count; the server checks both again.
 */
export default function NewsletterSend({
  transfer,
  audiences,
  sendingEnabled,
  busy,
  run,
  refresh,
}: {
  transfer: Transfer;
  audiences: Audience[];
  sendingEnabled: boolean;
  busy: boolean;
  run: (action: () => Promise<void | false>, message?: string) => Promise<void>;
  refresh: () => Promise<void>;
}) {
  // Current time, refreshed every 30 s, for validating the planned slot.
  const [now, setNow] = useState(0);
  const [mode, setMode] = useState<"now" | "schedule">("now");
  const [date, setDate] = useState("");
  useEffect(() => {
    const tick = () => setNow(Date.now());
    const frame = requestAnimationFrame(() => {
      tick();
      setDate((value) => value || zurichParts(new Date(Date.now() + 24 * 3600_000)).date);
    });
    const timer = setInterval(tick, 30_000);
    return () => { cancelAnimationFrame(frame); clearInterval(timer); };
  }, []);
  const [time, setTime] = useState("09:00");
  const [confirmed, setConfirmed] = useState(false);
  const list = audiences.find((a) => a.id === transfer.audienceId);
  const members = typeof list?.members === "number" ? list.members : null;
  const listName = list?.name || "Mailchimp-Liste";
  const when = mode === "schedule" ? zurichToUtc(date, time) : null;
  const whenValid = mode === "now" || (!!when && !!now && when.getTime() - now >= 15 * 60_000);
  const open = (
    <a className="quiet" href={mailchimpUrl(transfer)} target="_blank" rel="noopener noreferrer">In Mailchimp öffnen ↗</a>
  );

  if (transfer.status === "SENT")
    return (
      <section className="newsletter-done" aria-label="Versand">
        <p role="status"><strong>✓ Versendet</strong>{transfer.sentAt ? ` am ${formatZurich(transfer.sentAt)}` : ""}.</p>
        <p>Öffnungen und Klicks siehst du in Mailchimp. {open}</p>
      </section>
    );

  if (transfer.status === "SCHEDULED")
    return (
      <section className="newsletter-done" aria-label="Versand">
        <p role="status"><strong>Geplant</strong>{transfer.scheduledFor ? ` für ${formatZurich(transfer.scheduledFor)}` : ""} an «{listName}».</p>
        <p className="muted">Bis dahin kannst du den Versand stoppen. Der Newsletter bleibt als Entwurf in Mailchimp.</p>
        <div className="actions">
          <button type="button" className="secondary" disabled={busy} onClick={() => void run(async () => {
            if (!window.confirm("Geplanten Versand stoppen? Der Newsletter wird nicht versendet.")) return false;
            await post("/api/hub/newsletter-unschedule/" + transfer.id, {});
            await refresh();
          }, "Versand gestoppt. Nichts wurde versendet.")}>Versand stoppen</button>
          {open}
        </div>
      </section>
    );

  if (transfer.status !== "DRAFT")
    return (
      <section className="newsletter-warning" aria-label="Versand">
        <p role="alert"><strong>Status unklar.</strong> Mailchimp hat nicht eindeutig geantwortet. Bitte in Mailchimp nachsehen, bevor du etwas wiederholst.</p>
        <div className="actions">
          <button type="button" className="secondary" disabled={busy || !transfer.remoteId} onClick={() => void run(async () => {
            await post("/api/hub/newsletter-sync/" + transfer.id, {});
            await refresh();
          })}>Status aus Mailchimp lesen</button>
          {open}
        </div>
      </section>
    );

  const tested = !!transfer.testedAt;
  return (
    <>
      <section className="newsletter-done" aria-label="In Mailchimp">
        <p role="status">✓ Als Entwurf in Mailchimp angelegt (Liste «{listName}»). Noch nichts versendet.</p>
        <div className="actions">
          <button type="button" className="secondary" disabled={busy || !transfer.remoteId} onClick={() => void run(async () => {
            if (!window.confirm("Testmail nur an deine eigene Anmeldeadresse senden?")) return false;
            await post("/api/mailchimp/test", { transferId: transfer.id });
            await refresh();
          }, "Testmail angefordert. Bitte Posteingang, Bilder und Links kontrollieren. Kein Versand an die Liste.")}>
            {tested ? "Testmail erneut senden" : "Testmail an mich"}
          </button>
          {open}
        </div>
        {tested && <p className="muted">Testmail gesendet am {formatZurich(transfer.testedAt!)}.</p>}
      </section>

      {!sendingEnabled ? (
        <p className="newsletter-warning">Der Versand aus StudioONE ist auf dem Server ausgeschaltet. Du kannst den Versand in Mailchimp planen.</p>
      ) : (
        <section className="newsletter-send" aria-label="Newsletter versenden">
          <h3>Versenden</h3>
          {!tested && <p className="newsletter-warning">Zuerst eine Testmail an dich senden und kontrollieren. Danach kannst du versenden.</p>}
          <fieldset disabled={!tested || busy}>
            <legend>Wann?</legend>
            <label className="radio"><input type="radio" name="send-mode" checked={mode === "now"}
              onChange={() => { setMode("now"); setConfirmed(false); }} /> Jetzt senden</label>
            <label className="radio"><input type="radio" name="send-mode" checked={mode === "schedule"}
              onChange={() => { setMode("schedule"); setConfirmed(false); }} /> Zu einem bestimmten Zeitpunkt</label>
            {mode === "schedule" && (
              <div className="newsletter-send-when">
                <label>Datum<input type="date" value={date} min={now ? zurichParts(new Date(now)).date : undefined}
                  onChange={(e) => { setDate(e.target.value); setConfirmed(false); }} /></label>
                <label>Uhrzeit (Schweiz)<select value={time} onChange={(e) => { setTime(e.target.value); setConfirmed(false); }}>
                  {quarterHours.map((q) => <option key={q} value={q}>{q}</option>)}
                </select></label>
              </div>
            )}
            {mode === "schedule" && !whenValid && <p role="alert">Bitte einen Zeitpunkt mindestens 15 Minuten in der Zukunft wählen.</p>}
          </fieldset>
          {members === null ? (
            <p role="alert">Die Anzahl Empfänger konnte nicht gelesen werden. Bitte Seite neu laden.</p>
          ) : (
            <label className="check">
              <input type="checkbox" checked={confirmed} disabled={!tested || busy || !whenValid}
                onChange={(e) => setConfirmed(e.target.checked)} />
              Ich habe die Testmail kontrolliert und will den Newsletter {mode === "now" ? "jetzt" : `am ${when ? formatZurich(when) : "…"}`} an {members.toLocaleString("de-CH")} Empfänger der Liste «{listName}» senden.
            </label>
          )}
          <div className="actions">
            <button type="button" disabled={busy || !tested || !confirmed || members === null || !whenValid} onClick={() => void run(async () => {
              const question = mode === "now"
                ? `Newsletter jetzt an ${members} Empfänger senden? Das kann nicht rückgängig gemacht werden.`
                : `Versand für ${when ? formatZurich(when) : ""} an ${members} Empfänger planen?`;
              if (!window.confirm(question)) return false;
              await post("/api/hub/newsletter-send/" + transfer.id, {
                mode, confirmed: true, confirmedRecipients: members,
                ...(mode === "schedule" && when ? { scheduleTime: when.toISOString() } : {}),
              });
              setConfirmed(false);
              await refresh();
            }, mode === "now" ? "Newsletter wird von Mailchimp versendet." : "Versand geplant. Du kannst ihn bis dahin stoppen.")}>
              {mode === "now" ? `Jetzt an ${members?.toLocaleString("de-CH") ?? "…"} Empfänger senden` : "Versand planen"}
            </button>
          </div>
        </section>
      )}
    </>
  );
}
