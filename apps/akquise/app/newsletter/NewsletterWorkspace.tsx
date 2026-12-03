"use client";

import { useEffect, useRef, useState } from "react";
import type { ContentInput } from "@/lib/hub/input";
import { newsletterEditReply } from "@/lib/hub/newsletter-edit";
import type { studioState } from "@/lib/studio/service";

type State = Awaited<ReturnType<typeof studioState>>;
type Saved = { id: string; version: number; studioSeriesId: string | null };

async function post(path: string, body: unknown) {
  const response = await fetch("/api/studio/" + path, {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
  });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || "Änderung fehlgeschlagen.");
  return result;
}

const consentKey = "studioone:newsletter-ai-consent";
function storedConsent() {
  try { return localStorage.getItem(consentKey) === "yes"; } catch { return false; }
}

/** KI-Assistent beside the newsletter editor. Preview and links live in the editor steps. */
export default function NewsletterWorkspace({ value, saved, save, reload, onBusy, initialMessage = "" }: {
  value: ContentInput;
  saved: Saved | null;
  save: (value: ContentInput) => Promise<Saved>;
  reload: (id: string) => Promise<void>;
  onBusy: (busy: boolean) => void;
  initialMessage?: string;
}) {
  const [state, setState] = useState<State | null>(null);
  const [message, setMessage] = useState(initialMessage);
  const [busy, setBusy] = useState(false);
  const running = useRef(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [confirmed, setConfirmedState] = useState(false);
  useEffect(() => {
    // Read the per-browser consent after hydration to avoid a server/client mismatch.
    const id = requestAnimationFrame(() => setConfirmedState(storedConsent()));
    return () => cancelAnimationFrame(id);
  }, []);
  function setConfirmed(next: boolean) {
    setConfirmedState(next);
    try { if (next) localStorage.setItem(consentKey, "yes"); else localStorage.removeItem(consentKey); } catch { /* storage unavailable */ }
  }
  const [before, setBefore] = useState<ContentInput | null>(null);
  const seriesId = saved?.studioSeriesId || "";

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
  }, [seriesId, saved?.version]);

  async function perform(action: () => Promise<void>) {
    if (running.current) return;
    running.current = true;
    setBusy(true); onBusy(true); setError(""); setNotice("");
    try { await action(); }
    catch (e) { setError(e instanceof Error ? e.message : "Änderung fehlgeschlagen."); }
    finally { running.current = false; setBusy(false); onBusy(false); }
  }

  async function apply(jobId: string, id: string, session: string) {
    const result = await post("newsletter-apply/" + jobId, {});
    await reload(id);
    await refresh(session);
    setNotice(result.changed === false ? "Antwort gespeichert. Der Newsletter bleibt unverändert." : "Änderung gespeichert. Die Vorschau ist aktualisiert.");
  }

  async function send() {
    if (!message.trim() || !confirmed || !state?.config.connected) return;
    await perform(async () => {
      const current = await save(value);
      const session = await post("newsletter-session", { id: current.id, version: current.version });
      // Persisted association makes this conversation available after reopening.
      await reload(current.id);
      setBefore(value);
      const job = await post("jobs", {
        seriesId: session.seriesId, kind: "CHAT", message: message.trim(),
        newsletterEdit: { id: current.id, version: current.version },
        useProjectMemory: false, contentId: null, requestKey: crypto.randomUUID(),
        referenceIds: [], referenceRights: false, referenceTransfer: false, confirmedCosts: true,
      });
      setMessage("");
      try {
        await post("run/" + job.id, { confirmedCosts: true });
        const latest = await refresh(session.seriesId);
        const completed = latest.jobs.find((item) => item.id === job.id);
        if (completed?.status !== "SUCCEEDED")
          throw new Error(completed?.error || "Der KI-Assistent arbeitet noch. Bitte «Neu laden» wählen.");
        await apply(job.id, current.id, session.seriesId);
      } catch (e) {
        await refresh(session.seriesId);
        throw e;
      }
    });
  }

  const jobs = (state?.jobs || []).filter((job) => {
    const input = job.input as { request?: { newsletterEdit?: { id?: string } } };
    return job.seriesId === seriesId && input.request?.newsletterEdit?.id === saved?.id;
  }).slice().reverse();
  const pending = jobs.some((job) => job.status === "QUEUED" || job.status === "RUNNING");
  return (
    <section className="newsletter-assistant" aria-label="KI-Assistent">
      <h3>KI-Assistent</h3>
      <p className="muted">Sag in eigenen Worten, was sich ändern soll. Der Assistent passt Texte, Bilder und Links an und speichert den Entwurf.</p>
      {jobs.length > 0 && <div className="newsletter-dialog-history" role="log" aria-label="Verlauf mit dem KI-Assistenten">
        {jobs.map((job) => {
          const input = job.input as { request?: { message?: string } };
          const parsed = (() => {
            try { return newsletterEditReply.parse(JSON.parse((job.result as { reply?: string })?.reply || "")); }
            catch { return null; }
          })();
          return <article key={job.id}>
            <p><strong>Du</strong><br />{input.request?.message}</p>
            <p className="preserve-lines"><strong>Assistent</strong><br />{parsed?.reply || job.error || "Wird bearbeitet …"}</p>
            {job.status === "APPLIED" && <small>Im Entwurf übernommen</small>}
            {job.status === "SUCCEEDED" && saved && <button type="button" className="secondary" disabled={busy} onClick={() => perform(async () => {
              setBefore(value);
              await apply(job.id, saved.id, seriesId);
            })}>Änderung übernehmen</button>}
            {job.status === "QUEUED" && <button type="button" className="secondary" disabled={busy || !confirmed} onClick={() => perform(async () => {
              await post("run/" + job.id, { confirmedCosts: true });
              await refresh();
            })}>Erneut versuchen</button>}
          </article>;
        })}
      </div>}
      <label>
        Was soll sich ändern?
        <textarea rows={4} maxLength={4000} value={message} disabled={busy}
          placeholder="Zum Beispiel: Kürze die Einleitung und verlinke den Knopf auf unsere Angebotsseite."
          onChange={(event) => setMessage(event.target.value)} />
      </label>
      {!confirmed && <label className="check"><input type="checkbox" checked={confirmed} disabled={busy} onChange={(event) => setConfirmed(event.target.checked)} />
        KI-Assistent nutzen. Jede Anfrage verursacht kleine Kosten im vereinbarten Budget. (Wird auf diesem Gerät gemerkt.)
      </label>}
      <div className="actions">
        <button type="button" className="secondary" disabled={busy || !state?.config.connected || !confirmed || !message.trim()} onClick={send}>
          {busy ? "Wird bearbeitet …" : "Änderung ausführen"}
        </button>
        {pending && <button type="button" className="secondary" disabled={busy} onClick={() => perform(async () => { await refresh(); })}>Neu laden</button>}
        {before && <button type="button" className="secondary" disabled={busy} onClick={() => perform(async () => {
          await save(before); setBefore(null); setNotice("Vorherige Fassung wiederhergestellt.");
        })}>Rückgängig</button>}
      </div>
      {state && !state.config.connected && <p role="alert">Der KI-Assistent ist zurzeit nicht verbunden. Du kannst den Newsletter selbst bearbeiten.</p>}
      {error && <p role="alert">{error}</p>}
      {notice && <p role="status">{notice}</p>}
    </section>
  );
}
