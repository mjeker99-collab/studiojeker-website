"use client";
import NewsletterWorkspace from "../newsletter/NewsletterWorkspace";
import "../newsletter/newsletter-workspace.css";
import {
  NewsletterFields,
  NewsletterPreview,
} from "../newsletter/NewsletterEditor";
import {
  newsletterLibrary,
  newsletterDefaults,
  newsletterText,
  correctedV4Newsletter,
} from "@/lib/hub/newsletter-template";
import MailchimpTemplates from "../newsletter/MailchimpTemplates";
import NewsletterPreflight from "../newsletter/NewsletterPreflight";
import StudioLayoutPreview from "../studio/StudioLayoutPreview";
import MailchimpContactCheck from "./MailchimpContactCheck";
import SocialConnections from "./SocialConnections";
import SocialMediaField from "./SocialMediaField";
import ChatGptIntegration from "./ChatGptIntegration";
import DialogManager from "../dialogs/DialogManager";
import { useEffect, useRef, useState } from "react";
import type { hubState } from "@/lib/hub/api";
import { channels, type ContentInput } from "@/lib/hub/input";
import { displayTime, zurichInput, zurichInstant } from "@/lib/hub/time";
import {
  canPromoteToSocial,
  isManagedDialog,
  isSocialPublishingPost,
  workspaceLabels,
} from "@/lib/hub/workspace";
type HubState = Awaited<ReturnType<typeof hubState>>;
type Content = HubState["contents"][number];
type Campaign = HubState["campaigns"][number];
const channelLabels: Record<string, string> = {
  LINKEDIN: "LinkedIn",
  INSTAGRAM: "Instagram",
  FACEBOOK: "Facebook",
  NEWSLETTER: "Newsletter",
  ACQUISITION: "Akquise",
};
const statusLabels: Record<string, string> = {
  DRAFT: "Entwurf",
  IN_REVIEW: "Zur Prüfung",
  APPROVED: "Freigegeben",
  DONE: "Erledigt",
  INVALIDATED: "Ungültig",
  REJECTED: "Abgelehnt",
  PENDING: "Zur Prüfung",
};
const newContent = (
  kind: "SOCIAL" | "NEWSLETTER",
  ownerId: string,
): ContentInput => ({
  kind,
  title: "",
  ownerId,
  campaignId: null,
  scheduledAt: null,
  subject: "",
  preheader: "",
  body: "",
  audience: "",
  variants:
    kind === "SOCIAL"
      ? [
          {
            channel: "LINKEDIN",
            text: "",
            link: "",
            cta: "",
            mediaType: "NONE",
            mediaUrl: "",
            mediaReference: "",
            scheduledAt: null,
          },
        ]
      : [],
});
async function post(path: string, body: unknown) {
  const r = await fetch("/api/hub/" + path, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = await r.json();
  if (!r.ok) throw new Error(data.error);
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
function DateField({
  label,
  value,
  change,
}: {
  label: string;
  value: string | null;
  change: (value: string | null) => void;
}) {
  const [error, setError] = useState("");
  const [invalid, setInvalid] = useState("");
  return (
    <label>
      {label} (Zürich)
      <input
        type="datetime-local"
        value={error ? invalid : zurichInput(value)}
        aria-invalid={!!error}
        onChange={(e) => {
          try {
            const result = zurichInstant(e.target.value);
            setError("");
            e.target.setCustomValidity("");
            change(result);
          } catch (failure) {
            setInvalid(e.target.value);
            setError((failure as Error).message);
            e.target.setCustomValidity((failure as Error).message);
            change(null);
          }
        }}
      />
      {error && (
        <span role="alert" className="date-error">
          {error}
        </span>
      )}
    </label>
  );
}
export default function Hub({
  section,
  userId,
  initialCampaignId,
  onCampaignAssistant,
  projectRevision = 0,
}: {
  section: string;
  userId: string;
  initialCampaignId?: string;
  onCampaignAssistant?: (id: string) => void;
  projectRevision?: number;
}) {
  const [templateId, setTemplateId] = useState(newsletterLibrary[newsletterLibrary.length - 1].id);
  const [mailchimp, setMailchimp] = useState<{
    connected: boolean;
    audiences: { id: string; name: string }[];
  } | null>(null);
  const [mailchimpError, setMailchimpError] = useState("");
  const [audienceId, setAudienceId] = useState("");
  const [showOriginal, setShowOriginal] = useState(false);
  const previewDialog = useRef<HTMLDialogElement>(null);
  const [preview, setPreview] = useState<{ value: ContentInput; label: string } | null>(null);
  function openPreview(button: HTMLButtonElement, value: ContentInput, label: string) {
    setPreview({ value, label });
    button.focus({ preventScroll: true });
    previewDialog.current?.showModal();
  }
  const editorRef = useRef<HTMLElement | null>(null);
  const [editorNavigation, setEditorNavigation] = useState(0);
  const [showNewsletterTrash, setShowNewsletterTrash] = useState(false);
  const [manualNewsletter, setManualNewsletter] = useState(false);
  const [newsletterSessionKey, setNewsletterSessionKey] = useState(0);
  const [data, setData] = useState<HubState | null>(null);
  const [error, setError] = useState(""),
    [notice, setNotice] = useState(""),
    [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState<Content | null>(null),
    [form, setForm] = useState<ContentInput | null>(null),
    [read, setRead] = useState(false);
  const [campaign, setCampaign] = useState<Campaign | null>(null),
    [campaignForm, setCampaignForm] = useState<{
      customerId: string | null;
      title: string;
      goal: string;
      audience: string;
      startsAt: string | null;
      endsAt: string | null;
      ownerId: string;
    } | null>(null);
  const [channel, setChannel] = useState(""),
    [campaignFilter, setCampaignFilter] = useState(""),
    [owner, setOwner] = useState(""),
    [status, setStatus] = useState(""),
    [publicationFilter, setPublicationFilter] = useState("");
  const [mode, setMode] = useState("calendar"),
    [month, setMonth] = useState(() => zurichInput(new Date()).slice(0, 7));
  const [publication, setPublication] = useState({
    channel: "LINKEDIN",
    publishedAt: null as string | null,
    url: "",
    confirmed: false,
  });
  async function refresh() {
    const r = await fetch("/api/hub/state", { cache: "no-store" });
    const j = await r.json();
    if (!r.ok) throw new Error(j.error);
    setData(j);
  }
  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/hub/state", { cache: "no-store", signal: controller.signal })
      .then(async (r) => {
        const j = await r.json();
        if (!r.ok) throw new Error(j.error);
        setData(j);
        if (initialCampaignId) {
          const selected = (j as HubState).campaigns.find(
            (item) => item.id === initialCampaignId,
          );
          if (selected) {
            setCampaign(selected);
            setCampaignForm({
              customerId: selected.customerId,
              title: selected.title,
              goal: selected.goal,
              audience: selected.audience,
              startsAt: new Date(selected.startsAt).toISOString(),
              endsAt: new Date(selected.endsAt).toISOString(),
              ownerId: selected.ownerId,
            });
          } else setError("Kampagne nicht mehr verfügbar.");
        }
      })
      .catch((e) => {
        if (e.name !== "AbortError") setError(e.message);
      });
    return () => controller.abort();
  }, [initialCampaignId]);
  useEffect(() => {
    if (!projectRevision) return;
    const controller = new AbortController();
    fetch("/api/hub/state", { cache: "no-store", signal: controller.signal })
      .then(async (response) => {
        const data = await response.json();
        if (!response.ok)
          throw new Error(
            data.error || "Kampagnen konnten nicht aktualisiert werden.",
          );
        if (!controller.signal.aborted) setData(data);
      })
      .catch((error) => {
        if (!controller.signal.aborted) setError(error.message);
      });
    return () => controller.abort();
  }, [projectRevision]);
  useEffect(() => {
    if (section !== "Newsletter" && section !== "Einstellungen") return;
    const controller = new AbortController();
    fetch("/api/hub/mailchimp/audiences", {
      cache: "no-store",
      signal: controller.signal,
    })
      .then(async (r) => {
        const result = await r.json();
        if (!r.ok) throw new Error(result.error);
        setMailchimp(result);
        setMailchimpError("");
      })
      .catch((e) => {
        if (e.name !== "AbortError") setMailchimpError(e.message);
      });
    return () => controller.abort();
  }, [section]);
  async function act(fn: () => Promise<unknown>, message = "Gespeichert.") {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await fn();
      await refresh();
      setNotice(message);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  function edit(c: Content, resetDialog = true) {
    if (resetDialog) setNewsletterSessionKey((key) => key + 1);
    const selected = c.versions[0].payload as unknown as ContentInput;
    // Keep the template preview tied to the actual selected newsletter.
    if (selected.newsletter) {
      setTemplateId(selected.newsletter.templateId);
    }
    setShowOriginal(false);
    setEditing(c);
    setForm(selected);
    if (resetDialog) setEditorNavigation((n) => n + 1);
    setRead(false);
    setPublication({
      channel:
        (c.versions[0].payload as unknown as ContentInput).variants[0]
          ?.channel || "LINKEDIN",
      publishedAt: null,
      url: "",
      confirmed: false,
    });
  }
  useEffect(() => {
    if (!editorNavigation || !form || !editorRef.current) return;
    editorRef.current.scrollIntoView({ behavior: "auto", block: "start" });
    editorRef.current.focus({ preventScroll: true });
  }, [editorNavigation, editing?.id, form?.kind]);
  const dirty =
    !!form &&
    (!editing ||
      JSON.stringify(form) !== JSON.stringify(editing.versions[0].payload));
  function update(patch: Partial<ContentInput>) {
    setForm((f) => f && { ...f, ...patch });
    setRead(false);
  }
  async function reloadNewsletter(id: string) {
    const response = await fetch("/api/hub/state", { cache: "no-store" });
    const updated: HubState = await response.json();
    if (!response.ok) throw new Error("Gespeicherter Newsletter konnte nicht geladen werden.");
    const current = updated.contents.find((item) => item.id === id);
    if (!current) throw new Error("Newsletter nicht gefunden.");
    setData(updated);
    edit(current, false);
    return current;
  }
  async function manageNewsletter(id: string, version: number, title: string, action: "trash" | "restore" | "delete") {
    const prompt = action === "trash"
      ? `«${title}» in den Papierkorb verschieben? Du kannst den Newsletter später wiederherstellen.`
      : action === "restore"
        ? `«${title}» wiederherstellen?`
        : `«${title}» endgültig löschen? Alle Entwurfsversionen gehen verloren. Diese Aktion kann nicht rückgängig gemacht werden.`;
    if (!window.confirm(prompt)) return;
    await act(async () => {
      await post("newsletter-manage/" + id, {
        version, action, ...(action === "delete" ? { confirmedTitle: title } : {}),
      });
      if (editing?.id === id) { setEditing(null); setForm(null); }
    }, action === "trash" ? "Newsletter in den Papierkorb verschoben." :
       action === "restore" ? "Newsletter wiederhergestellt." : "Newsletter endgültig gelöscht.");
  }
  async function saveNewsletter(next: ContentInput) {
    if (editing && JSON.stringify(next) === JSON.stringify(editing.versions[0].payload)) return editing;
    const saved = await post(editing ? "contents/" + editing.id : "contents",
      editing ? { version: editing.version, data: next } : next);
    return reloadNewsletter(saved.id);
  }
  if (!data)
    return (
      <section className="panel padded">
        <p role={error ? "alert" : "status"}>
          {error || "Marketing Hub wird geladen …"}
        </p>
      </section>
    );
  const users = data.users;
  const userName = (id: string | null) =>
    users.find((u) => u.id === id)?.name || "Nicht zugewiesen";
  const campaignName = (id: string | null) =>
    data.campaigns.find((c) => c.id === id)?.title || "Ohne Kampagne";
  const options = (kind: "owner" | "campaign") =>
    kind === "owner"
      ? users.map((u) => (
          <option key={u.id} value={u.id}>
            {u.name}
          </option>
        ))
      : data.campaigns.map((c) => (
          <option key={c.id} value={c.id}>
            {c.title}
          </option>
        ));
  const filtered = data.contents.filter(
    (c) =>
      (!campaignFilter || c.campaignId === campaignFilter) &&
      (!owner || c.ownerId === owner) &&
      (!status || c.status === status) &&
      (!channel ||
        (c.kind === "NEWSLETTER"
          ? channel === "NEWSLETTER"
          : (c.versions[0].payload as unknown as ContentInput).variants.some(
              (v) => v.channel === channel,
            ))),
  );
  const visible = filtered.filter((c) => {
    if (section === "Social Media") {
      if (!isSocialPublishingPost(c)) return false;
      if (publicationFilter === "published")
        return c.publications.some((p) => p.version === c.version);
      if (publicationFilter === "unpublished")
        return !c.publications.some((p) => p.version === c.version);
      return true;
    }
    if (section === "Newsletter")
      return c.kind === "NEWSLETTER" && (showNewsletterTrash ? !!c.archivedAt : !c.archivedAt);
    return true;
  });
  const managedDialogs = data.contents.filter(
    (c) =>
      isManagedDialog(c) &&
      (!campaignFilter || c.campaignId === campaignFilter) &&
      (!owner || c.ownerId === owner),
  );
  async function manageDialogs(
    action: "archive" | "restore" | "delete",
    items: { id: string; version: number; title: string }[],
  ) {
    const message =
      action === "delete"
        ? items.length === 1
          ? `Dialog «${items[0].title}» gelöscht.`
          : `${items.length} Dialoge gelöscht.`
        : action === "archive"
          ? items.length === 1
            ? `Dialog «${items[0].title}» archiviert.`
            : `${items.length} Dialoge archiviert.`
          : items.length === 1
            ? `Dialog «${items[0].title}» wiederhergestellt.`
            : `${items.length} Dialoge wiederhergestellt.`;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await post("dialogs/manage", {
        action,
        items: items.map((item) => ({
          id: item.id,
          version: item.version,
        })),
      });
      await refresh();
      setNotice(message);
    } catch (e) {
      const text =
        e instanceof Error
          ? e.message
          : "Dialogaktion fehlgeschlagen. Bitte erneut versuchen.";
      setError(text);
      throw new Error(text);
    } finally {
      setBusy(false);
    }
  }
  const socialChannelOptions = Object.entries(channelLabels).filter(([key]) =>
    section === "Social Media"
      ? channels.includes(key as (typeof channels)[number])
      : section === "Newsletter"
        ? key === "NEWSLETTER"
        : true,
  );
  const filters = (
    <div className="hub-filters">
      <label>
        Kanal
        <select value={channel} onChange={(e) => setChannel(e.target.value)}>
          <option value="">Alle Kanäle</option>
          {socialChannelOptions.map(([key, name]) => (
            <option key={key} value={key}>
              {name}
            </option>
          ))}
        </select>
      </label>
      <label>
        Kampagne
        <select
          value={campaignFilter}
          onChange={(e) => setCampaignFilter(e.target.value)}
        >
          <option value="">Alle Kampagnen</option>
          {options("campaign")}
        </select>
      </label>
      <label>
        Verantwortlich
        <select value={owner} onChange={(e) => setOwner(e.target.value)}>
          <option value="">Alle Personen</option>
          {options("owner")}
        </select>
      </label>
      <label>
        Redaktionsstatus
        <select value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="">Alle Status</option>
          {["DRAFT", "IN_REVIEW", "APPROVED", "DONE"].map((s) => (
            <option key={s} value={s}>
              {statusLabels[s]}
            </option>
          ))}
        </select>
      </label>
      {section === "Social Media" && (
        <label>
          Veröffentlichung
          <select
            value={publicationFilter}
            onChange={(e) => setPublicationFilter(e.target.value)}
          >
            <option value="">Alle</option>
            <option value="unpublished">Noch nicht veröffentlicht</option>
            <option value="published">Manuell veröffentlicht</option>
          </select>
        </label>
      )}
    </div>
  );
  const cards = (items: Content[]) => (
    <div className="hub-cards">
      {items.map((c) => {
        const p = c.versions[0].payload as unknown as ContentInput;
        const published = c.publications.filter((x) => x.version === c.version);
        return (
          <article className="panel hub-card" data-content-id={c.id} key={c.id}>
            <div className="section-head">
              <span className="eyebrow">
                {c.kind === "SOCIAL"
                  ? p.variants.map((v) => channelLabels[v.channel]).join(" · ")
                  : "NEWSLETTER"}
              </span>
              <span className={`badge b-${c.status}`}>
                {statusLabels[c.status]}
              </span>
            </div>
            <div className="padded">
              <h2>{c.title}</h2>
              <p className="muted">
                {campaignName(c.campaignId)} · {userName(c.ownerId)} · V
                {c.version}
                {c.kind === "SOCIAL" && c.workspace
                  ? ` · ${workspaceLabels[c.workspace as keyof typeof workspaceLabels] || c.workspace}`
                  : ""}
              </p>
              <p className="hub-excerpt">
                {c.kind === "SOCIAL"
                  ? p.variants[0]?.text
                  : p.preheader || p.subject}
              </p>
              {c.kind === "SOCIAL" &&
                p.variants.some((v) => v.mediaType !== "NONE") && (
                  <p className="hub-media-strip">
                    {p.variants
                      .filter((v) => v.mediaType !== "NONE")
                      .map((v) => (
                        <span key={v.channel}>
                          {channelLabels[v.channel]} ·{" "}
                          {v.mediaType === "VIDEO" ? "Video" : "Bild"}
                        </span>
                      ))}
                  </p>
                )}
              <p>
                {c.kind === "SOCIAL"
                  ? `${published.length}/${p.variants.length} manuell veröffentlicht`
                  : c.exports.some((x) => x.version === c.version)
                    ? "Exportiert · nicht übertragen · nicht versandt"
                    : "Nicht exportiert · nicht übertragen · nicht versandt"}
              </p>
              <div className="actions">
                {c.kind === "NEWSLETTER" && !c.archivedAt && (
                  <button type="button" aria-haspopup="dialog"
                    onClick={(event) => openPreview(event.currentTarget, p, `Version ${c.version}`)}>
                    Vorschau
                  </button>
                )}
                {(!c.archivedAt || c.kind !== "NEWSLETTER") && (
                  <button className={c.kind === "NEWSLETTER" ? "secondary" : undefined}
                    disabled={busy} onClick={() => edit(c)}>Inhalt öffnen ↗</button>
                )}
                {c.kind === "NEWSLETTER" && !c.archivedAt && (
                  <button
                    className="secondary"
                    disabled={busy}
                    onClick={() =>
                      act(async () => {
                        const copy = await post("newsletter-duplicate/" + c.id, {
                          version: c.version,
                        });
                        const r = await fetch("/api/hub/state", {
                          cache: "no-store",
                        });
                        if (!r.ok)
                          throw new Error("Kopie gespeichert. Bitte neu laden.");
                        const updated: HubState = await r.json();
                        edit(updated.contents.find((x) => x.id === copy.id)!);
                      }, "Kopie als neuer Entwurf erstellt.")
                    }
                  >
                    Duplizieren
                  </button>
                )}
              </div>
              {c.kind === "NEWSLETTER" && (
                <div className="actions">
                  {c.archivedAt ? (
                    <>
                      <button type="button" className="secondary" disabled={busy}
                        onClick={() => void manageNewsletter(c.id, c.version, c.title, "restore")}>
                        Wiederherstellen
                      </button>
                      <button type="button" className="secondary" disabled={busy}
                        onClick={() => void manageNewsletter(c.id, c.version, c.title, "delete")}>
                        Endgültig löschen
                      </button>
                    </>
                  ) : (
                    <button type="button" className="secondary" disabled={busy}
                      onClick={() => void manageNewsletter(c.id, c.version, c.title, "trash")}>
                      In Papierkorb
                    </button>
                  )}
                </div>
              )}
            </div>
          </article>
        );
      })}
      {!items.length && (
        <p className="empty">
          Keine Inhalte für diese Auswahl. Einen Entwurf erstellen oder Filter
          ändern.
        </p>
      )}
    </div>
  );
  type Event = {
    key: string;
    title: string;
    at: string | Date | null;
    channel: string;
    campaignId: string | null;
    ownerId: string | null;
    status: string;
    content?: Content;
    publication: string;
  };
  const events: Event[] = [];
  for (const c of data.contents) {
    if (c.kind === "SOCIAL" && !isSocialPublishingPost(c)) continue;
    const p = c.versions[0].payload as unknown as ContentInput;
    const variants =
      c.kind === "SOCIAL"
        ? p.variants
        : [{ channel: "NEWSLETTER", scheduledAt: c.scheduledAt }];
    for (const v of variants)
      events.push({
        key: c.id + v.channel,
        title: c.title,
        at: v.scheduledAt,
        channel: v.channel,
        campaignId: c.campaignId,
        ownerId: c.ownerId,
        status: c.status,
        content: c,
        publication: c.publications.some(
          (x) => x.version === c.version && x.channel === v.channel,
        )
          ? "Manuell veröffentlicht"
          : c.kind === "NEWSLETTER"
            ? "Nicht übertragen / nicht versandt"
            : "Nicht veröffentlicht",
      });
  }
  for (const d of data.drafts)
    events.push({
      key: d.id,
      title: d.versions[0]?.subject || "Akquise-Entwurf",
      at: d.scheduledAt,
      channel: "ACQUISITION",
      campaignId: d.campaignId,
      ownerId: d.ownerId,
      status:
        (
          { PENDING: "IN_REVIEW", APPROVED: "APPROVED" } as Record<
            string,
            string
          >
        )[
          d.approvals.find(
            (a) => a.version === d.version && a.status !== "INVALIDATED",
          )?.status || ""
        ] || "DRAFT",
      publication: d.deliveries.some((x) => x.status === "SENT")
        ? "Versandt laut Versandhistorie"
        : "Nicht versandt",
    });
  const filteredEvents = events
    .filter(
      (e) =>
        (!channel || e.channel === channel) &&
        (!campaignFilter || e.campaignId === campaignFilter) &&
        (!owner || e.ownerId === owner) &&
        (!status || e.status === status),
    )
    .sort(
      (a, b) =>
        (a.at ? new Date(a.at).valueOf() : Infinity) -
        (b.at ? new Date(b.at).valueOf() : Infinity),
    );
  const first = new Date(month + "-01T12:00:00Z");
  const start = new Date(first);
  start.setUTCDate(1 - ((first.getUTCDay() + 6) % 7));
  return (
    <div className="hub" aria-busy={busy}>
      <dialog ref={previewDialog} className="newsletter-preview-dialog" aria-labelledby="newsletter-preview-title"
        onClose={() => setPreview(null)}>
        <div className="newsletter-preview-heading">
          <h2 id="newsletter-preview-title">Newsletter-Vorschau</h2>
          <button type="button" className="secondary" onClick={() => previewDialog.current?.close()}>Schliessen</button>
        </div>
        {preview && (
          <div className="padded">
            <h3>{preview.value.title}</h3>
            <p className="muted">{preview.label}</p>
            <p><strong>Betreff</strong> · {preview.value.subject}</p>
            {preview.value.preheader && <p><strong>Vorschautext</strong> · {preview.value.preheader}</p>}
            <NewsletterPreview content={preview.value} />
          </div>
        )}
      </dialog>
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      {notice && (
        <p role="status" className="notice">
          {notice}
        </p>
      )}
      <p className="hub-connection">
        Planung &amp; Freigabe · Veröffentlichungen nur nach gesonderter
        Prüfung.
      </p>
      {section === "Social Media" && (
        <>
          <SocialConnections userId={userId} />
          <section className="panel padded social-workspace-intro">
            <p className="eyebrow">SOCIAL MEDIA PUBLISHING</p>
            <h2>Beiträge planen, prüfen und freigeben</h2>
            <p>
              Claude-Dialoge und Content-Studio-Entwürfe erscheinen hier erst nach
              «In Social Media übernehmen». Kampagnen, Freigaben und manuelle
              Veröffentlichungsnachweise bleiben getrennt vom automatischen
              Versand.
            </p>
          </section>
          <DialogManager
            items={managedDialogs}
            campaignName={(id) => campaignName(id ?? null)}
            campaigns={data.campaigns.map((c) => ({
              id: c.id,
              title: c.title,
            }))}
            busy={busy}
            canManage
            onPromote={(c, campaignId) =>
              act(async () => {
                await post("promote-social/" + c.id, {
                  version: c.version,
                  ...(campaignId !== undefined
                    ? { campaignId }
                    : {}),
                });
              }, "In Social Media übernommen.")
            }
            onOpen={(c) => {
              const full = data.contents.find((item) => item.id === c.id);
              if (full) edit(full);
            }}
            onManage={manageDialogs}
          />
        </>
      )}
      {section === "Übersicht" && (
        <>
          <div className="metrics">
            {[
              ["Kampagnen", data.campaigns.length],
              [
                "Social Posts",
                data.contents.filter((c) => isSocialPublishingPost(c)).length,
              ],
              [
                "Newsletter",
                data.contents.filter((c) => c.kind === "NEWSLETTER").length,
              ],
              [
                "In Prüfung",
                data.contents.filter((c) => c.status === "IN_REVIEW").length,
              ],
            ].map(([label, n]) => (
              <article className="metric" key={label}>
                <span>{label}</span>
                <div>{n}</div>
              </article>
            ))}
          </div>
          <section className="panel padded">
            <h2>Gemeinsam planen. Bewusst veröffentlichen.</h2>
            <p>
              Geplante Termine lösen keine Veröffentlichung aus. Jeder Kanal
              behält seinen Text, seine Medien und seinen dokumentierten Status.
            </p>
            <p className="muted">
              Nächster Termin:{" "}
              {displayTime(
                filteredEvents.find((e) => e.at && new Date(e.at) >= new Date())
                  ?.at,
              )}
            </p>
          </section>
        </>
      )}
      {section === "Kampagnen" && (
        <>
          <div className="actions">
            <button
              onClick={() => {
                setCampaign(null);
                setCampaignForm({
                  customerId: null,
                  title: "",
                  goal: "",
                  audience: "",
                  startsAt: null,
                  endsAt: null,
                  ownerId: userId,
                });
              }}
            >
              Kampagne erstellen ＋
            </button>
          </div>
          <div className="hub-cards" hidden={!!campaignForm}>
            {data.campaigns.map((c) => (
              <article className="panel padded" key={c.id}>
                <p className="eyebrow">KAMPAGNE · {userName(c.ownerId)}</p>
                <h2>{c.title}</h2>
                <p>
                  Kunde:{" "}
                  {data.customers.find((x) => x.id === c.customerId)?.name ||
                    "Intern / nicht zugeordnet"}
                </p>
                <p>{c.goal}</p>
                <p>Zielgruppe: {c.audience}</p>
                {c.conceptBriefing && (
                  <p>
                    <a
                      href={`/api/concepts/${c.conceptBriefing.conceptId}/print?version=${c.conceptBriefing.version}`}
                      target="_blank"
                      rel="noreferrer"
                    >
                      Freigegebenes Konzeptbriefing · Version{" "}
                      {c.conceptBriefing.version}
                    </a>
                  </p>
                )}
                <p>
                  {displayTime(c.startsAt)} – {displayTime(c.endsAt)}
                </p>
                <p>
                  {c._count.contents} Marketing-Inhalte · {c._count.drafts}{" "}
                  Akquise-Entwürfe
                </p>
                <button
                  className="secondary"
                  onClick={() => {
                    setCampaign(c);
                    setCampaignForm({
                      customerId: c.customerId,
                      title: c.title,
                      goal: c.goal,
                      audience: c.audience,
                      startsAt: new Date(c.startsAt).toISOString(),
                      endsAt: new Date(c.endsAt).toISOString(),
                      ownerId: c.ownerId,
                    });
                  }}
                >
                  Kampagne bearbeiten
                </button>
                {onCampaignAssistant && (
                  <button
                    type="button"
                    className="ai-button"
                    onClick={() => onCampaignAssistant(c.id)}
                  >
                    Mit Claude weiterarbeiten
                  </button>
                )}
                <details>
                  <summary>Zugeordnete Inhalte</summary>
                  {data.contents
                    .filter(
                      (x) =>
                        x.campaignId === c.id && !x.archivedAt &&
                        (x.kind === "NEWSLETTER" || isSocialPublishingPost(x)),
                    )
                    .map((x) => (
                      <p key={x.id}>
                        <button className="text-button" onClick={() => edit(x)}>
                          {x.title}
                        </button>
                      </p>
                    ))}
                  {data.drafts
                    .filter((x) => x.campaignId === c.id)
                    .map((x) => (
                      <p key={x.id}>Akquise · {x.versions[0]?.subject}</p>
                    ))}
                </details>
              </article>
            ))}
          </div>
          {!data.campaigns.length && (
            <p className="empty">
              Noch keine Kampagne. Bestehende Entwürfe bleiben ohne Zuordnung
              erhalten.
            </p>
          )}
        </>
      )}
      {campaignForm && (
        <section className="panel padded hub-editor">
          <h2>{campaign ? "Kampagne bearbeiten" : "Neue Kampagne"}</h2>
          {campaign && onCampaignAssistant && (
            <button
              type="button"
              className="ai-button"
              onClick={() => onCampaignAssistant(campaign.id)}
            >
              Mit Claude weiterarbeiten
            </button>
          )}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              act(async () => {
                await post(
                  campaign ? "campaigns/" + campaign.id : "campaigns",
                  campaign
                    ? { version: campaign.revision, data: campaignForm }
                    : campaignForm,
                );
                setCampaignForm(null);
              });
            }}
          >
            <label>
              Kunde
              <select
                value={campaignForm.customerId || ""}
                onChange={(e) =>
                  setCampaignForm({
                    ...campaignForm,
                    customerId: e.target.value || null,
                  })
                }
              >
                <option value="">Intern / nicht zugeordnet</option>
                {data.customers.map((c) => (
                  <option
                    key={c.id}
                    value={c.id}
                    disabled={
                      c.status !== "ACTIVE" && c.id !== campaign?.customerId
                    }
                  >
                    {c.name}
                    {c.status !== "ACTIVE" ? " (inaktiv)" : ""}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Kampagnentitel
              <input
                required
                value={campaignForm.title}
                onChange={(e) =>
                  setCampaignForm({ ...campaignForm, title: e.target.value })
                }
              />
            </label>
            <label>
              Ziel
              <textarea
                required
                value={campaignForm.goal}
                onChange={(e) =>
                  setCampaignForm({ ...campaignForm, goal: e.target.value })
                }
              />
            </label>
            <label>
              Zielgruppe
              <textarea
                required
                value={campaignForm.audience}
                onChange={(e) =>
                  setCampaignForm({ ...campaignForm, audience: e.target.value })
                }
              />
            </label>
            <div className="form-grid">
              <DateField
                label="Beginn"
                value={campaignForm.startsAt}
                change={(v) =>
                  setCampaignForm({ ...campaignForm, startsAt: v })
                }
              />
              <DateField
                label="Ende"
                value={campaignForm.endsAt}
                change={(v) => setCampaignForm({ ...campaignForm, endsAt: v })}
              />
              <label>
                Verantwortliche Person
                <select
                  value={campaignForm.ownerId}
                  onChange={(e) =>
                    setCampaignForm({
                      ...campaignForm,
                      ownerId: e.target.value,
                    })
                  }
                >
                  {options("owner")}
                </select>
              </label>
            </div>
            <button
              disabled={busy || !campaignForm.startsAt || !campaignForm.endsAt}
            >
              Kampagne speichern
            </button>{" "}
            <button
              type="button"
              className="secondary"
              onClick={() => setCampaignForm(null)}
            >
              Schliessen
            </button>
          </form>
        </section>
      )}
      {section === "Newsletter" && <MailchimpTemplates />}
      {section === "Newsletter" && (
        <div className="actions" role="group" aria-label="Newsletter verwalten">
          <button type="button" className={showNewsletterTrash ? "secondary" : undefined}
            disabled={busy} onClick={() => setShowNewsletterTrash(false)}>Aktive Newsletter</button>
          <button type="button" className={!showNewsletterTrash ? "secondary" : undefined}
            disabled={busy} onClick={() => { setShowNewsletterTrash(true); setForm(null); setEditing(null); }}>
            Papierkorb ({data.contents.filter((item) => item.kind === "NEWSLETTER" && !!item.archivedAt).length})
          </button>
          <p className="muted">Eigene Entwürfe und importierte Kopien lassen sich entfernen. Grundvorlagen und Mailchimp-Vorlagen bleiben erhalten.</p>
        </div>
      )}
      {["Social Media", "Newsletter"].includes(section) && (
        <>
          {section === "Newsletter" && (
            <section className="panel padded" aria-label="Newsletter-Vorlage auswählen">
              <h2>Newsletter bearbeiten</h2>
              <p>Wähle entweder die Grundvorlage oder die neueste Ausgabe. Ältere Versionen bleiben in der Newsletter-Übersicht erhalten.</p>
              <div className="actions" role="group" aria-label="Newsletter-Bearbeitung starten">
                <button type="button" className="secondary" disabled={busy} onClick={() => {
                  setTemplateId("master-v7");
                  setShowOriginal(false);
                  setNewsletterSessionKey((key) => key + 1);
                  setEditing(null);
                  const fresh = newContent("NEWSLETTER", userId);
                  const template = newsletterLibrary.find((item) => item.id === "master-v7")!;
                  fresh.newsletter = newsletterDefaults("master-v7");
                  fresh.title = template.name + " · Entwurf";
                  fresh.subject = template.subject;
                  fresh.preheader = template.preheader;
                  fresh.body = newsletterText(fresh.newsletter);
                  setForm(fresh);
                  setEditorNavigation((n) => n + 1);
                }}>Grundvorlage bearbeiten</button>
                <button type="button" disabled={busy || !data?.contents.some((item) => item.kind === "NEWSLETTER" && !item.archivedAt)} onClick={() => {
                  const latest = data?.contents
                    .filter((item) => item.kind === "NEWSLETTER" && !item.archivedAt)
                    .sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime())[0];
                  if (latest) edit(latest);
                }}>Letzte gespeicherte Version bearbeiten</button>
              </div>
              <p className="muted">Die neueste gespeicherte Newsletter-Version wird geöffnet. Ältere Versionen bleiben in der Übersicht erhalten.</p>
              <div className="actions">
                <button type="button" className="secondary" disabled={busy}
                  onClick={() => act(async () => {
                    await post("newsletter/import", {});
                  }, "GitHub-Vorlagen importiert. Bereits vorhandene Ausgaben bleiben erhalten.")}>
                  Aus GitHub importieren
                </button>
                <button type="button" className="secondary" onClick={(event) => {
                  if (form?.kind === "NEWSLETTER") {
                    openPreview(event.currentTarget, form, dirty ? "Ungespeicherte Änderungen" : `Version ${editing?.version}`);
                  } else {
                    setShowOriginal(!showOriginal);
                  }
                }}>
                  {form?.kind === "NEWSLETTER"
                    ? "Gewählten Newsletter anzeigen"
                    : showOriginal ? "Vorschau schliessen" : "Vorlage ansehen"}
                </button>
              </div>
              {form?.kind === "NEWSLETTER" && (
                <p role="status" className="muted">
                  Ausgewählt: <strong>{form.title}</strong>
                  {editing ? ` · Version ${editing.version}` : " · neuer Entwurf"}.
                </p>
              )}
              {showOriginal && !form && (
                <NewsletterPreview html={newsletterLibrary.find((template) => template.id === templateId)!.html} />
              )}
            </section>
          )}
          <div className="actions">
            <button
              disabled={busy}
              onClick={() => {
                setNewsletterSessionKey((key) => key + 1);
                  setEditing(null);
                const fresh = newContent(
                  section === "Newsletter" ? "NEWSLETTER" : "SOCIAL",
                  userId,
                );
                if (fresh.kind === "NEWSLETTER") {
                  const template = newsletterLibrary.find(
                    (t) => t.id === templateId,
                  )!;
                  fresh.newsletter = newsletterDefaults(templateId);
                  fresh.title = template.name + " · Entwurf";
                  fresh.subject = template.subject;
                  fresh.preheader = template.preheader;
                  fresh.body = newsletterText(fresh.newsletter);
                }
                setForm(fresh);
                setRead(false);
                setShowOriginal(false);
                setEditorNavigation((n) => n + 1);
              }}
            >
              {" "}
              {section === "Newsletter"
                ? "Ausgewählte Vorlage bearbeiten"
                : "Beitrag erstellen"}{" "}
              ＋
            </button>
          </div>
          {section === "Newsletter" && (
            <p>
              Studiojeker-Vorlage · Freigegebene Newsletter können als
              Mailchimp-Entwurf übertragen werden. Empfänger und Versand in
              Mailchimp prüfen.
            </p>
          )}
          {filters}
          {cards(visible)}
        </>
      )}
      {form && (
        <section ref={editorRef} tabIndex={-1} style={{ scrollMarginTop: 28 }} className="panel padded hub-editor" aria-label="Inhaltseditor">
          <div className="section-head">
            <h2>
              {editing
                ? `Inhalt bearbeiten · V${editing.version}`
                : "Neuer Inhalt"}
            </h2>
            <button className="secondary" disabled={busy} onClick={() => setForm(null)}>
              Editor schliessen
            </button>
          </div>
          {form.kind === "NEWSLETTER" && form.newsletter && (
            <>
              {editing && ["newsletter-04-github-364bba2", "newsletter-04-video-promo-20261102"].includes(form.newsletter.templateId) && (
                <div className="panel padded" style={{ marginBottom: 14 }}>
                  <p>Die korrigierte V4-Video-Vorlage entfernt die schwarzen Hero-Ränder und zeigt Nora mit Tafel statt des alten Regenschirms.</p>
                  <button type="button" disabled={busy || dirty} onClick={() => act(async () => {
                    const newsletter = correctedV4Newsletter(form.newsletter!);
                    const next = { ...form, newsletter, body: newsletterText(newsletter) };
                    const result = await post("contents/" + editing.id, {
                      version: editing.version,
                      data: next,
                    });
                    await reloadNewsletter(result.id);
                  }, "Korrigierte Video-Vorlage als neue V4-Version gespeichert. Bitte beide Videoziele prüfen.")}>
                    Korrigierte Video-Vorlage übernehmen
                  </button>
                  <p className="muted">Texte und selbst gewählte Bilder bleiben erhalten. Nur das alte Regenschirm-Standardbild wird durch Nora ersetzt. Keine Freigabe oder Versendung.</p>
                </div>
              )}
              <NewsletterWorkspace key={newsletterSessionKey}
                value={form} saved={editing} save={saveNewsletter}
                reload={async (id) => { await reloadNewsletter(id); }} onBusy={setBusy} />
              <button type="button" className="secondary" disabled={busy}
                aria-expanded={manualNewsletter} onClick={() => setManualNewsletter(!manualNewsletter)}>
                {manualNewsletter ? "Manuelle Bearbeitung schliessen" : "Texte und Bilder manuell bearbeiten"}
              </button>
            </>
          )}
          <div hidden={form.kind === "NEWSLETTER" && !!form.newsletter && !manualNewsletter}>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              act(async () => {
                const saved = await post(
                  editing ? "contents/" + editing.id : "contents",
                  editing ? { version: editing.version, data: form } : form,
                );
                const r = await fetch("/api/hub/state");
                const updated: HubState = await r.json();
                const c = updated.contents.find((x) => x.id === saved.id)!;
                setData(updated);
                edit(c, false);
              }, "Version gespeichert. Eine bisherige Freigabe ist ungültig.");
            }}
          >
            <fieldset disabled={busy} style={{ border: 0, padding: 0, margin: 0, minWidth: 0 }}>
            <label>
              Interner Titel
              <input
                required
                maxLength={200}
                value={form.title}
                onChange={(e) => update({ title: e.target.value })}
              />
            </label>
            <div className="form-grid">
              <label>
                Zugeordnete Kampagne
                <select
                  value={form.campaignId || ""}
                  onChange={(e) =>
                    update({ campaignId: e.target.value || null })
                  }
                >
                  <option value="">Ohne Kampagne</option>
                  {options("campaign")}
                </select>
              </label>
              <label>
                Verantwortliche Person
                <select
                  value={form.ownerId}
                  onChange={(e) => update({ ownerId: e.target.value })}
                >
                  {options("owner")}
                </select>
              </label>
            </div>
            {form.kind === "SOCIAL" ? (
              <>
                <fieldset>
                  <legend>Studiojeker-Kanäle</legend>
                  <div className="actions">
                    {channels.map((ch) => (
                      <label className="check" key={ch}>
                        <input
                          type="checkbox"
                          checked={form.variants.some((v) => v.channel === ch)}
                          onChange={(e) =>
                            update({
                              variants: e.target.checked
                                ? [
                                    ...form.variants,
                                    {
                                      channel: ch,
                                      text: "",
                                      link: "",
                                      cta: "",
                                      mediaType: "NONE",
                                      mediaUrl: "",
                                      mediaReference: "",
                                      scheduledAt: null,
                                    },
                                  ]
                                : form.variants.filter((v) => v.channel !== ch),
                            })
                          }
                        />
                        {channelLabels[ch]}
                      </label>
                    ))}
                  </div>
                </fieldset>
                {form.variants.map((v, index) => {
                  const change = (patch: Partial<typeof v>) =>
                    update({
                      variants: form.variants.map((x, i) =>
                        i === index ? { ...x, ...patch } : x,
                      ),
                    });
                  return (
                    <fieldset className="hub-variant" key={v.channel}>
                      <legend>{channelLabels[v.channel]}</legend>
                      <label>
                        {channelLabels[v.channel]} Text
                        <textarea
                          required
                          rows={5}
                          value={v.text}
                          onChange={(e) => change({ text: e.target.value })}
                        />
                      </label>
                      <div className="form-grid">
                        <label>
                          {channelLabels[v.channel]} Link
                          <input
                            type="url"
                            value={v.link}
                            onChange={(e) => change({ link: e.target.value })}
                          />
                        </label>
                        <label>
                          {channelLabels[v.channel]} Handlungsaufforderung
                          <input
                            value={v.cta}
                            onChange={(e) => change({ cta: e.target.value })}
                          />
                        </label>
                        <DateField
                          label={
                            channelLabels[v.channel] +
                            " Veröffentlichung geplant"
                          }
                          value={v.scheduledAt}
                          change={(scheduledAt) => change({ scheduledAt })}
                        />
                      </div>
                      <SocialMediaField
                        channelLabel={channelLabels[v.channel]}
                        value={v}
                        onChange={change}
                      />
                    </fieldset>
                  );
                })}
              </>
            ) : (
              <>
                <label>
                  Betreff
                  <input
                    required
                    value={form.subject}
                    onChange={(e) => update({ subject: e.target.value })}
                  />
                </label>
                <label>
                  Preheader
                  <input
                    value={form.preheader}
                    onChange={(e) => update({ preheader: e.target.value })}
                  />
                </label>
                {form.newsletter ? (
                  <NewsletterFields
                    value={form.newsletter}
                    change={(newsletter) =>
                      update({ newsletter, body: newsletterText(newsletter) })
                    }
                  />
                ) : (
                  <label>
                    Newsletter-Inhalt
                    <textarea
                      required
                      rows={12}
                      value={form.body}
                      onChange={(e) => update({ body: e.target.value })}
                    />
                  </label>
                )}
                <label>
                  Empfänger / Zielgruppensegment
                  <textarea
                    required
                    value={form.audience}
                    onChange={(e) => update({ audience: e.target.value })}
                  />
                </label>
                <DateField
                  label="Newsletter geplant"
                  value={form.scheduledAt}
                  change={(scheduledAt) => update({ scheduledAt })}
                />
              </>
            )}
            <button
              disabled={
                busy ||
                !dirty ||
                (form.kind === "SOCIAL" && !form.variants.length)
              }
            >
              Version speichern
            </button>
            </fieldset>
          </form>
          </div>
          {form.studio && editing && (
            <StudioLayoutPreview
              snapshot={form.studio}
              id={editing.id}
              version={editing.version}
              dirty={!!dirty}
            />
          )}
          <section className="hub-preview" aria-label="Beitragsvorschau">
            <p className="eyebrow">
              VORSCHAU ·{" "}
              {dirty ? "UNGESPEICHERT" : `VERSION ${editing?.version}`}
            </p>
            {form.kind === "SOCIAL" ? (
              form.variants.map((v) => (
                <article key={v.channel}>
                  <strong>studiojeker® · {channelLabels[v.channel]}</strong>
                  <p className="preserve-lines">{v.text}</p>
                  {v.mediaType !== "NONE" && (
                    <p className="hub-media">
                      {v.mediaType === "VIDEO" ? "▶ Video" : "▧ Bild"} ·{" "}
                      {v.mediaReference || v.mediaUrl}
                      <br />
                      {v.mediaUrl && (
                        <a href={v.mediaUrl} target="_blank" rel="noreferrer">
                          Medium extern prüfen ↗
                        </a>
                      )}
                    </p>
                  )}
                  <p>{v.cta}</p>
                  {v.link && (
                    <a
                      href={v.link.startsWith("https://") ? v.link : undefined}
                      target="_blank"
                      rel="noreferrer"
                    >
                      {v.link}
                    </a>
                  )}
                  <p className="muted">
                    Geplant: {displayTime(v.scheduledAt)} · keine automatische
                    Veröffentlichung
                  </p>
                </article>
              ))
            ) : form.newsletter ? null : (
              <NewsletterPreview content={form} />
            )}
          </section>
          {editing && canPromoteToSocial(editing) && (
            <div className="actions">
              <button
                type="button"
                disabled={busy || dirty}
                onClick={() =>
                  act(async () => {
                    const promoted = await post("promote-social/" + editing.id, {
                      version: editing.version,
                    });
                    const r = await fetch("/api/hub/state", {
                      cache: "no-store",
                    });
                    const updated: HubState = await r.json();
                    const c = updated.contents.find((x) => x.id === promoted.id)!;
                    setData(updated);
                    edit(c);
                  }, "In Social Media übernommen.")
                }
              >
                In Social Media übernehmen
              </button>
            </div>
          )}
          {editing && (
            <>
              <label className="check read-check">
                <input
                  type="checkbox"
                  checked={read}
                  disabled={dirty}
                  onChange={(e) => setRead(e.target.checked)}
                />
                Ich habe die vollständige Version mit allen Texten, Medien,
                Kanälen und der Zielgruppe geprüft.
              </label>
              <div className="actions">
                {(
                  [
                    ["PENDING", "Zur Prüfung"],
                    ["APPROVED", "Version freigeben"],
                    ["REJECTED", "Ablehnen"],
                  ] as const
                ).map(([decision, label]) => (
                  <button
                    key={decision}
                    className={decision === "APPROVED" ? "" : "secondary"}
                    disabled={
                      busy ||
                      dirty ||
                      (decision === "APPROVED" && !read) ||
                      (decision === "APPROVED" &&
                        editing.kind === "SOCIAL" &&
                        editing.workspace === "GPT_DIALOG")
                    }
                    onClick={() =>
                      act(async () => {
                        await post("review/" + editing.id, {
                          version: editing.version,
                          decision,
                          read,
                        });
                        setForm(null);
                      })
                    }
                  >
                    {label}
                  </button>
                ))}
                <button
                  className="secondary"
                  disabled={busy || dirty || editing.status !== "APPROVED"}
                  onClick={() =>
                    act(async () => {
                      await post("complete/" + editing.id, {
                        version: editing.version,
                      });
                      setForm(null);
                    }, "Redaktionell erledigt. Keine Veröffentlichung und kein Versand ausgelöst.")
                  }
                >
                  Redaktionell erledigt
                </button>
              </div>
              {form.kind === "NEWSLETTER" && form.newsletter && (
                <NewsletterPreflight subject={form.subject} preheader={form.preheader} newsletter={form.newsletter} />
              )}
              {form.kind === "NEWSLETTER" && (
                <section className="legal">
                  <h3>Mailchimp</h3>
                  <p>
                    Nur freigegebene Versionen. StudioONE versendet keine
                    Newsletter. Zielgruppe, Absender, Einwilligungen und
                    Testsendung vor dem Versand in Mailchimp prüfen.
                  </p>
                  {mailchimpError && (
                    <p role="alert">Verbindung: {mailchimpError}</p>
                  )}
                  {mailchimp && !mailchimp.connected && (
                    <p>Mailchimp ist noch nicht konfiguriert.</p>
                  )}
                  {!!mailchimp?.audiences.length && (
                    <label>
                      Mailchimp-Audience
                      <select
                        value={audienceId}
                        onChange={(e) => setAudienceId(e.target.value)}
                      >
                        <option value="">Audience wählen</option>
                        {mailchimp.audiences.map((a) => (
                          <option key={a.id} value={a.id}>
                            {a.name}
                          </option>
                        ))}
                      </select>
                    </label>
                  )}
                  {editing.mailchimpTransfers.map((t) => (
                    <div key={t.id}>
                      <p>
                        V{t.version}:{" "}
                        {t.status === "DRAFT"
                          ? "Entwurf übertragen"
                          : "Übertragung ungeklärt – Mailchimp prüfen"}
                        {t.remoteId && ` · Kampagne ${t.remoteId}`}
                      </p>
                      {t.status === "DRAFT" && t.remoteId && (
                        <button type="button" className="secondary" disabled={busy || dirty}
                          onClick={() => act(async () => {
                            if (!window.confirm("Testmail ausschliesslich an deine eigene StudioONE-Anmeldeadresse senden?")) return;
                            const response = await fetch("/api/mailchimp/test", {
                              method: "POST",
                              headers: { "Content-Type": "application/json" },
                              body: JSON.stringify({ transferId: t.id }),
                            });
                            const result = await response.json();
                            if (!response.ok) throw new Error(result.error || "Mailchimp-Test fehlgeschlagen.");
                            window.alert(`Testmail angefordert an ${result.recipient}. Bitte in deinem Posteingang prüfen.`);
                          }, "Mailchimp-Testmail angefordert. Kein Newsletter an die Audience versandt.")}>
                          Testmail an mich senden
                        </button>
                      )}
                    </div>
                  ))}
                  {mailchimp?.connected && (
                    <button
                      type="button"
                      disabled={
                        busy ||
                        dirty ||
                        !audienceId ||
                        !["APPROVED", "DONE"].includes(editing.status) ||
                        editing.mailchimpTransfers.some(
                          (t) => t.version === editing.version,
                        )
                      }
                      onClick={() =>
                        act(async () => {
                          const result = await post(
                            "mailchimp-transfer/" + editing.id,
                            { version: editing.version, audienceId },
                          );
                          setForm(null);
                          if (result.url)
                            window.open(
                              result.url,
                              "_blank",
                              "noopener,noreferrer",
                            );
                        }, "Entwurf an Mailchimp übertragen. Kein Versand ausgelöst.")
                      }
                    >
                      Entwurf an Mailchimp übertragen
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={
                      busy ||
                      dirty ||
                      !["APPROVED", "DONE"].includes(editing.status)
                    }
                    onClick={() =>
                      act(async () => {
                        const result = await post("export/" + editing.id, {
                          version: editing.version,
                        });
                        download(
                          `newsletter-${editing.id}-v${editing.version}.html`,
                          result.html,
                          "text/html;charset=utf-8",
                        );
                        download(
                          `newsletter-${editing.id}-v${editing.version}.txt`,
                          `Betreff: ${result.subject}\nPreheader: ${result.preheader}\n\n${result.text}`,
                          "text/plain;charset=utf-8",
                        );
                      }, "HTML/Text exportiert. Nichts an Mailchimp übertragen oder versandt.")
                    }
                  >
                    HTML & Text exportieren
                  </button>
                </section>
              )}
              {form.kind === "SOCIAL" && (
                <section className="legal">
                  <h3>Bereits manuell veröffentlicht?</h3>
                  <p>
                    Nur eine tatsächlich ausserhalb des Hubs erfolgte
                    Veröffentlichung dokumentieren. Dieser Knopf veröffentlicht
                    nichts.
                  </p>
                  <label>
                    Veröffentlichter Kanal
                    <select
                      value={publication.channel}
                      onChange={(e) =>
                        setPublication({
                          ...publication,
                          channel: e.target.value,
                        })
                      }
                    >
                      {form.variants.map((v) => (
                        <option key={v.channel} value={v.channel}>
                          {channelLabels[v.channel]}
                        </option>
                      ))}
                    </select>
                  </label>
                  <DateField
                    label="Tatsächlich veröffentlicht am"
                    value={publication.publishedAt}
                    change={(publishedAt) =>
                      setPublication({ ...publication, publishedAt })
                    }
                  />
                  <label>
                    Beitragslink (optional)
                    <input
                      type="url"
                      value={publication.url}
                      onChange={(e) =>
                        setPublication({ ...publication, url: e.target.value })
                      }
                    />
                  </label>
                  <label className="check">
                    <input
                      type="checkbox"
                      checked={publication.confirmed}
                      onChange={(e) =>
                        setPublication({
                          ...publication,
                          confirmed: e.target.checked,
                        })
                      }
                    />
                    Die Veröffentlichung ist bereits erfolgt.
                  </label>
                  <button
                    disabled={
                      busy ||
                      dirty ||
                      !publication.confirmed ||
                      !publication.publishedAt ||
                      !["APPROVED", "DONE"].includes(editing.status) ||
                      !isSocialPublishingPost(editing)
                    }
                    onClick={() =>
                      act(async () => {
                        await post("publication/" + editing.id, {
                          ...publication,
                          version: editing.version,
                        });
                        setForm(null);
                      }, "Manuelle Veröffentlichung dokumentiert; keine Schnittstelle aufgerufen.")
                    }
                  >
                    Veröffentlichung dokumentieren
                  </button>
                </section>
              )}
              <details>
                <summary>
                  Versionen, Freigaben, Exporte & Veröffentlichungshistorie
                </summary>
                {editing.versions.map((v) => (
                  <details key={v.id}>
                    <summary>
                      V{v.version} · {displayTime(v.createdAt)}
                    </summary>
                    <pre>{JSON.stringify(v.payload, null, 2)}</pre>
                  </details>
                ))}
                {editing.approvals.map((a) => (
                  <p key={a.id}>
                    {a.user.name} · V{a.version} · {statusLabels[a.status]} ·{" "}
                    {displayTime(a.createdAt)}
                  </p>
                ))}
                {editing.publications.map((p) => (
                  <p key={p.id}>
                    Manuell veröffentlicht · {channelLabels[p.channel]} · V
                    {p.version} · {displayTime(p.publishedAt)} ·{" "}
                    {userName(p.userId)}{" "}
                    {p.url && (
                      <a href={p.url} target="_blank" rel="noreferrer">
                        Beitragslink ↗
                      </a>
                    )}
                  </p>
                ))}
                {editing.exports.map((e) => (
                  <p key={e.id}>
                    Export V{e.version} · {displayTime(e.createdAt)} ·{" "}
                    {userName(e.userId)} · nicht übertragen
                  </p>
                ))}
              </details>
            </>
          )}
        </section>
      )}
      {section === "Kalender" && (
        <>
          <p>
            Alle Termine in Europe/Zurich. Ein Termin ist keine
            Veröffentlichung. Ungeplante Inhalte bleiben in der Liste sichtbar.
          </p>
          {filters}
          <div className="hub-calendar-toolbar">
            <button
              className="secondary"
              onClick={() => setMode(mode === "calendar" ? "list" : "calendar")}
            >
              {mode === "calendar" ? "Listenansicht" : "Kalenderansicht"}
            </button>
            <label>
              Monat
              <input
                type="month"
                value={month}
                onChange={(e) => {
                  if (e.target.value) setMonth(e.target.value);
                }}
              />
            </label>
          </div>
          {mode === "calendar" ? (
            <div className="hub-calendar" aria-label="Redaktionskalender">
              {["Mo", "Di", "Mi", "Do", "Fr", "Sa", "So"].map((day) => (
                <strong className="hub-weekday" key={day}>
                  {day}
                </strong>
              ))}
              {Array.from({ length: 42 }, (_, index) => {
                const day = new Date(start);
                day.setUTCDate(start.getUTCDate() + index);
                const key = day.toISOString().slice(0, 10);
                return (
                  <div
                    className={
                      key.startsWith(month) ? "hub-day" : "hub-day outside"
                    }
                    key={key}
                  >
                    <time dateTime={key}>{day.getUTCDate()}</time>
                    {filteredEvents
                      .filter((e) => zurichInput(e.at).slice(0, 10) === key)
                      .map((e) => (
                        <button
                          className="hub-event"
                          key={e.key}
                          onClick={() =>
                            e.content
                              ? edit(e.content)
                              : document
                                  .getElementById("acquisition-planning")
                                  ?.scrollIntoView()
                          }
                        >
                          <span>{channelLabels[e.channel]}</span>
                          {e.title}
                          <small>{statusLabels[e.status]}</small>
                        </button>
                      ))}
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="hub-agenda">
              {filteredEvents.map((e) => (
                <article className="panel padded" key={e.key}>
                  <p className="eyebrow">
                    {channelLabels[e.channel]} · {displayTime(e.at)}
                  </p>
                  <h3>{e.title}</h3>
                  <p>
                    {campaignName(e.campaignId)} · {userName(e.ownerId)} ·{" "}
                    {statusLabels[e.status]}
                  </p>
                  <p>{e.publication}</p>
                  {e.content && (
                    <button
                      className="secondary"
                      onClick={() => edit(e.content!)}
                    >
                      Inhalt öffnen ↗
                    </button>
                  )}
                </article>
              ))}
              {!filteredEvents.length && (
                <p className="empty">Keine Inhalte für diese Filter.</p>
              )}
            </div>
          )}
          <DraftPlanning data={data} busy={busy} act={act} />
        </>
      )}
      {section === "Einstellungen" && (
        <>
          <SocialConnections userId={userId} />
          <ChatGptIntegration />
          <MailchimpContactCheck />
          <section className="panel padded">
            <h2>Marketing-Verbindungen</h2>
            <p>
              Social-Media-Verbindungen werden oben angezeigt. Keine
              automatische Veröffentlichung.
            </p>
            <p>
              Mailchimp:{" "}
              {mailchimpError ||
                (mailchimp?.connected
                  ? `verbunden · ${mailchimp.audiences.length} Audiences sichtbar`
                  : "nicht konfiguriert")}
              . Freigegebene Newsletter können als Entwurf übertragen werden.
              Kein Versand aus StudioONE.
            </p>
            <p>
              Kalender: Europe/Zurich · Speicherung als UTC-Zeitpunkte. Medien
              werden referenziert, nicht gehostet.
            </p>
          </section>
        </>
      )}
    </div>
  );
}
function DraftPlanning({
  data,
  busy,
  act,
}: {
  data: HubState;
  busy: boolean;
  act: (fn: () => Promise<unknown>, message?: string) => Promise<void>;
}) {
  const [id, setId] = useState(""),
    [campaignId, setCampaignId] = useState(""),
    [ownerId, setOwnerId] = useState(""),
    [at, setAt] = useState<string | null>(null);
  const draft = data.drafts.find((d) => d.id === id);
  return (
    <section className="panel padded" id="acquisition-planning">
      <h2>Akquise-Aktion einplanen</h2>
      <p>
        Die Planung verändert weder Nachrichtentext noch Versandfreigabe und
        löst keinen Versand aus.
      </p>
      <label>
        Akquise-Entwurf
        <select
          value={id}
          onChange={(e) => {
            const d = data.drafts.find((d) => d.id === e.target.value);
            setId(e.target.value);
            setCampaignId(d?.campaignId || "");
            setOwnerId(d?.ownerId || "");
            setAt(
              d?.scheduledAt ? new Date(d.scheduledAt).toISOString() : null,
            );
          }}
        >
          <option value="">Entwurf wählen</option>
          {data.drafts.map((d) => (
            <option key={d.id} value={d.id}>
              {d.versions[0]?.subject}
            </option>
          ))}
        </select>
      </label>
      {draft && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            act(
              () =>
                post("draft-plan/" + id, {
                  version: draft.planningRevision,
                  campaignId: campaignId || null,
                  ownerId: ownerId || null,
                  scheduledAt: at,
                }),
              "Akquise geplant. Kein Versandauftrag erzeugt.",
            );
          }}
        >
          <div className="form-grid">
            <label>
              Akquise-Kampagne
              <select
                value={campaignId}
                onChange={(e) => setCampaignId(e.target.value)}
              >
                <option value="">Ohne Kampagne</option>
                {data.campaigns.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.title}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Akquise-Verantwortung
              <select
                value={ownerId}
                onChange={(e) => setOwnerId(e.target.value)}
              >
                <option value="">Nicht zugewiesen</option>
                {data.users.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.name}
                  </option>
                ))}
              </select>
            </label>
            <DateField label="Akquise geplant" value={at} change={setAt} />
          </div>
          <button disabled={busy}>Akquise-Planung speichern</button>
        </form>
      )}
    </section>
  );
}

