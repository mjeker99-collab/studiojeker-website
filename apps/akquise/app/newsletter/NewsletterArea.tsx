"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Icon from "../Icon";
import type { hubState } from "@/lib/hub/api";
import type { ContentInput } from "@/lib/hub/input";
import {
  getNewsletterTemplate,
  newsletterDefaults,
  newsletterLibrary,
  newsletterText,
} from "@/lib/hub/newsletter-template";
import {
  newsletterChecks,
  newsletterStage,
  stageLabels,
  type NewsletterStage,
} from "@/lib/hub/newsletter-flow";
import { NewsletterFields, NewsletterPreview, NewsletterSectionToggles } from "./NewsletterEditor";
import NewsletterLinkTester from "./NewsletterLinkTester";
import NewsletterWorkspace from "./NewsletterWorkspace";
import NewsletterSend from "./NewsletterSend";
import NewsletterVideo from "./NewsletterVideo";
import "./newsletter-workspace.css";
import "./newsletter-area.css";

type HubState = Awaited<ReturnType<typeof hubState>>;
type Content = HubState["contents"][number];
type Step = 1 | 2 | 3;
type Audiences = { connected: boolean; audiences: { id: string; name: string; members?: number | null }[] };

const BASE_TEMPLATE = "master-v7";
// Newest Studiojeker template first; the empty master template last.
const templateChoices = [
  ...newsletterLibrary.filter((t) => t.id !== BASE_TEMPLATE).reverse(),
  ...newsletterLibrary.filter((t) => t.id === BASE_TEMPLATE),
];
const DEFAULT_AUDIENCE = "Newsletter-Empfängerinnen und -Empfänger in Mailchimp";
const steps: { id: Step; label: string }[] = [
  { id: 1, label: "Schreiben" },
  { id: 2, label: "Prüfen" },
  { id: 3, label: "Mailchimp" },
];

async function post(path: string, body: unknown) {
  const response = await fetch("/api/hub/" + path, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || "Aktion fehlgeschlagen. Bitte erneut versuchen.");
  return data;
}

async function loadState(): Promise<HubState> {
  const response = await fetch("/api/hub/state", { cache: "no-store" });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || "Newsletter konnten nicht geladen werden.");
  return data;
}

