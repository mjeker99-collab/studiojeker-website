"use client";
import Icon, { type IconName } from "./Icon";
import AiProviderSetting from "./settings/AiProviderSetting";
import ContactFilters from "./ContactFilters";
import { suggestSalutation } from "../lib/salutation";
import {
  workspaceGroups,
  workspaceGroup,
  workspaceLabel,
  studioOneV1,
  studioColors,
} from "../lib/workspace-navigation";
import Cockpit from "./shell/Cockpit";
import AssistantPanel from "./shell/AssistantPanel";
import {
  StudioHeader,
  BusinessStudio,
  AnalyticsStudio,
  TasksPage,
  HelpPage,
} from "./shell/StudioPages";
import { routeV1Task } from "./shell/routing";
import ContentAreas, { type ContentArea } from "./shell/ContentAreas";
import SideNav from "./shell/SideNav";
import { PrepPage, ProjectsPage, ProfilePage } from "./shell/StudioPages";
import {
  activeNavId,
  defaultFavorites,
  navGroupOf,
  navItem,
  type NavItem,
} from "../lib/v1-navigation";
import "./shell/studioone-v1.css";
import "./studioone-simple.css";
import {
  matchesContactFilters,
  emptyContactFilters,
} from "../lib/contact-filters";
import MailContentEditor from "./MailContentEditor";
import { appendMailContent } from "../lib/mail-content";
import { signedMessage } from "../lib/mail-signature";
import "./studioone-workspaces.css";
import "./studioone-area-intro.css";
import "./studioone-design-system.css";
import ContactReply from "./ContactReply";
import { replyLabels } from "../lib/contact-reply-input";
import MailSchedule from "./MailSchedule";
import GoogleReconnectNotice from "./GoogleReconnectNotice";
import MailStudio from "./MailStudio";
import AcquisitionWizard from "./AcquisitionWizard";
import MailAssistant from "./MailAssistant";
import { LeadResearchPanel } from "./LeadResearchPanel";
import { contactStage, contactStageLabels } from "../lib/contact-stage";
import "./acquisition.css";
import Hub from "./hub/Hub";
import Dashboard, { type DashboardTarget } from "./Dashboard";
import Website from "./cms/Website";
import NewsletterArea from "./newsletter/NewsletterArea";
import Concepts from "./concepts/Concepts";
import Customers from "./customers/Customers";
import Image from "next/image";
import Link from "next/link";
import Library from "./library/Library";
import ContentStudio from "./studio/ContentStudio";
import ContentWizard from "./studio/ContentWizard";

/** Geführtes Content-Studio: in der Testvorschau per Build-Schalter, sonst mit ?assistent=1. */
let favoriteSaves: Promise<unknown> = Promise.resolve();
function wizardEnabled() {
  if (studioOneV1 || process.env.NEXT_PUBLIC_STUDIO_WIZARD === "true")
    return true;
  if (typeof window === "undefined") return false;
  try {
    if (new URLSearchParams(window.location.search).has("assistent"))
      sessionStorage.setItem("studioone-assistent", "1");
    return sessionStorage.getItem("studioone-assistent") === "1";
  } catch {
    return new URLSearchParams(window.location.search).has("assistent");
  }
}
// Den Schalter beim ersten Laden merken, auch wenn die Adresse später wechselt.
wizardEnabled();
import AssistantEntry from "./studio/AssistantEntry";
import { routeMarketingTask, type TaskDestination } from "../lib/task-routing";
import { useEffect, useState, type FormEvent } from "react";
import type {
  Contact,
  Draft,
  DraftVersion,
  Approval,
  Delivery,
  Suppression,
  Audit,
  LegalReview,
} from "@prisma/client";
type C = Omit<Contact, "verifiedAt" | "createdAt" | "updatedAt"> & {
  verifiedAt: string | null;
  legalReviews: LegalReview[];
};
type D = Draft & {
  versions: (DraftVersion & { signatureCurrent: boolean })[];
  approvals: (Approval & { user: { name: string } })[];
};
type State = {
  user: { id: string; name: string };
  users: { id: string; name: string }[];
  contacts: C[];
  drafts: D[];
  deliveries: Delivery[];
  suppressions: Suppression[];
  audits: (Audit & { user: { name: string } })[];
  generator: string;
  externalSending: boolean;
  mailMode: string;
  smtpPort: number | null;
  smtpSecure: boolean;
};
const acquisitionTabs = [
  "Kontakte finden",
  "Mail-Studio",
  "Kontakte",
  "E-Mail-Entwürfe",
  "Freigaben",
  "Versandhistorie",
];
const labels: Record<string, string> = {
  NEW: "Neu",
  VERIFIED: "Verifiziert",
  DRAFT: "Entwurf",
  IN_REVIEW: "In Prüfung",
  APPROVED: "Freigegeben",
  REJECTED: "Abgelehnt",
  SEND_READY: "Versandbereit",
  SENT: "Versandt",
  REPLIED: "Beantwortet",
  FAILED: "Fehler",
  DO_NOT_CONTACT: "Gesperrt",
  PENDING: "In Prüfung",
  INVALIDATED: "Ungültig",
  SIMULATED: "Lokal simuliert",
  BLOCKED: "Blockiert",
  SENDING: "Versand reserviert",
  UNKNOWN: "Zustellung unklar · keine Wiederholung",
  TEST_SENT: "Intern versandt",
};
const empty = {
  organisation: "",
  industry: "",
  region: "",
  salutation: "",
  firstName: "",
  lastName: "",
  position: "",
  email: "",
  website: "",
  sourceUrl: "",
  verifiedAt: "",
  confidence: "UNCONFIRMED",
  hook: "",
  service: "",
  legalCategory: "UNASSESSED",
  publicAuthority: false,
  newsletterConsent: false,
  newsletterEvidence: "",
  owner: "",
  notes: "",
};
type ContactForm = typeof empty;
const date = (v: unknown) =>
  v
    ? new Date(String(v)).toLocaleString("de-CH", { timeZone: "Europe/Zurich" })
    : "–";
