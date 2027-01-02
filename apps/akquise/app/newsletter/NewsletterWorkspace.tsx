"use client";

import { useEffect, useRef, useState } from "react";
import type { ContentInput } from "@/lib/hub/input";
import { newsletterEditReply, type NewsletterEditReply } from "@/lib/hub/newsletter-edit";
import type { studioState } from "@/lib/studio/service";
import { LibraryPicker } from "../library/Library";
import { uploadNewsletterImage } from "./NewsletterImageField";

type State = Awaited<ReturnType<typeof studioState>>;
type Saved = { id: string; version: number; studioSeriesId: string | null };
type ApplyResult = {
  changed: boolean; repeated?: boolean;
  skipped: { label: string; reason: string }[]; conflicts: string[];
};

async function post(path: string, body: unknown) {
  const response = await fetch("/api/studio/" + path, {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(result.error || "Änderung fehlgeschlagen.");
  return result;
}

const consentKey = "studioone:newsletter-ai-consent";
function storedConsent() {
  try { return localStorage.getItem(consentKey) === "yes"; } catch { return false; }
}
function parseReply(job: { result?: unknown }): NewsletterEditReply | null {
  try { return newsletterEditReply.parse(JSON.parse((job.result as { reply?: string })?.reply || "")); }
  catch { return null; }
}
const reasons: Record<string, string> = {
  IMAGE: "Bild nicht gefunden – bisheriges Bild bleibt",
  LINK: "Link nicht bestätigt – bisheriger Link bleibt",
  UNKNOWN: "Feld nicht vorhanden",
};

type Skipped = ApplyResult["skipped"];
const imageSkipped = (skipped: Skipped) => skipped.some((s) => s.reason === "IMAGE");
/** What a stored answer did not change – the AI text itself may claim otherwise. */
function skippedText(skipped: Skipped) {
  const list = skipped.map((s) => `${s.label} (${reasons[s.reason] || s.reason})`).join("; ");
  return (imageSkipped(skipped)
    ? "Das Bild wurde nicht geändert: Der KI-Assistent kann keine Bilder erstellen oder suchen. Wähle unter «Bild beifügen» ein eigenes Bild. "
    : "") + `Nicht übernommen: ${list}.`;
}
function appliedSkipped(job: { result?: unknown }): Skipped {
  return (job.result as { applied?: { skipped?: Skipped } } | null)?.applied?.skipped || [];
}

/** Message after an AI answer was stored as a new draft version. */
function summary(result: ApplyResult) {
  if (!result.changed && !result.conflicts.length) return "Antwort gespeichert. Am Newsletter musste nichts geändert werden.";
  const parts = ["✓ Gespeichert. Die Vorschau zeigt die neue Fassung."];
  if (result.skipped.length)
    parts.push(skippedText(result.skipped));
  if (result.conflicts.length)
    parts.push(`Deine eigenen Änderungen bleiben: ${result.conflicts.join(", ")}.`);
  return parts.join(" ");
}

/**
 * KI-Assistent for the open newsletter: one large input, automatic saving of
 * the answer, undo, and stored answers that can be applied again without new cost.
 */
export default function NewsletterWorkspace({ value, saved, save, reload, onBusy, onSuggestion, initialMessage = "" }: {
  value: ContentInput;
  saved: Saved | null;
  save: (value: ContentInput) => Promise<Saved>;
  reload: (id: string) => Promise<void>;
  onBusy: (busy: boolean) => void;
  onSuggestion: (target: "subject" | "preheader", text: string) => void;
  initialMessage?: string;
}) {
  const [state, setState] = useState<State | null>(null);
  const [message, setMessage] = useState(initialMessage);
  const [busy, setBusy] = useState(false);
  const running = useRef(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [conflictJob, setConflictJob] = useState("");
  const [confirmed, setConfirmedState] = useState(false);
  const [picker, setPicker] = useState(false);
  const [rights, setRights] = useState(false);
  const [attachOpen, setAttachOpen] = useState(false);
  const [before, setBefore] = useState<ContentInput | null>(null);
  const seriesId = saved?.studioSeriesId || "";

  useEffect(() => {
    // Read the per-browser consent after hydration to avoid a server/client mismatch.
    const id = requestAnimationFrame(() => setConfirmedState(storedConsent()));
    return () => cancelAnimationFrame(id);
  }, []);
  function setConfirmed(next: boolean) {
    setConfirmedState(next);
    try { if (next) localStorage.setItem(consentKey, "yes"); else localStorage.removeItem(consentKey); } catch { /* storage unavailable */ }
  }

  async function refresh(id = seriesId) {
    const response = await fetch("/api/studio/state" + (id ? "?seriesId=" + encodeURIComponent(id) : ""), { cache: "no-store" });
    const next: State & { error?: string } = await response.json();
    if (!response.ok) throw new Error(next.error || "KI-Assistent konnte nicht geladen werden.");
    setState(next);
    return next;
  }
  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/studio/state" + (seriesId ? "?seriesId=" + encodeURIComponent(seriesId) : ""), {
      cache: "no-store", signal: controller.signal,
    }).then(async (response) => {
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "KI-Assistent konnte nicht geladen werden.");
      if (!controller.signal.aborted) setState(result);
    }).catch((e) => { if (!controller.signal.aborted) setError(e.message); });
    return () => controller.abort();
  }, [seriesId]);

  async function perform(action: () => Promise<void>) {
    if (running.current) return;
    running.current = true;
    setBusy(true); onBusy(true); setError(""); setNotice(""); setConflictJob("");
    try { await action(); }
    catch (e) { setError(e instanceof Error ? e.message : "Änderung fehlgeschlagen."); }
    finally { running.current = false; setBusy(false); onBusy(false); }
  }

  async function apply(jobId: string, id: string, session: string, preferAi = false) {
    const result: ApplyResult = await post("newsletter-apply/" + jobId, preferAi ? { preferAi: true } : {});
    await reload(id);
    await refresh(session);
    setNotice(summary(result));
    if (imageSkipped(result.skipped)) setAttachOpen(true);
    if (result.conflicts.length && !preferAi) setConflictJob(jobId);
    // On narrow screens (iPad portrait) the preview sits below: show it.
    if (window.innerWidth <= 1024)
      requestAnimationFrame(() => document.querySelector(".newsletter-write-side")?.scrollIntoView({ block: "start" }));
  }

  async function send() {
    if (!message.trim() || !confirmed || !state?.config.connected) return;
    await perform(async () => {
      // Store pending typing first, so the AI starts from exactly this version.
      const current = await save(value);
      const session = await post("newsletter-session", { id: current.id, version: current.version });
      await reload(current.id);
      setBefore(value);
      const job = await post("jobs", {
        seriesId: session.seriesId, kind: "CHAT", message: message.trim(),
        newsletterEdit: { id: current.id, version: current.version },
        useProjectMemory: false, contentId: null, requestKey: crypto.randomUUID(),
        referenceIds: [], referenceRights: false, referenceTransfer: false, confirmedCosts: true,
      });
      setMessage("");
      await post("run/" + job.id, { confirmedCosts: true });
      const latest = await refresh(session.seriesId);
      const completed = latest.jobs.find((item) => item.id === job.id);
      if (completed?.status !== "SUCCEEDED")
        throw new Error(completed?.error || "Der KI-Assistent arbeitet noch. Bitte «Neu laden» wählen.");
      const reply = parseReply(completed);
      if (reply && !reply.changes.length && !reply.hideSections?.length && !reply.showSections?.length
        && reply.subject === null && reply.preheader === null && !reply.title) {
        // Suggestions or a question: nothing to save.
        await post("newsletter-apply/" + job.id, {});
        await refresh(session.seriesId);
        setBefore(null);
        return;
      }
      await apply(job.id, current.id, session.seriesId);
    });
  }

  async function attachImage(file: File) {
    if (!rights) { setError("Bitte zuerst die Bildrechte bestätigen."); return; }
    await perform(async () => {
      const url = await uploadNewsletterImage(file);
      setMessage((m) => (m.trim() ? m.trim() + "\n" : "Setze dieses Bild als Titelbild ein:\n") + url);
      setNotice("Bild beigefügt. Schreibe dazu, wo es erscheinen soll, und führe den Auftrag aus.");
    });
  }

  const jobs = (state?.jobs || []).filter((job) => {
    const input = job.input as { request?: { newsletterEdit?: { id?: string } } };
    return job.seriesId === seriesId && input.request?.newsletterEdit?.id === saved?.id;
  }).slice().reverse();
  const pending = jobs.some((job) => job.status === "QUEUED" || job.status === "RUNNING");
  const first = !jobs.length;
  return (
    <section className="newsletter-assistant" aria-label="KI-Assistent">
            <label>
        {first ? "Was soll der Newsletter enthalten?" : "Was möchtest du ändern?"}
        <textarea rows={3} maxLength={4000} value={message} disabled={busy}
          placeholder={first
            ? "Zum Beispiel: Erstelle auf Basis dieser Ausgabe einen Weihnachtsnewsletter. Wir bedanken uns für das Vertrauen …"
            : "Zum Beispiel: Schreibe persönlicher. Entferne den Angebotsbereich. Erstelle drei Betreffzeilen."}
          onChange={(event) => setMessage(event.target.value)} />
      </label>
      <div className="suggestion-chips" role="group" aria-label="Vorschläge">
        {["Kürzer formulieren", "Persönlicher schreiben"].map((text) => (
          <button key={text} type="button" className="chip" disabled={busy} onClick={() => setMessage(text + ".")}>{text}</button>
        ))}
      </div>
      {!confirmed && <label className="check"><input type="checkbox" checked={confirmed} disabled={busy} onChange={(event) => setConfirmed(event.target.checked)} />
        KI-Assistent nutzen. Jede Anfrage verursacht kleine Kosten im vereinbarten Budget. (Wird auf diesem Gerät gemerkt.)
      </label>}
      <div className="actions">
        <button type="button" className="secondary" disabled={busy || !state?.config.connected || !confirmed || !message.trim()} onClick={send}>
          {busy ? "KI arbeitet …" : first ? "Mit KI erstellen" : "Änderungen ausführen"}
        </button>
        {before && !busy && <button type="button" className="secondary" onClick={() => perform(async () => {
          const restored = await save(before);
          // Show the stored previous version (also replaces the AI text in the form).
          await reload(restored.id);
          setBefore(null); setNotice("Vorherige Fassung wiederhergestellt und gespeichert.");
        })}>↶ Rückgängig</button>}
        {pending && <button type="button" className="secondary" disabled={busy} onClick={() => perform(async () => { await refresh(); })}>Neu laden</button>}
      </div>
      <details className="newsletter-attach" open={attachOpen} onToggle={(event) => setAttachOpen(event.currentTarget.open)}>
        <summary>Bild beifügen</summary>
        <label className="check"><input type="checkbox" checked={rights} onChange={(e) => setRights(e.target.checked)} />
          Ich bestätige die Nutzungsrechte für den Newsletter und den Upload zu Mailchimp.</label>
        <div className="actions">
          <button type="button" className="secondary" disabled={busy || !rights} onClick={() => setPicker(true)}>Aus der Bibliothek wählen</button>
          <label className="secondary newsletter-file">Foto hochladen
            <input type="file" accept="image/jpeg,image/png,image/webp" disabled={busy || !rights} onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) void attachImage(file);
              e.target.value = "";
            }} /></label>
        </div>
      </details>
      {picker && <LibraryPicker imagesOnly onClose={() => setPicker(false)} onSelect={(item) => {
        setPicker(false);
        if (!item.asset?.mime.startsWith("image/")) return;
        void fetch(`/api/studio/assets/${encodeURIComponent(item.asset.id)}`, { cache: "no-store" })
          .then(async (response) => {
            if (!response.ok) throw new Error("Bibliotheksbild konnte nicht geladen werden.");
            return response.blob();
          })
          .then((blob) => attachImage(new File([blob], item.title + ".png", { type: blob.type })))
          .catch((e) => setError((e as Error).message));
      }} />}
      {busy && <p role="status" className="newsletter-working">Der KI-Assistent schreibt. Die Felder sind so lange gesperrt, damit nichts verloren geht.</p>}
      {state && !state.config.connected && <p role="alert">Der KI-Assistent ist zurzeit nicht verbunden. Du kannst den Newsletter unter «Bausteine» selbst ändern.</p>}
      {error && <p role="alert" className="error">{error}</p>}
      {notice && <p role="status" className="notice">{notice}</p>}
      {conflictJob && saved && (
        <button type="button" className="secondary" disabled={busy} onClick={() => perform(async () => {
          await apply(conflictJob, saved.id, seriesId, true);
        })}>Stattdessen die KI-Fassung übernehmen</button>
      )}
      {jobs.length > 0 && <div className="newsletter-dialog-history" role="log" aria-label="Verlauf mit dem KI-Assistenten">
        {jobs.map((job) => {
          const input = job.input as { request?: { message?: string } };
          const parsed = parseReply(job);
          return <article key={job.id}>
            <p className="preserve-lines"><strong>Du</strong><br />{input.request?.message}</p>
            <p className="preserve-lines"><strong>Assistent</strong><br />{parsed?.reply || job.error || "Wird bearbeitet …"}</p>
            {!!parsed?.suggestions?.length && <ul className="newsletter-suggestions">
              {parsed.suggestions.map((s, i) => <li key={i}>
                <span>{s.text}</span>
                {s.target !== "none" && <button type="button" className="secondary" disabled={busy}
                  onClick={() => { onSuggestion(s.target as "subject" | "preheader", s.text); setNotice(`Als ${s.target === "subject" ? "Betreff" : "Vorschautext"} übernommen. Wird automatisch gespeichert.`); }}>
                  Als {s.target === "subject" ? "Betreff" : "Vorschautext"} übernehmen
                </button>}
              </li>)}
            </ul>}
            {appliedSkipped(job).length > 0 && <p className="newsletter-skipped">{skippedText(appliedSkipped(job))}</p>}
            {job.status === "APPLIED" && <small>✓ {appliedSkipped(job).length ? "Übrige Änderungen im" : "Im"} Newsletter gespeichert</small>}
            {job.status === "SUCCEEDED" && saved && <button type="button" className="secondary" disabled={busy} onClick={() => perform(async () => {
              setBefore(value);
              await apply(job.id, saved.id, seriesId);
            })}>Gespeicherte Antwort übernehmen</button>}
            {job.status === "QUEUED" && <button type="button" className="secondary" disabled={busy || !confirmed} onClick={() => perform(async () => {
              await post("run/" + job.id, { confirmedCosts: true });
              await refresh();
            })}>Erneut versuchen</button>}
          </article>;
        })}
      </div>}
    </section>
  );
}