function download(name: string, value: string, type: string) {
  const url = URL.createObjectURL(new Blob([value], { type }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

const payload = (c: Content) => c.versions[0].payload as unknown as ContentInput;
const dateLabel = (value: string | Date) =>
  new Date(value).toLocaleDateString("de-CH", { timeZone: "Europe/Zurich", day: "numeric", month: "long", year: "numeric" });

function templateNewsletter(ownerId: string, templateId: string): ContentInput {
  const template = getNewsletterTemplate(templateId);
  const newsletter = newsletterDefaults(templateId);
  return {
    kind: "NEWSLETTER",
    title: templateId === BASE_TEMPLATE
      ? "Newsletter " + new Date().toLocaleDateString("de-CH", { timeZone: "Europe/Zurich", month: "long", year: "numeric" })
      : template.name,
    ownerId,
    campaignId: null,
    scheduledAt: null,
    subject: template.subject,
    preheader: template.preheader,
    body: newsletterText(newsletter),
    audience: DEFAULT_AUDIENCE,
    variants: [],
    newsletter,
  };
}

function StageBadge({ stage }: { stage: NewsletterStage }) {
  return <span className={`newsletter-stage stage-${stage.toLowerCase()}`}>{stageLabels[stage]}</span>;
}

export default function NewsletterArea({
  userId,
  initialId,
  initialTask,
}: {
  userId: string;
  initialId?: string;
  initialTask?: { prompt: string; request: number };
}) {
  const [data, setData] = useState<HubState | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [aiBusy, setAiBusy] = useState(false);
  const [trash, setTrash] = useState(false);
  const [choosing, setChoosing] = useState(false);
  const [templateId, setTemplateId] = useState(templateChoices[0].id);
  const [editing, setEditing] = useState<Content | null>(null);
  const [form, setForm] = useState<ContentInput | null>(null);
  const [step, setStep] = useState<Step>(1);
  // Up to iPad width only one side is shown at a time.
  const [view, setView] = useState<"edit" | "preview">("edit");
  const [previewNew, setPreviewNew] = useState(false);
  const [saveState, setSaveState] = useState<"saved" | "saving" | "pending" | "failed">("saved");
  const [saveError, setSaveError] = useState("");
  const [reviewed, setReviewed] = useState(false);
  const [mailchimp, setMailchimp] = useState<Audiences | null>(null);
  const [mailchimpError, setMailchimpError] = useState("");
  const [audienceId, setAudienceId] = useState("");
  const [task, setTask] = useState(initialTask?.prompt || "");
  const [assistantMessage, setAssistantMessage] = useState("");
  const [sessionKey, setSessionKey] = useState(0);
  const editorRef = useRef<HTMLElement>(null);
  const saving = useRef<Promise<Content | null> | null>(null);
  const openedInitial = useRef(false);
  const editingRef = useRef<Content | null>(null);
  // Undo/redo of edits in this session (grouped per pause in typing).
  const past = useRef<ContentInput[]>([]);
  const future = useRef<ContentInput[]>([]);
  const lastPush = useRef(0);
  const formRef = useRef<ContentInput | null>(null);
  const [history, setHistory] = useState({ back: 0, forward: 0 });
  const syncHistory = () => setHistory({ back: past.current.length, forward: future.current.length });
  useEffect(() => { formRef.current = form; }, [form]);
  const remember = useCallback((value: ContentInput | null) => {
    if (!value) return;
    past.current = [...past.current.slice(-59), value];
    future.current = [];
    setHistory({ back: past.current.length, forward: 0 });
  }, []);
  useEffect(() => { editingRef.current = editing; }, [editing]);

  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/hub/state", { cache: "no-store", signal: controller.signal })
      .then(async (response) => {
        const next = await response.json();
        if (!response.ok) throw new Error(next.error || "Newsletter konnten nicht geladen werden.");
        setData(next);
      })
      .catch((e) => { if (e.name !== "AbortError") setError(e.message); });
    fetch("/api/hub/mailchimp/audiences", { cache: "no-store", signal: controller.signal })
      .then(async (response) => {
        const next = await response.json();
        if (!response.ok) throw new Error(next.error || "Mailchimp nicht erreichbar.");
        setMailchimp(next);
        if (next.audiences?.length === 1) setAudienceId(next.audiences[0].id);
      })
      .catch((e) => { if (e.name !== "AbortError") setMailchimpError(e.message); });
    return () => controller.abort();
  }, []);

  useEffect(() => {
    if (!initialTask) return;
    const id = requestAnimationFrame(() => setTask(initialTask.prompt));
    return () => cancelAnimationFrame(id);
  }, [initialTask]);

  const open = useCallback((content: Content, preferredStep?: Step) => {
    const stage = newsletterStage(content);
    const value = payload(content);
    setEditing(content);
    setForm(value);
    past.current = [];
    future.current = [];
    setHistory({ back: 0, forward: 0 });
    setStep(preferredStep || (stage === "DRAFT" || stage === "TRASH" ? 1 : 3));
    setReviewed(false);
    setSaveState("saved");
    setSaveError("");
    setChoosing(false);
    setSessionKey((key) => key + 1);
    // Read the real Mailchimp status for scheduled or unclear sends.
    const pending = content.mailchimpTransfers.find((t) =>
      ["SENDING", "UNKNOWN"].includes(t.status) && t.remoteId
      || (t.status === "SCHEDULED" && t.scheduledFor && new Date(t.scheduledFor).getTime() < Date.now()));
    if (pending)
      void post("newsletter-sync/" + pending.id, {})
        .then(() => loadState())
        .then((next) => {
          setData(next);
          const current = next.contents.find((c) => c.id === content.id);
          if (current) setEditing(current);
        })
        .catch(() => { /* status stays as stored */ });
    requestAnimationFrame(() => {
      editorRef.current?.scrollIntoView({ block: "start" });
      editorRef.current?.focus({ preventScroll: true });
    });
  }, []);

  useEffect(() => {
    if (!data || !initialId || openedInitial.current) return;
    openedInitial.current = true;
    const content = data.contents.find((c) => c.id === initialId && c.kind === "NEWSLETTER");
    if (!content) return;
    const id = requestAnimationFrame(() => open(content));
    return () => cancelAnimationFrame(id);
  }, [data, initialId, open]);

  const dirty = !!form && !!editing && JSON.stringify(form) !== JSON.stringify(editing.versions[0].payload);

  async function run(action: () => Promise<void | false>, message = "") {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      // An action returns false when the user cancelled a confirmation.
      if ((await action()) !== false && message) setNotice(message);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Aktion fehlgeschlagen.");
    } finally {
      setBusy(false);
    }
  }

  const reload = useCallback(async (id: string, adopt?: ContentInput) => {
    const next = await loadState();
    setData(next);
    const current = next.contents.find((c) => c.id === id) || null;
    if (current) {
      setEditing(current);
      // Keep anything typed while the save was running.
      // A change from outside (KI, restored version) can be undone as well.
      if (!adopt && formRef.current && JSON.stringify(formRef.current) !== JSON.stringify(payload(current)))
        remember(formRef.current);
      setForm((value) => (!adopt || JSON.stringify(value) === JSON.stringify(adopt) ? payload(current) : value));
    }
    return current;
  }, [remember]);

  /** Saves the current form as a new version. Returns the stored content. */
  const save = useCallback(async (value: ContentInput): Promise<Content | null> => {
    if (saving.current) await saving.current.catch(() => null);
    const latest = editingRef.current;
    if (!latest) return null;
    if (JSON.stringify(value) === JSON.stringify(latest.versions[0].payload)) return latest;
    const task = (async () => {
      setSaveState("saving");
      try {
        await post("contents/" + latest.id, { version: latest.version, data: value });
        const current = await reload(latest.id, value);
        if (current) editingRef.current = current;
        setSaveState("saved");
        setSaveError("");
        return current;
      } catch (e) {
        setSaveState("failed");
        setSaveError(e instanceof Error ? e.message : "Speichern fehlgeschlagen.");
        throw e;
      } finally {
        saving.current = null;
      }
    })();
    saving.current = task;
    return task;
  }, [reload]);

  // Automatic saving shortly after typing stops.
  useEffect(() => {
    if (!form || !editing || !dirty || aiBusy || busy || !form.title.trim()) return;
    const timer = setTimeout(() => {
      save(form).catch(() => { /* shown in saveState */ });
    }, 3000);
    return () => clearTimeout(timer);
  }, [form, editing, dirty, aiBusy, busy, save]);

  function update(patch: Partial<ContentInput>) {
    if (Date.now() - lastPush.current > 1500) remember(formRef.current);
    lastPush.current = Date.now();
    setSaveState("pending");
    setReviewed(false);
    // Older drafts may lack the internal audience note that the server requires.
    setForm((value) => value && { ...value, ...patch, audience: patch.audience || value.audience || DEFAULT_AUDIENCE });
  }

  function undo() {
    const previous = past.current.at(-1);
    if (!previous || !formRef.current) return;
    past.current = past.current.slice(0, -1);
    future.current = [...future.current, formRef.current];
    lastPush.current = 0;
    setSaveState("pending");
    setReviewed(false);
    setForm(previous);
    syncHistory();
  }
  function redo() {
    const next = future.current.at(-1);
    if (!next || !formRef.current) return;
    future.current = future.current.slice(0, -1);
    past.current = [...past.current, formRef.current];
    lastPush.current = 0;
    setSaveState("pending");
    setForm(next);
    syncHistory();
  }

  async function checkpoint() {
    await run(async () => {
      const stored = (form && (await save(form))) || editingRef.current;
      if (!stored) return;
      const label = "Zwischenstand " + new Date().toLocaleString("de-CH", {
        timeZone: "Europe/Zurich", day: "numeric", month: "numeric", hour: "2-digit", minute: "2-digit",
      });
      await post("newsletter-checkpoint/" + stored.id, { version: stored.version, label });
      await reload(stored.id);
    }, "Zwischenstand gespeichert. Du findest ihn unter «Fassungen».");
  }

  async function restore(version: { version: number; payload: unknown }) {
    if (!window.confirm(`Fassung ${version.version} wiederherstellen? Der aktuelle Stand bleibt als eigene Fassung erhalten.`))
      return false;
    await run(async () => {
      await flush();
      const target = version.payload as ContentInput;
      remember(formRef.current);
      await save(target);
      await reload(editingRef.current!.id);
    }, `Fassung ${version.version} wiederhergestellt und gespeichert.`);
  }

  async function flush() {
    if (form && dirty) await save(form);
  }

  async function create(base: Content | null, template = BASE_TEMPLATE) {
    await run(async () => {
      const created = base
        ? await post("newsletter-duplicate/" + base.id, { version: base.version })
        : await post("contents", templateNewsletter(userId, template));
      const next = await loadState();
      setData(next);
      setTrash(false);
      const content = next.contents.find((c) => c.id === created.id);
      if (!content) throw new Error("Neuer Newsletter gespeichert. Bitte Seite neu laden.");
      setAssistantMessage(task);
      open(content, 1);
    }, "Neuer Newsletter angelegt. Änderungen werden automatisch gespeichert.");
  }

  async function backToList() {
    await run(async () => {
      await flush();
      setEditing(null);
      setForm(null);
      setAssistantMessage("");
    });
  }

  async function goTo(next: Step) {
    await run(async () => {
      await flush();
      setStep(next);
      requestAnimationFrame(() => editorRef.current?.scrollIntoView({ block: "start" }));
    });
  }

  async function manage(content: Content, action: "trash" | "restore" | "delete") {
    const question = action === "trash"
      ? `«${content.title}» in den Papierkorb legen? Du kannst ihn später wiederherstellen.`
      : action === "restore"
        ? `«${content.title}» wiederherstellen?`
        : `«${content.title}» endgültig löschen? Das kann nicht rückgängig gemacht werden.`;
    if (!window.confirm(question)) return;
    await run(async () => {
      await post("newsletter-manage/" + content.id, {
        version: content.version, action, ...(action === "delete" ? { confirmedTitle: content.title } : {}),
      });
      setData(await loadState());
      if (editing?.id === content.id) { setEditing(null); setForm(null); }
    }, action === "trash" ? "In den Papierkorb gelegt." : action === "restore" ? "Wiederhergestellt." : "Endgültig gelöscht.");
  }

  if (!data)
    return (
      <section className="panel padded">
        <p role={error ? "alert" : "status"}>{error || "Newsletter werden geladen …"}</p>
      </section>
    );

  const newsletters = data.contents.filter((c) => c.kind === "NEWSLETTER");
  const active = newsletters
    .filter((c) => !c.archivedAt)
    .sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());
  const trashed = newsletters.filter((c) => !!c.archivedAt);
  const latest = active[0] || null;
  const messages = (
    <>
      {error && <p role="alert" className="error">{error}</p>}
      {notice && <p role="status" className="notice">{notice}</p>}
    </>
  );

  if (!editing || !form) {
    const items = trash ? trashed : active;
    return (
      <div className="newsletter-area" aria-busy={busy}>
        {messages}
        {task && (
          <section className="panel padded newsletter-task" aria-label="Newsletter-Aufgabe">
            <p className="eyebrow">DEINE AUFGABE</p>
            <p>{task}</p>
            <p className="muted">Lege einen Newsletter an. Der KI-Assistent übernimmt deine Aufgabe als ersten Auftrag.</p>
          </section>
        )}
        <section className="panel padded newsletter-start" aria-label="Newsletter starten">
          <div>
            <h2>Meine Newsletter</h2>
            <p className="muted">Schreiben, prüfen und als Entwurf an Mailchimp übergeben. Den Versand planst du in Mailchimp.</p>
          </div>
          {!choosing ? (
            <button type="button" disabled={busy} onClick={() => setChoosing(true)}>
              Neuer Newsletter
            </button>
          ) : (
            <div className="newsletter-choice" role="group" aria-label="Grundlage wählen">
              <p><strong>Womit möchtest du beginnen?</strong></p>
              {latest && (
                <button type="button" disabled={busy} onClick={() => void create(latest)}>
                  Letzte Ausgabe als Grundlage
                </button>
              )}
              <label className="newsletter-template-pick">
                Studiojeker-Vorlage
                <select value={templateId} onChange={(e) => setTemplateId(e.target.value)}>
                  {templateChoices.map((t) => (
                    <option key={t.id} value={t.id}>{t.id === BASE_TEMPLATE ? "Leere Vorlage" : t.name}</option>
                  ))}
                </select>
              </label>
              <button type="button" className={latest ? "secondary" : undefined} disabled={busy} onClick={() => void create(null, templateId)}>
                Mit dieser Vorlage beginnen
              </button>
              <button type="button" className="quiet" disabled={busy} onClick={() => setChoosing(false)}>
                Abbrechen
              </button>
              {latest && <p className="muted">Letzte Ausgabe: {latest.title}</p>}
            </div>
          )}
        </section>
        <div className="newsletter-list-head">
          <h3>{trash ? "Papierkorb" : "Alle Newsletter"}</h3>
          <button type="button" className="quiet" onClick={() => setTrash(!trash)}>
            {trash ? "Zurück zu allen Newsletter" : `Papierkorb (${trashed.length})`}
          </button>
        </div>
        <ul className="newsletter-list">
          {items.map((c) => {
            const value = payload(c);
            const stage = newsletterStage(c);
            return (
              <li key={c.id}>
                <article className="newsletter-row" data-content-id={c.id}>
                  <div className="newsletter-row-text">
                    <h4>{c.title}</h4>
                    <p className="muted">{value.subject || "Noch kein Betreff"} · geändert am {dateLabel(c.updatedAt)}</p>
                  </div>
                  <StageBadge stage={stage} />
                  <div className="actions">
                    {trash ? (
                      <>
                        <button type="button" className="secondary" disabled={busy} onClick={() => void manage(c, "restore")}>Wiederherstellen</button>
                        <button type="button" className="secondary" disabled={busy} onClick={() => void manage(c, "delete")}>Endgültig löschen</button>
                      </>
                    ) : (
                      <>
                        <button type="button" className="secondary" disabled={busy} onClick={() => open(c)}>Öffnen</button>
                        <button type="button" className="secondary" disabled={busy} onClick={() => void create(c)}>Duplizieren</button>
                        <button type="button" className="quiet" disabled={busy} onClick={() => void manage(c, "trash")}>In Papierkorb</button>
                      </>
                    )}
                  </div>
                </article>
              </li>
            );
          })}
        </ul>
        {!items.length && (
          <p className="empty">{trash ? "Der Papierkorb ist leer." : "Noch kein Newsletter. Mit «Neuer Newsletter» beginnen."}</p>
        )}
      </div>
    );
  }

  const stage = newsletterStage(editing);
  const checks = newsletterChecks(form);
  const checksOk = checks.every((check) => check.ok);
  const ready = stage !== "DRAFT" && stage !== "TRASH";
  const sent = editing.mailchimpTransfers.find((t) => t.status === "SENT");
  const scheduled = editing.mailchimpTransfers.find((t) => t.status === "SCHEDULED");
  const transfer = sent || scheduled || editing.mailchimpTransfers.find((t) => t.version === editing.version);
  const sendingEnabled = (data.integrations as { newsletterSending?: boolean }).newsletterSending === true;
  const statusText = saveState === "saving" ? "Wird gespeichert …"
    : saveState === "failed" ? "Noch nicht gespeichert"
      : dirty && !form.title.trim() ? "Name fehlt (unter «Weitere Angaben») – noch nicht gespeichert"
        : dirty ? "Änderungen werden gleich gespeichert" : "Gespeichert";

  return (
    <div className="newsletter-area" aria-busy={busy}>
      <section ref={editorRef} tabIndex={-1} className="newsletter-editor" aria-label="Newsletter bearbeiten">
        <button type="button" className="newsletter-back" disabled={busy} onClick={() => void backToList()}>
          <Icon name="back" size={18} /> Newsletter
        </button>
        <div className="newsletter-title-row">
          <h2>{form.title || "Newsletter"}</h2>
          <StageBadge stage={stage} />
        </div>
        <ol className="newsletter-steps" aria-label="Drei Schritte">
          {steps.map((item) => (
            <li key={item.id}>
              <button type="button" aria-current={step === item.id ? "step" : undefined}
                disabled={busy || aiBusy} onClick={() => void goTo(item.id)}>
                <span className="step-number">{item.id}</span>{" "}{item.label}
              </button>
            </li>
          ))}
        </ol>
        {messages}
        {sent && (
          <div className="newsletter-warning" role="status">
            Dieser Newsletter ist bereits versendet. Änderungen erreichen niemanden mehr.{" "}
            <button type="button" className="quiet" disabled={busy} onClick={() => void create(editing)}>Als neue Ausgabe duplizieren</button>
          </div>
        )}
        {scheduled && !sent && (
          <div className="newsletter-warning" role="status">
            Der Versand ist geplant. Änderungen hier werden nicht mitgesendet. Für Korrekturen zuerst im Schritt «Mailchimp» den Versand stoppen.
          </div>
        )}
        {saveState === "failed" && saveError && (
          <p role="alert" className="error">Noch nicht gespeichert: {saveError}</p>
        )}

        {step === 1 && (
          <div className="view-switch" role="group" aria-label="Ansicht wählen">
            <button type="button" className="secondary" aria-pressed={view === "edit"} onClick={() => setView("edit")}>Bearbeiten</button>
            <button type="button" className="secondary" aria-pressed={view === "preview"} onClick={() => { setView("preview"); setPreviewNew(false); }}>
              Vorschau{previewNew && view === "edit" ? " · neue Fassung" : ""}
            </button>
          </div>
        )}
        {step === 1 && (
          <div className="newsletter-write" data-view={view}>
            <div className="newsletter-write-main">
              {/* Locked while the AI works, so no typing is lost or overwritten. */}
              <fieldset className="newsletter-manual" disabled={aiBusy}>
                <label>
                  Betreff
                  <input value={form.subject} maxLength={150} onChange={(e) => update({ subject: e.target.value })} />
                </label>
                <div className="newsletter-field">
                  <label htmlFor="newsletter-preheader">Vorschautext</label>
                  <input id="newsletter-preheader" value={form.preheader} maxLength={250} aria-describedby="preheader-hint"
                    onChange={(e) => update({ preheader: e.target.value })} />
                  <small id="preheader-hint" className="muted">Erscheint im Posteingang direkt nach dem Betreff.</small>
                </div>
                {form.newsletter && (
                  <NewsletterFields value={form.newsletter}
                    change={(newsletter) => update({ newsletter, body: newsletterText(newsletter) })} />
                )}
                {!form.newsletter && (
                  <label>
                    Newsletter-Inhalt
                    <textarea rows={14} maxLength={30000} value={form.body} onChange={(e) => update({ body: e.target.value })} />
                  </label>
                )}
              </fieldset>
              {form.newsletter ? (
                <NewsletterWorkspace key={sessionKey} value={form}
                  saved={{ id: editing.id, version: editing.version, studioSeriesId: editing.studioSeriesId }}
                  initialMessage={assistantMessage}
                  save={async (value) => {
                    const stored = (await save(value)) || editing;
                    return { id: stored.id, version: stored.version, studioSeriesId: stored.studioSeriesId };
                  }}
                  reload={async (id) => { await reload(id); setPreviewNew(true); }}
                  onSuggestion={(target, text) => update({ [target]: text })}
                  onBusy={setAiBusy} />
              ) : task ? (
                <section className="panel padded newsletter-task" aria-label="Newsletter-Aufgabe">
                  <p className="eyebrow">DEINE AUFGABE</p>
                  <p>{task}</p>
                </section>
              ) : null}
              <fieldset className="newsletter-manual" disabled={aiBusy}>
                {form.newsletter && (
                  <details className="newsletter-more">
                    <summary>Video und Abschnitte</summary>
                    <NewsletterSectionToggles value={form.newsletter}
                      change={(newsletter) => update({ newsletter, body: newsletterText(newsletter) })} />
                    <NewsletterVideo value={form.newsletter} disabled={aiBusy}
                      change={(newsletter) => update({ newsletter, body: newsletterText(newsletter) })} />
                  </details>
                )}
                <details className="newsletter-more">
                  <summary>Weitere Angaben</summary>
                  <label>
                    Name (nur intern)
                    <input maxLength={200} value={form.title} onChange={(e) => update({ title: e.target.value })} />
                  </label>
                  <label>
                    Kampagne
                    <select value={form.campaignId || ""} onChange={(e) => update({ campaignId: e.target.value || null })}>
                      <option value="">Ohne Kampagne</option>
                      {data.campaigns.map((c) => <option key={c.id} value={c.id}>{c.title}</option>)}
                    </select>
                  </label>
                  <label>
                    Verantwortlich
                    <select value={form.ownerId} onChange={(e) => update({ ownerId: e.target.value })}>
                      {data.users.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
                    </select>
                  </label>
                </details>
              </fieldset>
            </div>
            <aside className="newsletter-write-side" aria-label="Vorschau">
              <NewsletterPreview content={form} />
            </aside>
          </div>
        )}

        {step === 2 && (
          <div className="newsletter-check">
            <section aria-label="Automatische Kontrolle">
              <h3>Automatische Kontrolle</h3>
              <ul className="newsletter-checklist">
                {checks.map((check) => (
                  <li key={check.label} className={check.ok ? "ok" : "fail"}>
                    <span aria-hidden="true">{check.ok ? "✓" : "✕"}</span>{" "}
                    <strong>{check.label}</strong>
                    {!check.ok && check.fields?.length ? <span> – bitte ergänzen: {check.fields.slice(0, 6).join(", ")}{check.fields.length > 6 ? " …" : ""}</span> : null}
                  </li>
                ))}
              </ul>
              {!checksOk && (
                <button type="button" className="secondary" disabled={busy} onClick={() => void goTo(1)}>Zum Bearbeiten</button>
              )}
            </section>
            {form.newsletter && <NewsletterLinkTester newsletter={form.newsletter} />}
            <NewsletterPreview content={form} />
            {ready ? (
              <p className="newsletter-done" role="status">✓ Diese Fassung ist geprüft und bereit für Mailchimp.</p>
            ) : (
              <label className="check">
                <input type="checkbox" checked={reviewed} disabled={!checksOk || dirty}
                  onChange={(e) => setReviewed(e.target.checked)} />
                Ich habe Texte, Bilder, Links und die Mobil-Ansicht kontrolliert.
              </label>
            )}
          </div>
        )}

        {step === 3 && (
          <div className="newsletter-mailchimp">
            {!ready && (
              <p role="status" className="notice">Zuerst prüfen: Im Schritt «Prüfen» bestätigst du, dass alles stimmt.</p>
            )}
            {ready && !transfer && (
              <>
                <p>Der Newsletter wird zuerst als Entwurf in Mailchimp angelegt. Danach schickst du dir eine Testmail und versendest ihn.</p>
                {mailchimpError && <p role="alert">Mailchimp nicht erreichbar: {mailchimpError}</p>}
                {mailchimp && !mailchimp.connected && (
                  <p>Mailchimp ist noch nicht verbunden. Bitte die Betreuung informieren. Du kannst den Newsletter unten herunterladen.</p>
                )}
                {!!mailchimp?.audiences.length && (
                  <label>
                    Empfängerliste in Mailchimp
                    <select value={audienceId} onChange={(e) => setAudienceId(e.target.value)}>
                      <option value="">Liste wählen</option>
                      {mailchimp.audiences.map((a) => (
                        <option key={a.id} value={a.id}>
                          {a.name}{typeof a.members === "number" ? ` (${a.members.toLocaleString("de-CH")} Kontakte)` : ""}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
              </>
            )}
            {ready && transfer && (
              <NewsletterSend transfer={transfer} audiences={mailchimp?.audiences || []} sendingEnabled={sendingEnabled}
                busy={busy} run={run} refresh={async () => { await reload(editing.id); }} />
            )}
            <details className="newsletter-more">
              <summary>Herunterladen</summary>
              <p className="muted">HTML- und Textfassung dieser geprüften Version, zum Beispiel für ein anderes Mailprogramm.</p>
              <button type="button" className="secondary" disabled={busy || !ready || dirty} onClick={() => void run(async () => {
                const result = await post("export/" + editing.id, { version: editing.version });
                download(`newsletter-${editing.id}-v${editing.version}.html`, result.html, "text/html;charset=utf-8");
                download(`newsletter-${editing.id}-v${editing.version}.txt`,
                  `Betreff: ${result.subject}\nVorschautext: ${result.preheader}\n\n${result.text}`, "text/plain;charset=utf-8");
                setData(await loadState());
              }, "HTML und Text heruntergeladen. Nichts an Mailchimp übertragen oder versendet.")}>
                HTML & Text herunterladen
              </button>
            </details>
          </div>
        )}

        <div className="newsletter-next">
          <p className="newsletter-save" role="status" data-state={saveState === "failed" ? "failed" : dirty || saveState === "saving" ? "pending" : "saved"}>
            {saveState !== "failed" && !dirty && saveState !== "saving" && <Icon name="check" size={20} />}
            {statusText}
          </p>
          {step === 1 && (
          <div className="newsletter-toolbar" role="toolbar" aria-label="Bearbeitung">
            <details className="newsletter-versions">
              <summary>Fassungen</summary>
              <div className="newsletter-versions-panel">
              <button type="button" className="secondary" disabled={aiBusy || busy} onClick={() => void checkpoint()}>Zwischenstand speichern</button>
              <ul>
                {editing.versions
                  .filter((v, i) => i < 8 || (v as { label?: string | null }).label)
                  .map((v) => {
                    const label = (v as { label?: string | null }).label;
                    return (
                      <li key={v.version}>
                        <span>
                          <strong>{label || `Fassung ${v.version}`}</strong>{" "}
                          <small className="muted">{new Date(v.createdAt).toLocaleString("de-CH", { timeZone: "Europe/Zurich", day: "numeric", month: "numeric", hour: "2-digit", minute: "2-digit" })}{v.version === editing.version ? " · aktuell" : ""}</small>
                        </span>
                        {v.version !== editing.version && (
                          <button type="button" className="secondary" disabled={aiBusy || busy} onClick={() => void restore(v)}>Wiederherstellen</button>
                        )}
                      </li>
                    );
                  })}
              </ul>
              </div>
            </details>
            <button type="button" className="secondary" aria-label="Wiederholen" title="Wiederholen" disabled={!history.forward || aiBusy || busy} onClick={redo}><Icon name="redo" size={18} /></button>
            <button type="button" className="secondary" disabled={!history.back || aiBusy || busy} onClick={undo}>Rückgängig</button>
          </div>
          )}
          {step !== 1 && (
            <button type="button" className="secondary" disabled={busy || aiBusy} onClick={() => void goTo((step - 1) as Step)}>Zurück</button>
          )}
          {step === 1 && (
            <button type="button" className="newsletter-forward" disabled={busy || aiBusy} onClick={() => void goTo(2)}>Weiter zur Prüfung</button>
          )}
          {step === 2 && (ready ? (
            <button type="button" disabled={busy} onClick={() => void goTo(3)}>Weiter zu Mailchimp</button>
          ) : (
            <button type="button" disabled={busy || dirty || !checksOk || !reviewed} onClick={() => void run(async () => {
              await post("review/" + editing.id, { version: editing.version, decision: "APPROVED", read: true });
              await reload(editing.id);
              setReviewed(false);
              setStep(3);
            }, "Geprüft. Der Newsletter ist bereit für Mailchimp.")}>
              Als bereit markieren
            </button>
          ))}
          {step === 3 && (!ready ? (
            <button type="button" disabled={busy} onClick={() => void goTo(2)}>Zur Prüfung</button>
          ) : !transfer && mailchimp?.connected ? (
            <button type="button" disabled={busy || dirty || !audienceId} onClick={() => void run(async () => {
              await post("mailchimp-transfer/" + editing.id, { version: editing.version, audienceId });
              await reload(editing.id);
            }, "Entwurf in Mailchimp angelegt. Es wurde nichts versendet.")}>
              Entwurf in Mailchimp anlegen
            </button>
          ) : null)}
        </div>
      </section>
    </div>
  );
}