function Badge({ value }: { value: string }) {
  return <span className={`badge b-${value}`}>{labels[value] ?? value}</span>;
}
const groupIcons: Record<string, IconName> = {
  Übersicht: "home",
  Akquise: "people",
  Inhalte: "layers",
  Projekte: "folder",
  Bibliothek: "picture",
  Kalender: "calendar",
  Cockpit: "home",
  "Marketing Studio": "target",
  "Content Studio": "spark",
  "Publishing Studio": "send",
  "Sales Studio": "handshake",
  "Business Studio": "doc",
  "Analytics Studio": "chart",
  "Gemeinsame Bereiche": "folder",
};
function AppLogo({ onOpen }: { onOpen?: () => void }) {
  const image = (
    <Image
      src="/brand/logo?v=c5"
      alt="STUDIOONE – Deine Sichtbarkeit. Eine Plattform."
      width={603}
      height={135}
      unoptimized
      priority
    />
  );
  return (
    <div className="wordmark app-brand">
      {onOpen ? (
        <Link
          href="/"
          prefetch={false}
          title="Zur Übersicht"
          onClick={(event) => {
            // Stay in the app so open work is handled like any other navigation.
            event.preventDefault();
            onOpen();
          }}
        >
          {image}
        </Link>
      ) : (
        image
      )}
    </div>
  );
}
export default function App() {
  const [contactFilters, setContactFilters] = useState(emptyContactFilters);
  const [studioExpert, setStudioExpert] = useState(false);
  const [assistantOpen, setAssistantOpen] = useState(false);
  const [contentArea, setContentArea] = useState<ContentArea>();
  const [activeNav, setActiveNav] = useState<string | null>(null);
  const [openGroup, setOpenGroup] = useState<string | null>(null);
  const [favorites, setFavorites] = useState<string[] | null>(null);
  const [favoritesOpen, setFavoritesOpen] = useState(true);
  const [navCompact, setNavCompact] = useState(false);
  const [prepId, setPrepId] = useState<string>();
  const [libraryKind, setLibraryKind] = useState<{
    kind: string;
    request: number;
  }>();
  const [analyticsFocus, setAnalyticsFocus] = useState<
    "marketing" | "akquise"
  >();
  const [projectsArchive, setProjectsArchive] = useState(false);
  const [narrow, setNarrow] = useState(false);
  useEffect(() => {
    if (!studioOneV1) return;
    const query = window.matchMedia("(max-width: 1024px)");
    const update = () => setNarrow(query.matches);
    update();
    query.addEventListener("change", update);
    return () => query.removeEventListener("change", update);
  }, []);
  const [wizardMedia, setWizardMedia] = useState<{
    media: "TEXT" | "TEXT_IMAGE";
    request: number;
  }>();
  const [data, setData] = useState<State | null>(null),
    [loaded, setLoaded] = useState(false),
    [conceptDirty, setConceptDirty] = useState(false),
    [tab, setTab] = useState("Übersicht"),
    [menuOpen, setMenuOpen] = useState(false),
    [acquisitionWizard, setAcquisitionWizard] = useState(true),
    [error, setError] = useState(""),
    [notice, setNotice] = useState(""),
    [busy, setBusy] = useState(false),
    [search, setSearch] = useState(""),
    [filter, setFilter] = useState(""),
    [selected, setSelected] = useState<string[]>([]);
  const [contact, setContact] = useState<C | null>(null),
    [showContact, setShowContact] = useState(false),
    [form, setForm] = useState<ContactForm>(empty),
    [draft, setDraft] = useState<D | null>(null),
    [version, setVersion] = useState(1),
    [message, setMessage] = useState({ recipient: "", subject: "", body: "" }),
    [read, setRead] = useState(false),
    [rationale, setRationale] = useState(""),
    [procurement, setProcurement] = useState(false),
    [dispatchConfirm, setDispatchConfirm] = useState(false);
  const [dashboardTarget, setDashboardTarget] =
    useState<DashboardTarget | null>(null);
  const [assistantCampaign, setAssistantCampaign] = useState<{
    id: string;
    request: number;
  }>();
  const [lastWorkspace, setLastWorkspace] = useState<
    Record<string, DashboardTarget>
  >({});
  const [projectRevision, setProjectRevision] = useState(0);
  const [dashboardTask, setDashboardTask] = useState<{
    prompt: string;
    section:
      | "Kampagnen"
      | "Social Media"
      | "Website"
      | "Newsletter"
      | "Content-Studio";
    request: number;
  } | null>(null);
  function startDashboardTask(prompt: string, section: string) {
    const destination: TaskDestination =
      section === "auto"
        ? ((studioOneV1
            ? routeV1Task(prompt)
            : routeMarketingTask(prompt)) as TaskDestination)
        : (section as TaskDestination);
    const assisted =
      destination === "Kampagnen" ||
      destination === "Social Media" ||
      destination === "Website" ||
      destination === "Newsletter" ||
      destination === "Content-Studio";
    navigate({ section: destination });
    if (assisted) {
      setDashboardTask((previous) => ({
        prompt,
        section: destination,
        request: (previous?.request ?? 0) + 1,
      }));
    } else {
      setDashboardTask(null);
      setNotice(
        "Dein Arbeitsbereich ist geöffnet. Starte hier mit deiner Aufgabe: " +
          prompt,
      );
    }
  }
  function navigate(target: DashboardTarget) {
    if (
      conceptDirty &&
      !window.confirm("Ungespeicherte Konzeptänderungen verwerfen?")
    )
      return;
    const group = workspaceGroup(target.section);
    if (group)
      setLastWorkspace((previous) => ({ ...previous, [group.label]: target }));
    if (studioOneV1 && target.section !== tab) {
      // Neuer Arbeitsbereich: Unterauswahl des vorherigen Bereichs zurücksetzen.
      setContentArea(undefined);
      setLibraryKind(undefined);
      setAnalyticsFocus(undefined);
      setProjectsArchive(false);
    }
    if (
      target.section === "Kontakte/Akquise" ||
      target.section === "Mail-Studio"
    )
      setAcquisitionWizard(true);
    setDashboardTarget(target);
    setTab(
      target.section === "Kontakte/Akquise" ? "Mail-Studio" : target.section,
    );
    setNotice("");
    setError("");
    setMenuOpen(false);
    window.scrollTo({ top: 0 });
  }
  const mailLabel = data?.externalSending
    ? data.mailMode === "test"
      ? "Interner SMTP-Testmodus"
      : "Produktionsversand aktiv"
    : "Versand deaktiviert";
  const [managedSelection, setManagedSelection] = useState<{
    contacts: string[];
    drafts: string[];
  }>({ contacts: [], drafts: [] });
  function openMailSelection(selected: string[], draftIds: string[] = []) {
    if (!data) return;
    if (!acquisitionWizard) {
      setManagedSelection({ contacts: selected, drafts: draftIds });
      setTab("Mail-Studio");
      return;
    }
    const step = draftIds.length ? 3 : 1;
    localStorage.setItem(
      `acquisition-wizard:${data.user.id}`,
      JSON.stringify({ step, selected, draftIds }),
    );
    const url = new URL(window.location.href);
    url.searchParams.set("akquiseStep", String(step));
    window.history.replaceState({ akquiseStep: step }, "", url);
    navigate({ section: "Mail-Studio" });
  }
  async function refresh() {
    const r = await fetch("/api/state", { cache: "no-store" });
    if (r.status === 401) {
      setData(null);
      setLoaded(true);
      return;
    }
    const json = await r.json();
    if (!r.ok) throw new Error(json.error);
    setData(json);
    setLoaded(true);
  }
  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/state", { cache: "no-store", signal: controller.signal })
      .then(async (r) => {
        if (r.status === 401) {
          setLoaded(true);
          return;
        }
        const json = await r.json();
        if (!r.ok) throw new Error(json.error);
        setData(json);
        if (studioOneV1) {
          // V1: after a reload, continue in the area that was open.
          try {
            const last = sessionStorage.getItem("studioone-v1:bereich");
            if (last && (workspaceGroup(last) || last === "Einstellungen"))
              setTab(last);
          } catch {}
        }
        setLoaded(true);
      })
      .catch((e) => {
        if (e.name !== "AbortError") {
          setError(e.message);
          setLoaded(true);
        }
      });
    return () => controller.abort();
  }, []);
  useEffect(() => {
    if (!studioOneV1 || !loaded) return;
    try {
      sessionStorage.setItem("studioone-v1:bereich", tab);
    } catch {}
  }, [tab, loaded]);
  const signedInUser = data?.user?.id;
  useEffect(() => {
    if (!studioOneV1 || !loaded || !signedInUser) return;
    // Favoriten pro Benutzer aus der Datenbank; null = noch nie gespeichert.
    // eslint-disable-next-line react-hooks/set-state-in-effect -- neu laden je Benutzer
    setFavorites(null);
    const controller = new AbortController();
    fetch("/api/me/preferences", {
      cache: "no-store",
      signal: controller.signal,
    })
      .then(async (r) => {
        const json = await r.json();
        if (!r.ok) throw new Error();
        setFavorites(
          Array.isArray(json.favorites) ? json.favorites : defaultFavorites,
        );
      })
      .catch(() => {
        if (!controller.signal.aborted) setFavorites(defaultFavorites);
      });
    try {
      const stored = localStorage.getItem("studioone-v1:navigation-schmal");
      /* eslint-disable react-hooks/set-state-in-effect -- Geräteeinstellung erst im Browser bekannt */
      setNavCompact(
        stored === null
          ? window.innerWidth > 1024 && window.innerWidth <= 1280
          : stored === "ja",
      );
      setFavoritesOpen(
        localStorage.getItem("studioone-v1:favoriten-zu") !== "ja",
      );
      /* eslint-enable react-hooks/set-state-in-effect */
    } catch {}
    return () => controller.abort();
  }, [loaded, signedInUser]);
  useEffect(() => {
    if (!showContact && !draft) return;
    const previous = document.activeElement as HTMLElement | null;
    const dialog = document.querySelector<HTMLElement>("[role=dialog]");
    if (!dialog) return;
    dialog.tabIndex = -1;
    dialog.focus();
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    function keyboard(e: KeyboardEvent) {
      if (e.key === "Escape" && !busy) {
        setShowContact(false);
        setDraft(null);
      }
      if (e.key === "Tab") {
        const items = Array.from(
          dialog!.querySelectorAll<HTMLElement>(
            "button:not(:disabled),input:not(:disabled),select:not(:disabled),textarea:not(:disabled),summary",
          ),
        ).filter((el) => el.getClientRects().length > 0);
        const first = items[0],
          last = items.at(-1);
        if (
          e.shiftKey &&
          (document.activeElement === first ||
            document.activeElement === dialog)
        ) {
          e.preventDefault();
          last?.focus();
        } else if (
          !e.shiftKey &&
          (document.activeElement === last || document.activeElement === dialog)
        ) {
          e.preventDefault();
          first?.focus();
        }
      }
    }
    document.addEventListener("keydown", keyboard);
    return () => {
      document.removeEventListener("keydown", keyboard);
      document.body.style.overflow = previousOverflow;
      previous?.focus();
    };
  }, [showContact, draft, busy]);
  async function post(path: string, body: unknown) {
    const r = await fetch("/api/" + path, {
      method: "POST",
      headers:
        body instanceof FormData ? {} : { "Content-Type": "application/json" },
      body: body instanceof FormData ? body : JSON.stringify(body),
    });
    const result = await r.json();
    if (!r.ok) throw new Error(result.error);
    return result;
  }
  async function action(fn: () => Promise<unknown>, success = "Gespeichert.") {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const result = await fn();
      await refresh();
      setNotice(typeof result === "string" ? result : success);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Fehler");
    } finally {
      setBusy(false);
    }
  }
  function archive(c: C) {
    const archived = !c.archivedAt;
    if (
      !window.confirm(
        archived
          ? `${c.organisation} archivieren? Geplante Mails werden abgebrochen. Der Verlauf bleibt erhalten.`
          : `${c.organisation} wiederherstellen? Es wird keine Mail freigegeben.`,
      )
    )
      return;
    void action(
      async () => {
        await post(`contacts/${c.id}/archive`, {
          revision: c.revision,
          confirmed: true,
          archived,
        });
        setShowContact(false);
        setSelected((ids) => ids.filter((id) => id !== c.id));
      },
      archived
        ? "Kontakt archiviert. Verlauf bleibt erhalten."
        : "Kontakt wiederhergestellt.",
    );
  }
  function removeContact(c: C) {
    if (
      !window.confirm(
        `Kontakt ${c.firstName} ${c.lastName} bei ${c.organisation} löschen? Ungesendete Entwürfe werden ebenfalls gelöscht und geplante Mails abgebrochen. Kontakte mit Versandverlauf oder Versandsperre bleiben geschützt.`,
      )
    )
      return;
    void action(async () => {
      await post(`contacts/${c.id}/delete`, {
        revision: c.revision,
        confirmed: true,
      });
      setShowContact(false);
      setSelected((ids) => ids.filter((id) => id !== c.id));
    }, "Kontakt und ungesendete Entwürfe gelöscht.");
  }
  function openContact(c: C | null) {
    setContact(c);
    setForm(
      c
        ? (Object.fromEntries(
            Object.keys(empty).map((k) => [
              k,
              k === "verifiedAt"
                ? (c.verifiedAt?.slice(0, 10) ?? "")
                : (c[k as keyof C] ?? ""),
            ]),
          ) as ContactForm)
        : { ...empty },
    );
    setRationale("");
    setProcurement(false);
    setShowContact(true);
  }
  function openDraft(d: D) {
    setDraft(d);
    setVersion(d.version);
    const v = d.versions[0];
    setMessage({ recipient: v.recipient, subject: v.subject, body: v.body });
    setRead(false);
    setDispatchConfirm(false);
  }
  const dirty = draft
    ? !draft.versions[0].signatureCurrent ||
      message.recipient !== draft.versions[0].recipient ||
      message.subject !== draft.versions[0].subject ||
      message.body !== draft.versions[0].body
    : false;
  const contacts =
    data?.contacts.filter(
      (c) =>
        (filter === "ARCHIVED" ? !!c.archivedAt : !c.archivedAt) &&
        matchesContactFilters(c, contactFilters) &&
        (!filter ||
          contactStage(c) === filter ||
          c.replyOutcome === filter ||
          (filter === "FOLLOW_UP" &&
            Boolean(c.followUpOn) &&
            c.followUpOn <=
              new Intl.DateTimeFormat("sv-SE", {
                timeZone: "Europe/Zurich",
              }).format(new Date()))) &&
        `${c.organisation} ${c.firstName} ${c.lastName} ${c.email} ${c.region}`
          .toLowerCase()
          .includes(search.toLowerCase()),
    ) ?? [];
  const latest = (d: D) =>
    d.approvals.find(
      (a) => a.version === d.version && a.status !== "INVALIDATED",
    )?.status ?? "DRAFT";
  const drafts =
    data?.drafts.filter(
      (d) => tab !== "Freigaben" || latest(d) === "PENDING",
    ) ?? [];
  const todayIso = new Intl.DateTimeFormat("sv-SE", {
    timeZone: "Europe/Zurich",
  }).format(new Date());
  const activeContacts = data?.contacts.filter((c) => !c.archivedAt) ?? [];
  const v1Counts = {
    contacts: activeContacts.length,
    mailDrafts: data?.drafts.filter((d) => latest(d) === "DRAFT").length ?? 0,
    mailApprovals:
      data?.drafts.filter((d) => latest(d) === "PENDING").length ?? 0,
    // Replies whose outcome has not been recorded yet.
    replies: activeContacts.filter(
      (c) => contactStage(c) === "REPLIED" && !c.replyOutcome,
    ).length,
    followUps: activeContacts.filter(
      (c) =>
        Boolean(c.followUpOn) &&
        c.followUpOn <= todayIso &&
        contactStage(c) !== "DO_NOT_CONTACT",
    ).length,
  };
  function openContactFilter(value: string) {
    setFilter(value);
    navigate({ section: "Kontakte" });
  }
  function chooseContentArea(area: ContentArea, scroll: boolean) {
    setContentArea(area);
    if (area === "text" || area === "image") {
      setStudioExpert(false);
      setDashboardTarget({ section: "Content-Studio" });
      setWizardMedia({
        media: area === "text" ? "TEXT" : "TEXT_IMAGE",
        request: Date.now(),
      });
    } else {
      setStudioExpert(true);
      setNotice(
        area === "video"
          ? "KI-Video ist noch nicht verfügbar. Im Bereich «Videoplan» entstehen Drehbuch und Storyboard."
          : "Wähle unten «Grafik», um eine Grafik im Firmendesign zu gestalten.",
      );
    }
    if (scroll)
      requestAnimationFrame(() =>
        document
          .querySelector(".wizard, .studio-workspace")
          ?.scrollIntoView({ behavior: "smooth", block: "start" }),
      );
  }
  /** V1: ein Navigationsziel öffnen (Navigation, Favoriten). */
  function openNavItem(item: NavItem) {
    if (busy) return;
    if (!item.target) {
      navigate({ section: "Vorbereitung" });
      setPrepId(item.id);
      setActiveNav(item.id);
      return;
    }
    const t = item.target;
    navigate({ section: t.section });
    setActiveNav(item.id);
    if (t.area) chooseContentArea(t.area, false);
    if (t.libraryKind)
      setLibraryKind({ kind: t.libraryKind, request: Date.now() });
    if (t.focus) setAnalyticsFocus(t.focus);
    if (t.section === "Projekte") setProjectsArchive(!!t.archive);
    if (t.scrollTo) {
      const id = t.scrollTo;
      setTimeout(() => {
        const el = document.getElementById(id);
        if (el instanceof HTMLDetailsElement) el.open = true;
        el?.scrollIntoView({ behavior: "smooth", block: "start" });
      }, 150);
    }
  }
  function saveFavorites(ids: string[]) {
    const previous = favorites;
    setFavorites(ids);
    // Nacheinander speichern, damit bei schnellem Umsortieren die letzte Reihenfolge gilt.
    favoriteSaves = favoriteSaves
      .catch(() => undefined)
      .then(() =>
        fetch("/api/me/preferences", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ favorites: ids }),
        }),
      )
      .then(async (r) => {
        const json = await r.json().catch(() => ({}));
        if (!r.ok || !Array.isArray(json.favorites)) throw new Error();
      })
      .catch(() => {
        setFavorites(previous);
        setError(
          "Die Favoriten konnten nicht gespeichert werden. Bitte versuche es nochmals.",
        );
      });
  }
  const v1ActiveId = studioOneV1
    ? activeNavId(tab, activeNav, {
        area: contentArea,
        libraryKind: libraryKind?.kind,
        focus: analyticsFocus,
        archive: projectsArchive,
        prep: prepId,
      })
    : null;
  useEffect(() => {
    // Die Gruppe des aktiven Eintrags öffnen (höchstens eine Gruppe offen).
    const group = v1ActiveId ? navGroupOf(v1ActiveId) : undefined;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- folgt der Navigation
    if (group) setOpenGroup(group.id);
  }, [v1ActiveId]);
  async function saveContact(e: FormEvent) {
    e.preventDefault();
    await action(async () => {
      const input = {
        ...form,
        verifiedAt: form.verifiedAt
          ? new Date(form.verifiedAt).toISOString()
          : "",
      };
      await post(
        contact ? "contacts/" + contact.id : "contacts",
        contact ? { revision: contact.revision, contact: input } : input,
      );
      setShowContact(false);
    });
  }
  async function review(decision: "PENDING" | "APPROVED" | "REJECTED") {
    if (!draft) return;
    await action(
      async () => {
        await post("review/" + draft.id, { version, decision, read });
        setDraft(null);
      },
      decision === "APPROVED"
        ? "Exakte Nachrichtenversion freigegeben."
        : "Prüfstatus gespeichert.",
    );
  }
  if (!loaded)
    return (
      <main className="login">
        <h1>StudioONE</h1>
        <p>StudioONE wird geladen …</p>
      </main>
    );
  if (!data)
    return (
      <main className="login">
        <div className="login-card">
          <AppLogo />
          <p className="eyebrow">STUDIOONE / MARKETING HUB</p>
          <h1>
            Gute Kontakte.
            <br />
            Bewusste Freigaben.
          </h1>
          <p className="muted">
            StudioONE V1 Testversion mit erfundenen Beispieldaten. Es ist kein
            Passwort nötig.
          </p>
          <button
            type="button"
            disabled={busy}
            onClick={() =>
              action(async () => {
                const r = await fetch("/api/vorschau", { method: "POST" });
                if (!r.ok) throw new Error("Vorschau nicht verfügbar.");
              }, "Angemeldet als Testperson.")
            }
          >
            Vorschau öffnen
          </button>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const f = new FormData(e.currentTarget);
              action(
                () =>
                  post("login", {
                    email: f.get("email"),
                    password: f.get("password"),
                  }),
                "Angemeldet.",
              );
            }}
          >
            <label>
              E-Mail
              <input
                name="email"
                type="email"
                autoComplete="username"
                required
              />
            </label>
            <label>
              Passwort
              <input
                name="password"
                type="password"
                autoComplete="current-password"
                maxLength={256}
                required
              />
            </label>
            <button disabled={busy}>
              Sicher anmelden <span>↗</span>
            </button>
          </form>
          {error && (
            <p role="alert" className="error">
              {error}
            </p>
          )}
          <p className="safe">
            Persönlicher Zugang · Versand nur nach Freigabe
          </p>
        </div>
      </main>
    );
  return (
    <div className="shell">
      <aside
        className="sidebar"
        data-menu={menuOpen ? "open" : "closed"}
        data-v1={studioOneV1 || undefined}
        data-compact={(studioOneV1 && navCompact && !narrow) || undefined}
        onKeyDown={(event) => {
          if (event.key === "Escape") setMenuOpen(false);
        }}
        inert={showContact || !!draft}
      >
        <AppLogo
          onOpen={() => {
            if (!busy && tab !== "Übersicht")
              navigate({ section: "Übersicht" });
          }}
        />
        <span className="sidebar-current" aria-hidden="true">
          {studioOneV1 && v1ActiveId && navItem(v1ActiveId) ? (
            <>
              <Icon name={navItem(v1ActiveId)!.icon as IconName} size={18} />
              {navItem(v1ActiveId)!.label}
            </>
          ) : (
            <>
              <Icon
                name={
                  groupIcons[workspaceGroup(tab)?.label || ""] || "settings"
                }
                size={18}
              />
              {workspaceGroup(tab)?.label || workspaceLabel(tab)}
            </>
          )}
        </span>
        <button
          type="button"
          className="menu-toggle"
          aria-expanded={menuOpen}
          aria-label={menuOpen ? "Menü schliessen" : "Menü"}
          onClick={() => setMenuOpen(!menuOpen)}
        >
          <Icon name={menuOpen ? "close" : "menu"} size={26} />
        </button>
        {studioOneV1 ? (
          <SideNav
            activeId={v1ActiveId}
            openGroup={openGroup}
            onToggleGroup={(id) => setOpenGroup(openGroup === id ? null : id)}
            onSelect={openNavItem}
            onOpenAI={() => {
              setMenuOpen(false);
              setAssistantOpen(true);
            }}
            favorites={favorites}
            onFavorites={saveFavorites}
            favoritesOpen={favoritesOpen}
            onFavoritesOpen={(open) => {
              setFavoritesOpen(open);
              try {
                localStorage.setItem(
                  "studioone-v1:favoriten-zu",
                  open ? "nein" : "ja",
                );
              } catch {}
            }}
            compact={navCompact && !narrow}
            onCompact={(compact) => {
              setNavCompact(compact);
              try {
                localStorage.setItem(
                  "studioone-v1:navigation-schmal",
                  compact ? "ja" : "nein",
                );
              } catch {}
            }}
            busy={busy}
            onLogout={() => action(() => post("logout", {}), "Abgemeldet.")}
          />
        ) : (
          <nav aria-label="Hauptnavigation">
            {workspaceGroups.map((group) => (
              <button
                key={group.label}
                aria-current={
                  workspaceGroup(tab)?.label === group.label
                    ? "page"
                    : undefined
                }
                className={
                  workspaceGroup(tab)?.label === group.label ? "active" : ""
                }
                disabled={busy}
                onClick={() => {
                  setMenuOpen(false);
                  if (workspaceGroup(tab)?.label !== group.label)
                    navigate(
                      lastWorkspace[group.label] || {
                        section: group.sections[0].section,
                      },
                    );
                  // Already here: leave an open newsletter the regular way (it saves first).
                  else
                    document
                      .querySelector<HTMLButtonElement>(".newsletter-back")
                      ?.click();
                }}
              >
                <Icon name={groupIcons[group.label]} />
                {group.label}
              </button>
            ))}
          </nav>
        )}
        {!studioOneV1 && (
          <div className="sidebar-bottom">
            <p>
              <span className="dot" /> {mailLabel}
            </p>
            <button
              className="quiet"
              disabled={busy}
              aria-current={tab === "Einstellungen" ? "page" : undefined}
              onClick={() => navigate({ section: "Einstellungen" })}
            >
              <Icon name="settings" />
              Einstellungen
            </button>
            <button
              className="quiet"
              title={`Angemeldet als ${data.user.name}`}
              onClick={() => action(() => post("logout", {}), "Abgemeldet.")}
            >
              <Icon name="logout" />
              Abmelden
            </button>
            <p className="sidebar-user">{data.user.name}</p>
          </div>
        )}
      </aside>
      <div
        className="workspace"
        inert={showContact || !!draft}
        data-v1={studioOneV1 || undefined}
        style={
          studioOneV1 && workspaceGroup(tab)?.studio
            ? ({
                "--accent": studioColors[workspaceGroup(tab)!.studio!.id],
              } as React.CSSProperties)
            : undefined
        }
      >
        {studioOneV1 && (
          <div className="v1-topbar">
            <span className="v1-topbar-company">Studiojeker GmbH</span>
            <button
              type="button"
              className="v1-ai-button"
              aria-haspopup="dialog"
              onClick={() => setAssistantOpen(true)}
            >
              <Icon name="spark" size={20} /> StudioONE AI
            </button>
            <AssistantPanel
              open={assistantOpen}
              onClose={() => setAssistantOpen(false)}
              studio={workspaceGroup(tab)?.label || workspaceLabel(tab)}
              projectId={
                dashboardTarget?.section === tab
                  ? dashboardTarget.projectId
                  : undefined
              }
              onTask={(prompt) => startDashboardTask(prompt, "auto")}
            />
          </div>
        )}
        <main className="content">
          {studioOneV1 && tab !== "Übersicht" && (
            <StudioHeader
              group={
                (tab === "Vorbereitung" && prepId
                  ? {
                      label: "StudioONE",
                      sections: [
                        { section: tab, label: navItem(prepId)?.label || tab },
                      ],
                    }
                  : undefined) ||
                workspaceGroup(tab) || {
                  label: workspaceLabel(tab),
                  sections: [{ section: tab, label: workspaceLabel(tab) }],
                }
              }
              section={tab}
              busy={busy}
              onOpen={navigate}
            />
          )}
          {!studioOneV1 && (workspaceGroup(tab)?.sections.length || 0) > 1 && (
            <nav
              className="hub-subnav simple-subnav"
              aria-label={`${workspaceGroup(tab)!.label}-Navigation`}
            >
              {workspaceGroup(tab)!.sections.map((item) => (
                <button
                  key={item.section}
                  className="area-tab"
                  disabled={busy}
                  aria-current={tab === item.section ? "page" : undefined}
                  onClick={() => navigate({ section: item.section })}
                >
                  {item.label}
                </button>
              ))}
            </nav>
          )}
          {!studioOneV1 && tab !== "Übersicht" && (
            <div className="page-heading">
              <h1>
                {tab === "Content-Studio"
                  ? "Was möchtest du erstellen?"
                  : workspaceLabel(tab)}
              </h1>
            </div>
          )}
          {error && (
            <div role="alert" className="error">
              {error}
            </div>
          )}
          {notice && (
            <div role="status" className="notice">
              {notice}
            </div>
          )}
          {(tab === "Kampagnen" ||
            tab === "Social Media" ||
            tab === "Website") && (
            <AssistantEntry
              key={`assistant-${tab}-${tab === "Kampagnen" ? assistantCampaign?.request || "" : ""}`}
              section={tab}
              onProjectAssigned={() =>
                setProjectRevision((revision) => revision + 1)
              }
              campaignRequest={
                tab === "Kampagnen" ? assistantCampaign : undefined
              }
              initialTask={
                dashboardTask?.section === tab ? dashboardTask : undefined
              }
            />
          )}
          {tab === "Newsletter" && (
            <NewsletterArea
              key={`newsletter-${dashboardTarget?.section === "Newsletter" ? dashboardTarget.projectId || "" : ""}`}
              userId={data.user.id}
              initialId={
                dashboardTarget?.section === "Newsletter"
                  ? dashboardTarget.projectId
                  : undefined
              }
              initialTask={
                dashboardTask?.section === "Newsletter"
                  ? dashboardTask
                  : undefined
              }
            />
          )}
          {["Kampagnen", "Social Media", "Kalender", "Einstellungen"].includes(
            tab,
          ) && (
            <Hub
              key={tab}
              section={tab}
              userId={data.user.id}
              projectRevision={projectRevision}
              onOpenNewsletter={(id) =>
                navigate({ section: "Newsletter", projectId: id })
              }
              onCampaignAssistant={
                tab === "Kampagnen"
                  ? (id) => {
                      if (
                        document.querySelector(
                          ".assistant-entry .studio-chat",
                        ) &&
                        !window.confirm(
                          "Kampagne im KI-Arbeitsbereich wechseln? Ungesendete Eingaben werden verworfen. Gespeicherte Gespräche bleiben erhalten.",
                        )
                      )
                        return;
                      setAssistantCampaign({ id, request: Date.now() });
                    }
                  : undefined
              }
              initialContentId={
                tab === "Social Media" && dashboardTarget?.section === tab
                  ? dashboardTarget.projectId
                  : undefined
              }
              initialCampaignId={
                tab !== "Social Media" && dashboardTarget?.section === tab
                  ? dashboardTarget.projectId
                  : undefined
              }
            />
          )}
          {tab === "Website" && (
            <Website
              initialProjectId={
                dashboardTarget?.section === "Website"
                  ? dashboardTarget.projectId
                  : undefined
              }
            />
          )}
          {tab === "Bibliothek" && <Library initialKind={libraryKind} />}
          {tab === "Kunden" && <Customers />}
          {tab === "Strategie & Konzepte" && (
            <Concepts
              onDirtyChange={setConceptDirty}
              openCampaigns={() => setTab("Kampagnen")}
            />
          )}
          {studioOneV1 && tab === "Content-Studio" && (
            <ContentAreas
              active={contentArea}
              onChoose={(area) => {
                setActiveNav(null);
                chooseContentArea(area, true);
              }}
            />
          )}
          {tab === "Content-Studio" &&
            wizardEnabled() &&
            !studioExpert &&
            !(
              dashboardTarget?.section === "Content-Studio" &&
              dashboardTarget.projectId
            ) &&
            dashboardTask?.section !== "Content-Studio" && (
              <ContentWizard
                initialMedia={wizardMedia}
                onOpenNewsletter={() => navigate({ section: "Newsletter" })}
                onOpenExpert={() => setStudioExpert(true)}
              />
            )}
          {tab === "Content-Studio" &&
            !(
              wizardEnabled() &&
              !studioExpert &&
              !(
                dashboardTarget?.section === "Content-Studio" &&
                dashboardTarget.projectId
              ) &&
              dashboardTask?.section !== "Content-Studio"
            ) && (
              <ContentStudio
                userId={data.user.id}
                initialSeriesId={
                  dashboardTarget?.section === "Content-Studio"
                    ? dashboardTarget.projectId
                    : undefined
                }
                initialTask={
                  dashboardTask?.section === "Content-Studio"
                    ? dashboardTask
                    : undefined
                }
              />
            )}
          {studioOneV1 && tab === "Übersicht" && (
            <Cockpit
              name={data.user.name}
              counts={v1Counts}
              onOpen={navigate}
              onTask={(prompt) => startDashboardTask(prompt, "auto")}
              onContacts={openContactFilter}
            />
          )}
          {studioOneV1 && tab === "Business" && <BusinessStudio />}
          {studioOneV1 && tab === "Analytics" && (
            <AnalyticsStudio
              focus={analyticsFocus}
              contacts={data.contacts.filter((c) => !c.archivedAt).length}
              sent={data.deliveries.filter((d) => d.status === "SENT").length}
              replies={
                data.contacts.filter((c) => contactStage(c) === "REPLIED")
                  .length
              }
              interested={
                data.contacts.filter((c) => c.replyOutcome === "INTERESTED")
                  .length
              }
            />
          )}
          {studioOneV1 && tab === "Aufgaben" && (
            <TasksPage
              counts={v1Counts}
              onOpen={navigate}
              onContacts={openContactFilter}
            />
          )}
          {studioOneV1 && tab === "Hilfe" && <HelpPage onOpen={navigate} />}
          {studioOneV1 && tab === "Vorbereitung" && prepId && (
            <PrepPage id={prepId} onOpen={navigate} />
          )}
          {studioOneV1 && tab === "Projekte" && (
            <ProjectsPage
              archive={projectsArchive}
              onArchive={(archive) => {
                setProjectsArchive(archive);
                setActiveNav(archive ? "projekte.archiv" : "projekte.aktiv");
              }}
              onOpen={navigate}
            />
          )}
          {studioOneV1 && tab === "Profil" && (
            <ProfilePage
              name={data.user.name}
              favorites={favorites}
              onResetFavorites={() => saveFavorites(defaultFavorites)}
              onOpenSettings={() => navigate({ section: "Einstellungen" })}
            />
          )}
          {!studioOneV1 && tab === "Übersicht" && (
            <Dashboard
              onStartTask={startDashboardTask}
              name={data.user.name}
              contacts={data.contacts.length}
              drafts={data.drafts.filter((d) => latest(d) === "DRAFT").length}
              approvals={
                data.drafts.filter((d) => latest(d) === "PENDING").length
              }
              sent={data.deliveries.filter((d) => d.status === "SENT").length}
              onOpen={navigate}
            />
          )}
          {acquisitionTabs.includes(tab) && (
            <>
              <GoogleReconnectNotice />
              <div
                hidden={tab !== "Kontakte finden"}
                className="acquisition-research"
              >
                <button
                  className="secondary"
                  onClick={() => setTab("Kontakte")}
                >
                  Zur Kontaktliste
                </button>
                <section className="studioone-area-intro">
                  <p className="studioone-area-kicker">STUDIOONE · AKQUISE</p>
                  <h2>Wen möchtest du erreichen?</h2>
                  <p>
                    Passende Unternehmen finden und belegte Kontakte in deine
                    Liste übernehmen.
                  </p>
                </section>
                <LeadResearchPanel />
                <MailAssistant
                  mode="RESEARCH"
                  expanded
                  refresh={refresh}
                  persistenceKey={`acquisition-research:${data.user.id}`}
                  contacts={data.contacts}
                  onOpenContacts={() => setTab("Kontakte")}
                />
              </div>
              {tab === "Mail-Studio" && acquisitionWizard && (
                <AcquisitionWizard
                  persistenceKey={`acquisition-wizard:${data.user.id}`}
                  contacts={data.contacts}
                  refresh={refresh}
                  onOpenHistory={() => setTab("Versandhistorie")}
                />
              )}
              {!acquisitionWizard && (
                <div hidden={tab !== "Mail-Studio"}>
                  <MailStudio
                    initialContactIds={managedSelection.contacts}
                    initialDraftIds={managedSelection.drafts}
                    onOpenShipping={() => setTab("Versandhistorie")}
                    persistenceKey={`mail-work:${data.user.id}`}
                    filters={contactFilters}
                    onFiltersChange={(value) => {
                      setContactFilters(value);
                      setSelected([]);
                    }}
                    drafts={data.drafts}
                    contacts={data.contacts}
                    refresh={refresh}
                    onBusyChange={setBusy}
                    openContact={(id) => {
                      const c = data.contacts.find((c) => c.id === id);
                      if (c) openContact(c);
                    }}
                    openDraft={(id) => {
                      const d = data.drafts.find((d) => d.id === id);
                      if (d) openDraft(d);
                    }}
                  />
                </div>
              )}
            </>
          )}
          {tab === "Kontakte" && (
            <section className="panel">
              <details className="contact-add-menu" id="masterliste-werkzeuge">
                <summary>Kontakte hinzufügen</summary>
                <div className="actions">
                  <button
                    className="secondary"
                    disabled={busy}
                    onClick={() => setTab("Kontakte finden")}
                  >
                    Kontakte recherchieren
                  </button>
                  <button
                    className="secondary"
                    onClick={() => openContact(null)}
                  >
                    Kontakt erfassen
                  </button>
                  <label className="file-button">
                    Kontakte importieren
                    <input
                      type="file"
                      accept=".csv,.xlsx"
                      disabled={busy}
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (f) {
                          const body = new FormData();
                          body.set("file", f);
                          action(async () => {
                            const r = await post("contacts/import", body);
                            return `${r.imported} ${r.imported === 1 ? "Kontakt" : "Kontakte"} importiert, ${r.duplicates} ${r.duplicates === 1 ? "Dublette" : "Dubletten"} oder bereits vorhandene Personen übersprungen. Kontakte ohne E-Mail werden ebenfalls übernommen.`;
                          }, "Import abgeschlossen.");
                        }
                        e.target.value = "";
                      }}
                    />
                  </label>
                  <button
                    type="button"
                    className="secondary"
                    disabled={busy}
                    onClick={() =>
                      action(async () => {
                        const result = await post("contacts/sheets", {});
                        return `Masterliste übernommen: ${result.imported ?? 0} neue Kontakte, ${result.duplicates ?? 0} bereits vorhanden. Keine Versandfreigabe erteilt.`;
                      })
                    }
                  >
                    {busy ? "Import läuft …" : "Aus Google Drive importieren"}
                  </button>
                </div>
              </details>
              <div className="toolbar">
                <label className="search">
                  Suche
                  <input
                    placeholder="Organisation, Person, Ort oder E-Mail"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                  />
                </label>
                <label>
                  Status
                  <select
                    value={filter}
                    onChange={(e) => setFilter(e.target.value)}
                  >
                    <option value="">Alle Status</option>
                    {Object.entries(contactStageLabels).map(
                      ([value, label]) => (
                        <option key={value} value={value}>
                          {label}
                        </option>
                      ),
                    )}
                    <option value="FOLLOW_UP">Wiedervorlage fällig</option>
                  </select>
                </label>
              </div>
              <details>
                <summary>Nach Unternehmen oder Branche filtern</summary>
                <ContactFilters
                  contacts={data.contacts}
                  value={contactFilters}
                  onChange={(value) => {
                    setContactFilters(value);
                    setSelected([]);
                  }}
                  disabled={busy}
                />
              </details>
              <div className="table-note">
                {contacts.length} Kontakte · {selected.length} ausgewählt
              </div>
              <ContactTable
                contacts={contacts}
                selected={selected}
                setSelected={setSelected}
                open={openContact}
                archive={archive}
                remove={removeContact}
                busy={busy}
              />
              {selected.length > 0 && (
                <div className="mail-selection-bar">
                  <strong>
                    {selected.length}{" "}
                    {selected.length === 1 ? "Kontakt" : "Kontakte"} ausgewählt
                  </strong>
                  {selected.length > 200 && (
                    <span>
                      Bitte höchstens 200 Kontakte pro Versand auswählen.
                    </span>
                  )}
                  <button
                    disabled={busy || selected.length > 200}
                    onClick={() => {
                      openMailSelection(selected);
                    }}
                  >
                    {selected.length} Mails erstellen →
                  </button>
                </div>
              )}
            </section>
          )}
          {["Versandhistorie", "E-Mail-Entwürfe", "Freigaben"].includes(
            tab,
          ) && (
            <details className="panel">
              <summary>Frühere Entwürfe und Versionen</summary>
              <section>
                <div className="section-head">
                  <h2>
                    {tab === "Freigaben"
                      ? "Zur persönlichen Prüfung"
                      : "Alle Nachrichtenversionen"}
                  </h2>
                  <span className="muted">{data.generator}</span>
                </div>
                <div className="draft-list">
                  {drafts.map((d) => {
                    const c = data.contacts.find((c) => c.id === d.contactId);
                    return (
                      <button
                        className="draft-row"
                        disabled={busy}
                        key={d.id}
                        onClick={() => openDraft(d)}
                      >
                        <span className="draft-symbol">↗</span>
                        <div>
                          <strong>{d.versions[0].subject}</strong>
                          <p>
                            {c?.organisation} · {d.versions[0].recipient}
                          </p>
                        </div>
                        <span className="muted">V{d.version}</span>
                        <Badge value={latest(d)} />
                        <span>Öffnen ↗</span>
                      </button>
                    );
                  })}
                  {!drafts.length && (
                    <p className="empty">
                      Keine Entwürfe in dieser Ansicht. Erstellen Sie einen
                      Entwurf bei einem verifizierten Kontakt.
                    </p>
                  )}
                </div>
              </section>
            </details>
          )}
          {tab === "Versandhistorie" &&
            (() => {
              // Erfolgskontrolle: Wie viele der angeschriebenen Kontakte haben
              // geantwortet? Antworten werden beim Kontakt erfasst.
              const contacted = data.contacts.filter(
                (c) =>
                  !c.archivedAt &&
                  (["SENT", "REPLIED", "DO_NOT_CONTACT"].includes(c.status) ||
                    Boolean(c.replyOutcome)),
              );
              const replied = contacted.filter(
                (c) => c.replyOutcome || c.status === "REPLIED",
              ).length;
              const stopped = contacted.filter(
                (c) => c.status === "DO_NOT_CONTACT",
              ).length;
              const rate = contacted.length
                ? Math.round((replied / contacted.length) * 100)
                : 0;
              return (
                <section className="panel" aria-label="Antworten">
                  <h2>Antworten</h2>
                  <p role="status">
                    {contacted.length === 0
                      ? "Noch kein Kontakt angeschrieben."
                      : `${replied} von ${contacted.length} angeschriebenen Kontakten haben geantwortet (${rate} %). ${stopped} möchten nicht mehr kontaktiert werden.`}
                  </p>
                  <p className="panel-note">
                    Trage jede Antwort beim Kontakt ein, auch ein «Kein
                    Interesse». So siehst du, was die Akquise bringt, und
                    niemand wird ungewollt nochmals angeschrieben.
                  </p>
                  <button
                    type="button"
                    className="secondary"
                    onClick={() => setTab("Kontakte")}
                  >
                    Antwort bei einem Kontakt erfassen
                  </button>
                </section>
              );
            })()}
          {tab === "Versandhistorie" && (
            <MailSchedule
              onReviewApproved={(ids) => {
                openMailSelection(
                  data.drafts
                    .filter((d) => ids.includes(d.id))
                    .map((d) => d.contactId),
                  ids,
                );
              }}
              drafts={data.drafts}
              openDraft={(id) => {
                const d = data.drafts.find((d) => d.id === id);
                if (d) openDraft(d);
              }}
            />
          )}
          {tab === "Versandhistorie" && (
            <details className="panel">
              <summary>Vollständiges Versandprotokoll</summary>
              <div className="section-head">
                <h2>Nachrichtenprotokoll</h2>
                <span className="test-tag">{mailLabel}</span>
              </div>
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>Empfänger</th>
                      <th>Version</th>
                      <th>Status</th>
                      <th>Message-ID</th>
                      <th>Zeitpunkt</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.deliveries.map((d) => (
                      <tr key={d.id}>
                        <td>{d.recipient}</td>
                        <td>V{d.version}</td>
                        <td>
                          <Badge value={d.status} />
                        </td>
                        <td className="mono">
                          {d.messageId}
                          <small>
                            {d.mode} · {d.envelopeRecipients?.join(", ")}
                          </small>
                          {d.error && <small>{d.error}</small>}
                        </td>
                        <td>{date(d.createdAt)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {!data.deliveries.length && (
                <p className="empty">Keine Nachrichten. {mailLabel}.</p>
              )}
            </details>
          )}
          {tab === "Einstellungen" && (
            <>
              <div className="settings-grid">
                <AiProviderSetting />
                <section className="panel padded">
                  <h2>Verbindungen & Sicherheit</h2>
                  <button
                    className="secondary"
                    onClick={() => {
                      navigate({ section: "Mail-Studio" });
                      setManagedSelection({ contacts: [], drafts: [] });
                      setAcquisitionWizard(false);
                    }}
                  >
                    Mail-Studio verwalten
                  </button>
                  <dl>
                    <dt>Metanet SMTP</dt>
                    <dd>jovinus.metanet.ch</dd>
                    <dt>Absender</dt>
                    <dd>njeker@studiojeker.ch</dd>
                    <dt>Port / Verschlüsselung</dt>
                    <dd>
                      {data.smtpPort
                        ? `${data.smtpPort} / ${data.smtpSecure ? "TLS" : "STARTTLS"}`
                        : "Noch durch Metanet zu bestätigen"}
                    </dd>
                    <dt>Externer Versand</dt>
                    <dd>
                      {data.externalSending ? (
                        mailLabel
                      ) : (
                        <Badge value="BLOCKED" />
                      )}
                    </dd>
                    <dt>IMAP</dt>
                    <dd>Header-Zuordnung vorbereitet · nicht verbunden</dd>
                    <dt>Google Sheets</dt>
                    <dd>Manueller, lesender Import</dd>
                  </dl>
                  <button
                    disabled={busy}
                    onClick={() =>
                      action(
                        () => post("contacts/sheets", {}),
                        "Sheets-Import abgeschlossen; neue Kontakte bleiben ungeprüft.",
                      )
                    }
                  >
                    Google Sheets synchronisieren ↗
                  </button>
                  <p className="muted">
                    Bestehende Dubletten werden übersprungen. Keine
                    Statusübernahme, keine Versandwarteschlange.
                  </p>
                  <h3>Interne Testmail</h3>
                  <p>
                    Sendet einen neutralen Verbindungstest ausschliesslich an
                    njeker@studiojeker.ch. Es wird kein Akquisekontakt
                    freigegeben.
                  </p>
                  <button
                    disabled={
                      busy || data.mailMode !== "test" || !data.externalSending
                    }
                    onClick={() =>
                      action(async () => {
                        const result = await post("smtp/test", {
                          confirmed: true,
                          requestId: crypto.randomUUID(),
                        });
                        return result.message;
                      })
                    }
                  >
                    Testmail an njeker@studiojeker.ch senden
                  </button>
                  <p className="muted">
                    Benötigt den internen SMTP-Testmodus. Höchstens ein Test pro
                    Minute.
                  </p>
                  <h3>Berechtigte Konten</h3>
                  {data.users.map((u) => (
                    <p key={u.id}>{u.name} · Verwaltung & Freigabe</p>
                  ))}
                </section>
                <section className="panel padded">
                  <h2>Zentrale Sperrliste</h2>
                  <p className="muted">
                    Widersprüche sperren alle Entwürfe dieser Adresse sofort.
                  </p>
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      const f = new FormData(e.currentTarget);
                      action(
                        () =>
                          post("suppression", {
                            email: f.get("email"),
                            reason: f.get("reason"),
                          }),
                        "Adresse gesperrt.",
                      );
                    }}
                  >
                    <label>
                      E-Mail
                      <input name="email" type="email" required />
                    </label>
                    <label>
                      Grund
                      <input name="reason" minLength={3} required />
                    </label>
                    <button disabled={busy}>Adresse sperren</button>
                  </form>
                  {data.suppressions.map((s) => (
                    <div className="suppression" key={s.email}>
                      <strong>{s.email}</strong>
                      <p>{s.reason}</p>
                    </div>
                  ))}
                </section>
              </div>
              <section className="panel">
                <div className="section-head">
                  <h2>Audit-Protokoll</h2>
                  <span>Letzte 100 Einträge</span>
                </div>
                <div className="table-wrap">
                  <table>
                    <thead>
                      <tr>
                        <th>Aktion</th>
                        <th>Benutzer</th>
                        <th>Zeitpunkt</th>
                        <th>Details</th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.audits.map((a) => (
                        <tr key={a.id}>
                          <td>{a.action}</td>
                          <td>{a.user.name}</td>
                          <td>{date(a.createdAt)}</td>
                          <td className="mono">{JSON.stringify(a.detail)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
            </>
          )}
          <footer>
            STUDIOJEKER · WE CREATE VISIBILITY.{" "}
            <span>StudioONE V1 / intern</span>
          </footer>
        </main>
      </div>
      {showContact && (
        <div className="modal-backdrop">
          <section
            className="modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="contact-title"
          >
            <div className="section-head">
              <h2 id="contact-title">
                {contact ? "Kontakt bearbeiten" : "Kontakt erfassen"}
              </h2>
              <button
                className="quiet"
                aria-label="Schliessen"
                onClick={() => setShowContact(false)}
              >
                ✕
              </button>
            </div>
            {contact && (
              <details className="panel">
                <summary>Bisherige Mails & Kontaktaktionen</summary>
                {data.drafts
                  .filter((d) => d.contactId === contact.id)
                  .map((d) => (
                    <p key={d.id}>
                      {d.versions[0]?.subject} ·{" "}
                      {data.deliveries
                        .filter((delivery) => delivery.draftId === d.id)
                        .map(
                          (delivery) =>
                            `${labels[delivery.status] || delivery.status} · ${date(delivery.createdAt)}`,
                        )
                        .join(" · ") || "Entwurf"}
                    </p>
                  ))}
                {!data.drafts.some((d) => d.contactId === contact.id) && (
                  <p>Noch keine Mails vorhanden.</p>
                )}
                <div className="actions">
                  <button
                    className="secondary"
                    disabled={busy}
                    onClick={() => archive(contact)}
                  >
                    {contact.archivedAt
                      ? "Kontakt wiederherstellen"
                      : "Kontakt archivieren"}
                  </button>
                  <button
                    className="secondary"
                    disabled={
                      busy ||
                      !contact.email ||
                      contact.status === "DO_NOT_CONTACT"
                    }
                    onClick={() => {
                      if (
                        !window.confirm(
                          `${contact.email} nicht mehr kontaktieren? Weitere Akquise-Mails an diese Adresse werden gesperrt.`,
                        )
                      )
                        return;
                      void action(async () => {
                        await post("suppression", {
                          email: contact.email,
                          reason:
                            "Im Kontakt ausdrücklich vom Versand ausgeschlossen",
                        });
                        setShowContact(false);
                      }, "Kontakt vom Versand ausgeschlossen.");
                    }}
                  >
                    Nicht mehr kontaktieren
                  </button>
                  <button
                    className="danger"
                    disabled={busy}
                    onClick={() => removeContact(contact)}
                  >
                    Kontakt löschen
                  </button>
                </div>
              </details>
            )}
            {contact && (
              <ContactReply
                key={contact.id + ":" + contact.revision}
                contact={contact}
                busy={busy}
                save={(body) =>
                  action(async () => {
                    await post("contacts/" + contact.id + "/reply", body);
                    setShowContact(false);
                  }, "Antwort gespeichert. Weitere Akquise-Mails an diese Adresse sind gestoppt.")
                }
              />
            )}
            <form onSubmit={saveContact}>
              <div className="form-grid">
                <label>
                  Anrede
                  <select
                    value={form.salutation}
                    onChange={(e) =>
                      setForm({ ...form, salutation: e.target.value })
                    }
                  >
                    <option value="">
                      {suggestSalutation(form.firstName) === "FRAU"
                        ? "Automatisch (Frau)"
                        : suggestSalutation(form.firstName) === "HERR"
                          ? "Automatisch (Herr)"
                          : "Automatisch (nur «Guten Tag»)"}
                    </option>
                    <option value="FRAU">Frau</option>
                    <option value="HERR">Herr</option>
                  </select>
                </label>
                {(
                  [
                    ["organisation", "Firma / Organisation"],
                    ["firstName", "Vorname"],
                    ["lastName", "Nachname"],
                    ["email", "Geschäftliche E-Mail-Adresse"],
                  ] as [
                    (
                      | "organisation"
                      | "industry"
                      | "region"
                      | "firstName"
                      | "lastName"
                      | "position"
                      | "email"
                      | "website"
                      | "sourceUrl"
                      | "verifiedAt"
                      | "service"
                    ),
                    string,
                  ][]
                ).map(([key, label]) => (
                  <label key={key}>
                    {label}
                    <input
                      type={
                        key === "email"
                          ? "email"
                          : key === "verifiedAt"
                            ? "date"
                            : ["website", "sourceUrl"].includes(key)
                              ? "url"
                              : "text"
                      }
                      value={form[key]}
                      required={[
                        "organisation",
                        "firstName",
                        "lastName",
                      ].includes(key)}
                      onChange={(e) =>
                        setForm({ ...form, [key]: e.target.value })
                      }
                    />
                  </label>
                ))}
              </div>
              {/* Für den ersten Kontakt genügen vier Angaben. Recherche- und
                  Rechtsfelder bleiben vollständig erhalten, aber eingeklappt. */}
              <details className="panel" open={Boolean(contact)}>
                <summary>
                  Weitere Angaben: Branche, Quelle und rechtliche Einordnung
                </summary>
                <div className="form-grid">
                  {(
                    [
                      ["industry", "Branche"],
                      ["region", "Ort / Region"],
                      ["position", "Aktuelle Funktion"],
                      ["website", "Website"],
                      ["sourceUrl", "Quellen-URL"],
                      ["verifiedAt", "Letzte Verifikation"],
                      ["service", "Empfohlene Dienstleistung"],
                    ] as [
                      (
                        | "organisation"
                        | "industry"
                        | "region"
                        | "firstName"
                        | "lastName"
                        | "position"
                        | "email"
                        | "website"
                        | "sourceUrl"
                        | "verifiedAt"
                        | "service"
                      ),
                      string,
                    ][]
                  ).map(([key, label]) => (
                    <label key={key}>
                      {label}
                      <input
                        type={
                          key === "email"
                            ? "email"
                            : key === "verifiedAt"
                              ? "date"
                              : ["website", "sourceUrl"].includes(key)
                                ? "url"
                                : "text"
                        }
                        value={form[key]}
                        required={[
                          "organisation",
                          "firstName",
                          "lastName",
                        ].includes(key)}
                        onChange={(e) =>
                          setForm({ ...form, [key]: e.target.value })
                        }
                      />
                    </label>
                  ))}
                  <label>
                    Vertrauensstatus
                    <select
                      value={form.confidence}
                      onChange={(e) =>
                        setForm({ ...form, confidence: e.target.value })
                      }
                    >
                      <option value="UNCONFIRMED">Unbestätigt</option>
                      <option value="ESTIMATED">Geschätzt</option>
                      <option value="GENERAL">Allgemeine Adresse</option>
                      <option value="VERIFIED">
                        Persönliche Adresse verifiziert
                      </option>
                    </select>
                  </label>
                  <label>
                    Rechtliche Kontaktkategorie
                    <select
                      value={form.legalCategory}
                      onChange={(e) =>
                        setForm({ ...form, legalCategory: e.target.value })
                      }
                    >
                      <option value="UNASSESSED">Ungeprüft</option>
                      <option value="CONSENT_DOCUMENTED">
                        Einwilligung dokumentiert
                      </option>
                      <option value="EXISTING_RELATIONSHIP">
                        Bestehende Beziehung
                      </option>
                      <option value="OTHER_REVIEW_REQUIRED">
                        Separate Prüfung erforderlich
                      </option>
                      <option value="PUBLIC_AUTHORITY">
                        Öffentlicher Auftraggeber
                      </option>
                    </select>
                  </label>
                  <label>
                    Verantwortlich
                    <select
                      value={form.owner}
                      onChange={(e) =>
                        setForm({ ...form, owner: e.target.value })
                      }
                    >
                      <option value="">Nicht zugewiesen</option>
                      {data.users.map((u) => (
                        <option key={u.id}>{u.name}</option>
                      ))}
                    </select>
                  </label>
                </div>
                <label>
                  Dokumentierter Anknüpfungspunkt
                  <textarea
                    rows={3}
                    value={form.hook}
                    onChange={(e) => setForm({ ...form, hook: e.target.value })}
                  />
                </label>
                <label>
                  Interne Notizen
                  <textarea
                    rows={2}
                    value={form.notes}
                    onChange={(e) =>
                      setForm({ ...form, notes: e.target.value })
                    }
                  />
                </label>
                <label className="check">
                  <input
                    type="checkbox"
                    checked={form.publicAuthority}
                    onChange={(e) =>
                      setForm({ ...form, publicAuthority: e.target.checked })
                    }
                  />
                  Öffentlicher Auftraggeber · beschaffungsrechtliche Prüfung
                  erforderlich
                </label>
                <label className="check">
                  <input
                    type="checkbox"
                    checked={form.newsletterConsent}
                    onChange={(e) =>
                      setForm({ ...form, newsletterConsent: e.target.checked })
                    }
                  />
                  Separate Newsletter-Einwilligung dokumentiert
                </label>
                <label>
                  Nachweis der Newsletter-Einwilligung
                  <input
                    value={form.newsletterEvidence}
                    onChange={(e) =>
                      setForm({ ...form, newsletterEvidence: e.target.value })
                    }
                  />
                </label>
              </details>
              <p className="warning">
                Jede Kontaktänderung macht bestehende Freigaben und die
                rechtliche Prüfung ungültig.
              </p>
              <div className="actions">
                <button disabled={busy}>Kontakt speichern</button>
                {contact && (
                  <button
                    className="secondary"
                    type="button"
                    disabled={busy}
                    onClick={() =>
                      action(async () => {
                        const created = await post("drafts", {
                          contactId: contact.id,
                        });
                        setShowContact(false);
                        openMailSelection([contact.id], [created.id]);
                      }, "Lokaler Entwurf erstellt.")
                    }
                  >
                    Entwurf vorbereiten ↗
                  </button>
                )}
              </div>
            </form>
            {contact && (
              <details className="legal">
                <summary>Weitere Versandangaben</summary>
                <p>
                  Eine publizierte Geschäftsadresse ist keine Werbeeinwilligung.
                  Die Kategorie allein erteilt keine Freigabe.
                </p>
                <p>
                  Letzte Prüfung:{" "}
                  {contact.legalReviews[0]
                    ? contact.legalReviews[0].allowed
                      ? "Zulässig"
                      : "Nicht zulässig"
                    : "Ausstehend"}
                </p>
                <label>
                  Rechtsgrundlage und Nachweis
                  <textarea
                    minLength={15}
                    rows={3}
                    value={rationale}
                    onChange={(e) => setRationale(e.target.value)}
                  />
                </label>
                <label className="check">
                  <input
                    type="checkbox"
                    checked={procurement}
                    onChange={(e) => setProcurement(e.target.checked)}
                  />
                  Beschaffungsrecht separat geprüft
                </label>
                <div className="actions">
                  <button
                    disabled={busy || rationale.trim().length < 15}
                    onClick={() =>
                      action(async () => {
                        await post("legal", {
                          contactId: contact.id,
                          revision: contact.revision,
                          allowed: true,
                          rationale,
                          procurementReviewed: procurement,
                        });
                        setShowContact(false);
                      }, "Rechtliche Prüfung dokumentiert.")
                    }
                  >
                    Zulässigkeit dokumentieren
                  </button>
                  <button
                    className="secondary"
                    disabled={busy || rationale.trim().length < 15}
                    onClick={() =>
                      action(async () => {
                        await post("legal", {
                          contactId: contact.id,
                          revision: contact.revision,
                          allowed: false,
                          rationale,
                          procurementReviewed: procurement,
                        });
                        setShowContact(false);
                      })
                    }
                  >
                    Nicht zulässig
                  </button>
                </div>
              </details>
            )}
            {error && (
              <p role="alert" className="error">
                {error}
              </p>
            )}
          </section>
        </div>
      )}
      {draft && (
        <div className="modal-backdrop">
          <section
            className="modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="draft-title"
          >
            <div className="section-head">
              <h2 id="draft-title">Nachricht prüfen · Version {version}</h2>
              <button
                className="quiet"
                aria-label="Schliessen"
                onClick={() => setDraft(null)}
              >
                ✕
              </button>
            </div>
            <p className="muted">
              {
                data.contacts.find((c) => c.id === draft.contactId)
                  ?.organisation
              }{" "}
              · Absender: Nora Jeker, njeker@studiojeker.ch
            </p>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                action(async () => {
                  await post("drafts/" + draft.id, { version, ...message });
                  setDraft(null);
                }, "Neue Version gespeichert. Bisherige Freigaben sind ungültig.");
              }}
            >
              <label>
                Empfänger
                <input
                  type="email"
                  required
                  value={message.recipient}
                  onChange={(e) => {
                    setMessage({ ...message, recipient: e.target.value });
                    setRead(false);
                  }}
                />
              </label>
              <label>
                Betreff
                <input
                  required
                  maxLength={250}
                  value={message.subject}
                  onChange={(e) => {
                    setMessage({ ...message, subject: e.target.value });
                    setRead(false);
                  }}
                />
              </label>
              <label>
                Vollständige Nachricht
                <textarea
                  className="email-body"
                  aria-label="Vollständige Nachricht"
                  rows={17}
                  required
                  value={message.body}
                  onChange={(e) => {
                    setMessage({ ...message, body: e.target.value });
                    setRead(false);
                  }}
                />
              </label>
              <MailContentEditor
                disabled={busy}
                onApply={async (content) => {
                  setMessage({
                    ...message,
                    body: appendMailContent(message.body, content),
                  });
                  setRead(false);
                }}
              />
              <button disabled={busy || !dirty}>
                Als neue Version speichern
              </button>
            </form>
            <section
              aria-label="Mailvorschau mit Signatur"
              style={{ marginTop: 24 }}
            >
              <h3>Mailvorschau mit Signatur</h3>
              <div
                style={{
                  padding: 16,
                  border: "1px solid #c8cfd1",
                  background: "#fff",
                }}
                dangerouslySetInnerHTML={{
                  __html: signedMessage(message.body, true).html,
                }}
              />
            </section>
            {!draft.versions[0].signatureCurrent && (
              <p className="warning">
                Die neue Signatur ist noch nicht Bestandteil dieser
                gespeicherten Version. Bitte als neue Version speichern und
                erneut prüfen.
              </p>
            )}
            <label className="check read-check">
              <input
                type="checkbox"
                checked={read}
                disabled={dirty}
                onChange={(e) => setRead(e.target.checked)}
              />
              Ich habe Empfänger, Betreff und die vollständige Nachricht dieser
              Version einschliesslich Signatur gelesen und geprüft.
            </label>
            {dirty && (
              <p className="warning">
                Änderungen zuerst als neue Version speichern und erneut öffnen.
              </p>
            )}
            <div className="actions">
              <button
                disabled={busy || dirty || !read}
                onClick={() => review("APPROVED")}
              >
                Version {version} freigeben ✓
              </button>
              <button
                className="secondary"
                disabled={busy || dirty}
                onClick={() => review("PENDING")}
              >
                Zur Prüfung vorlegen
              </button>
              <button
                className="danger"
                disabled={busy || dirty}
                onClick={() => review("REJECTED")}
              >
                Ablehnen
              </button>
              <button
                className="secondary"
                disabled={busy || dirty || latest(draft) !== "APPROVED"}
                onClick={() =>
                  action(
                    () => post("simulate", { draftId: draft.id, version }),
                    "Nur lokal simuliert. Keine E-Mail wurde versandt.",
                  )
                }
              >
                Lokal simulieren
              </button>
            </div>
            {data.externalSending && (
              <section className="legal">
                <label className="check">
                  <input
                    type="checkbox"
                    checked={dispatchConfirm}
                    disabled={dirty}
                    onChange={(e) => setDispatchConfirm(e.target.checked)}
                  />
                  {data.mailMode === "test"
                    ? "Ich bestätige den Versand dieser Version ausschliesslich an die serverseitig festgelegten internen Testempfänger."
                    : "Ich bestätige den tatsächlichen Versand dieser freigegebenen Version an den angezeigten Kontakt."}
                </label>
                <button
                  disabled={
                    busy ||
                    dirty ||
                    !dispatchConfirm ||
                    latest(draft) !== "APPROVED"
                  }
                  onClick={() =>
                    action(async () => {
                      const result = await post("send", {
                        draftId: draft.id,
                        version,
                        confirmDispatch: true,
                      });
                      setDispatchConfirm(false);
                      if (
                        !["SENT", "TEST_SENT"].includes(result.delivery.status)
                      )
                        throw new Error(
                          "Zustellung nicht bestätigt. Protokoll prüfen; nicht erneut senden.",
                        );
                      setDraft(null);
                    }, "Versand protokolliert.")
                  }
                >
                  {data.mailMode === "test"
                    ? "Internen Test versenden"
                    : "Freigegebene Version versenden"}
                </button>
              </section>
            )}
            <p className="warning">
              {mailLabel}. Freigabe und rechtliche Prüfung sind getrennte
              Entscheidungen. Unklare Zustellungen werden niemals automatisch
              wiederholt.
            </p>
            <details>
              <summary>Versionen & Freigabeprotokoll</summary>
              {draft.versions.map((v) => (
                <details key={v.id}>
                  <summary>
                    Version {v.version} · {date(v.createdAt)}
                  </summary>
                  <p>{v.recipient}</p>
                  <strong>{v.subject}</strong>
                  <pre>{v.body}</pre>
                </details>
              ))}
              {draft.approvals.map((a) => (
                <p key={a.id}>
                  {a.user.name} · V{a.version} · {labels[a.status]} ·{" "}
                  {date(a.createdAt)}
                </p>
              ))}
            </details>
            {error && (
              <p role="alert" className="error">
                {error}
              </p>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
function ContactTable({
  contacts,
  selected,
  setSelected,
  open,
  archive,
  remove,
  busy,
}: {
  archive: (c: C) => void;
  remove: (c: C) => void;
  busy: boolean;
  contacts: C[];
  selected: string[];
  setSelected: (v: string[]) => void;
  open: (c: C) => void;
}) {
  return (
    <div className="table-wrap contact-table">
      <table>
        <thead>
          <tr>
            <th>
              <input
                aria-label="Alle sichtbaren Kontakte auswählen"
                type="checkbox"
                checked={
                  contacts.length > 0 &&
                  contacts.every((c) => selected.includes(c.id))
                }
                onChange={(e) =>
                  setSelected(
                    e.target.checked
                      ? [
                          ...new Set([
                            ...selected,
                            ...contacts.map((c) => c.id),
                          ]),
                        ]
                      : selected.filter(
                          (id) => !contacts.some((c) => c.id === id),
                        ),
                  )
                }
              />
            </th>
            <th>Organisation / Kontakt</th>
            <th>E-Mail</th>
            <th>Status</th>
            <th>
              <span className="sr-only">Aktion</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {contacts.map((c) => (
            <tr key={c.id}>
              <td>
                <input
                  type="checkbox"
                  aria-label={`${c.organisation} auswählen`}
                  checked={selected.includes(c.id)}
                  onChange={(e) =>
                    setSelected(
                      e.target.checked
                        ? [...selected, c.id]
                        : selected.filter((id) => id !== c.id),
                    )
                  }
                />
              </td>
              <td>
                <button className="contact-link" onClick={() => open(c)}>
                  {c.organisation}
                </button>
                <small>
                  {c.firstName} {c.lastName}
                </small>
                {c.publicAuthority && (
                  <small className="public">Öffentlicher Auftraggeber</small>
                )}
              </td>
              <td>{c.email || "E-Mail fehlt"}</td>
              <td>
                <span className={`badge b-${contactStage(c)}`}>
                  {contactStageLabels[contactStage(c)]}
                </span>
                {c.replyOutcome && (
                  <small>{replyLabels[c.replyOutcome] || c.replyOutcome}</small>
                )}
                {contactStage(c) === "NEW" &&
                  (c as C & { deliveryBlocked?: boolean }).deliveryBlocked && (
                    <small>Mail eingeplant oder in Bearbeitung</small>
                  )}
                {c.followUpOn && (
                  <small>
                    Wiedervorlage: {c.followUpOn.split("-").reverse().join(".")}
                  </small>
                )}
              </td>
              <td>
                <details className="contact-row-menu">
                  <summary aria-label={`Aktionen für ${c.organisation}`}>
                    •••
                  </summary>
                  <button
                    className="quiet"
                    disabled={busy}
                    onClick={() => open(c)}
                  >
                    Bearbeiten
                  </button>
                  {["SENT", "REPLIED"].includes(c.status) && (
                    <button
                      className="quiet"
                      disabled={busy}
                      onClick={() => open(c)}
                    >
                      Antwort erfassen
                    </button>
                  )}
                  <button
                    className="quiet"
                    disabled={busy}
                    onClick={() => archive(c)}
                  >
                    {c.archivedAt ? "Wiederherstellen" : "Archivieren"}
                  </button>
                  <button
                    className="quiet"
                    disabled={busy}
                    onClick={() => remove(c)}
                  >
                    Löschen
                  </button>
                </details>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
