"use client";
import { useEffect, useState } from "react";
import Icon, { type IconName } from "../Icon";
import AiComposer from "./AiComposer";
import { targetLabel } from "./routing";
import type { DashboardTarget } from "../Dashboard";
import type { cockpitState } from "@/lib/cockpit";
import type { dashboardState } from "@/lib/dashboard";
import { studioColors, v1Groups } from "@/lib/workspace-navigation";

type CockpitData = Awaited<ReturnType<typeof cockpitState>>;
type Projects = Awaited<ReturnType<typeof dashboardState>>["projects"];

export type CockpitCounts = {
  contacts: number;
  mailDrafts: number;
  mailApprovals: number;
  replies: number;
  followUps: number;
};
export type TodayItem = {
  icon: IconName;
  label: string;
  detail?: string;
  open: () => void;
};

export const studioIcons: Record<string, IconName> = {
  marketing: "target",
  content: "spark",
  publishing: "send",
  sales: "handshake",
  business: "doc",
  analytics: "chart",
};

export function useCockpitData() {
  const [data, setData] = useState<CockpitData | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/cockpit", { cache: "no-store", signal: controller.signal })
      .then(async (r) => {
        if (!r.ok) throw new Error();
        const json = await r.json();
        if (!json || !Array.isArray(json.review)) throw new Error();
        setData(json);
      })
      .catch(() => {
        if (!controller.signal.aborted) setFailed(true);
      });
    return () => controller.abort();
  }, []);
  return { data, failed };
}

export function todayItems(
  counts: CockpitCounts,
  data: CockpitData | null,
  onOpen: (target: DashboardTarget) => void,
  onContacts: (filter: string) => void,
): TodayItem[] {
  const n = (count: number, one: string, many: string) =>
    count === 1 ? one : `${count} ${many}`;
  const when = (iso: string) =>
    new Date(iso).toLocaleString("de-CH", {
      timeZone: "Europe/Zurich",
      weekday: "short",
      day: "numeric",
      month: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  return [
    ...(counts.mailApprovals
      ? [
          {
            icon: "mail" as IconName,
            label: n(
              counts.mailApprovals,
              "1 Akquise-Mail freigeben",
              "Akquise-Mails freigeben",
            ),
            open: () => onOpen({ section: "Freigaben" }),
          },
        ]
      : []),
    ...(data?.review ?? []).map((c) => ({
      icon: "check" as IconName,
      label: `Freigabe: ${c.title}`,
      detail: c.section,
      open: () => onOpen({ section: c.section, projectId: c.id }),
    })),
    ...(data?.scheduled ?? []).map((c) => ({
      icon: "calendar" as IconName,
      label: c.title,
      detail: `Geplant · ${when(c.at)}`,
      open: () => onOpen({ section: c.section, projectId: c.id }),
    })),
    ...(counts.replies
      ? [
          {
            icon: "people" as IconName,
            label: n(
              counts.replies,
              "1 Antwort auf eine Akquise-Mail",
              "Antworten auf Akquise-Mails",
            ),
            detail: "Offene Kundenanfragen",
            open: () => onContacts("REPLIED"),
          },
        ]
      : []),
    ...(counts.followUps
      ? [
          {
            icon: "history" as IconName,
            label: n(
              counts.followUps,
              "1 fällige Wiedervorlage",
              "fällige Wiedervorlagen",
            ),
            open: () => onContacts("FOLLOW_UP"),
          },
        ]
      : []),
    ...(counts.mailDrafts
      ? [
          {
            icon: "pen" as IconName,
            label: n(
              counts.mailDrafts,
              "1 Akquise-Mail fertigstellen",
              "Akquise-Mails fertigstellen",
            ),
            open: () => onOpen({ section: "Mail-Studio" }),
          },
        ]
      : []),
  ];
}

export function TodayList({ items }: { items: TodayItem[] }) {
  if (!items.length)
    return (
      <p className="v1-empty">
        Heute ist nichts offen. Neue Freigaben, geplante Veröffentlichungen und
        Wiedervorlagen erscheinen hier.
      </p>
    );
  return (
    <ul className="v1-today">
      {items.map((item, i) => (
        <li key={`${item.label}-${i}`}>
          <button type="button" onClick={item.open}>
            <Icon name={item.icon} size={20} />
            <span>
              {item.label}
              {item.detail && <small>{item.detail}</small>}
            </span>
            <Icon name="chevron" size={18} />
          </button>
        </li>
      ))}
    </ul>
  );
}

const kindIcons: Record<string, IconName> = {
  Kampagnen: "target",
  Newsletter: "mail",
  "Social Media": "megaphone",
  "Content-Studio": "spark",
  Website: "desktop",
};

export default function Cockpit({
  name,
  counts,
  onOpen,
  onTask,
  onContacts,
}: {
  name: string;
  counts: CockpitCounts;
  onOpen: (target: DashboardTarget) => void;
  onTask: (prompt: string) => void;
  onContacts: (filter: string) => void;
}) {
  const { data, failed } = useCockpitData();
  const [projects, setProjects] = useState<Projects | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/dashboard", { cache: "no-store", signal: controller.signal })
      .then(async (r) => {
        const json = await r.json();
        if (r.ok && Array.isArray(json.projects)) setProjects(json.projects);
        else setProjects([]);
      })
      .catch(() => {
        if (!controller.signal.aborted) setProjects([]);
      });
    return () => controller.abort();
  }, []);
  const now = new Date();
  const hour = Number(
    new Intl.DateTimeFormat("de-CH", {
      timeZone: "Europe/Zurich",
      hour: "2-digit",
      hourCycle: "h23",
    }).format(now),
  );
  const greeting =
    hour < 11 ? "Guten Morgen" : hour < 18 ? "Guten Tag" : "Guten Abend";
  const firstName = name.split(" ")[0] || name;
  const today = todayItems(counts, data, onOpen, onContacts);
  const studios = v1Groups.filter((g) => g.studio);
  const contentProjects =
    projects?.filter((p) => p.section === "Content-Studio").length ?? 0;
  const status: Record<string, string> = {
    marketing: data
      ? data.figures.runningCampaigns === 1
        ? "1 laufende Kampagne"
        : `${data.figures.runningCampaigns} laufende Kampagnen`
      : "Kampagnen und Konzepte",
    content: projects
      ? contentProjects
        ? contentProjects === 1
          ? "1 Content-Projekt zuletzt bearbeitet"
          : `${contentProjects} Content-Projekte zuletzt bearbeitet`
        : "Noch keine Content-Projekte"
      : "Texte, Bilder und Grafiken",
    publishing: data
      ? data.scheduled.length
        ? data.scheduled.length === 1
          ? "1 Veröffentlichung in den nächsten 7 Tagen"
          : `${data.scheduled.length} Veröffentlichungen in den nächsten 7 Tagen`
        : "Keine Veröffentlichung in den nächsten 7 Tagen geplant"
      : "Newsletter und Social Media",
    sales:
      `${counts.contacts.toLocaleString("de-CH")} Kontakte` +
      (counts.followUps
        ? counts.followUps === 1
          ? " · 1 Wiedervorlage fällig"
          : ` · ${counts.followUps} Wiedervorlagen fällig`
        : ""),
    business: "In Vorbereitung · noch nicht in V1",
    analytics: "Akquise-Auswertung verfügbar",
  };
  const actions: Record<string, { label: string; target: DashboardTarget }> = {
    marketing: { label: "Kampagne starten", target: { section: "Kampagnen" } },
    content: {
      label: "Inhalt erstellen",
      target: { section: "Content-Studio" },
    },
    publishing: {
      label: "Newsletter erstellen",
      target: { section: "Newsletter" },
    },
    sales: { label: "Akquise starten", target: { section: "Mail-Studio" } },
    business: { label: "Stand ansehen", target: { section: "Business" } },
    analytics: {
      label: "Auswertung ansehen",
      target: { section: "Analytics" },
    },
  };
  const figure = (value: number | undefined) =>
    value === undefined ? "–" : value.toLocaleString("de-CH");
  return (
    <div className="v1-cockpit">
      <section className="v1-hello">
        <div>
          <p className="v1-date">
            {now.toLocaleDateString("de-CH", {
              timeZone: "Europe/Zurich",
              weekday: "long",
              day: "numeric",
              month: "long",
              year: "numeric",
            })}
          </p>
          <h1>
            {greeting}, {firstName}
          </h1>
        </div>
        <div className="v1-who">
          <span className="v1-chip-static">
            <Icon name="home" size={18} /> Studiojeker GmbH
          </span>
          <span className="v1-chip-static">
            <Icon name="person" size={18} /> {name}
          </span>
        </div>
      </section>

      <section className="v1-card v1-ask" aria-labelledby="v1-ask-title">
        <h2 id="v1-ask-title">Was möchtest du heute erledigen?</h2>
        <AiComposer
          large
          historyKey="studioone-v1:cockpit"
          placeholder="Zum Beispiel: Erstelle einen Newsletter für bestehende Kunden"
          describeTarget={targetLabel}
          onSubmit={onTask}
          examples={[
            "Erstelle einen Newsletter",
            "Plane eine Marketingkampagne",
            "Produziere drei Social-Media-Beiträge",
            "Suche neue Kunden",
            "Erstelle eine Offerte",
            "Zeige meine offenen Aufgaben",
          ]}
        />
        <p className="v1-small">
          StudioONE AI öffnet das passende Studio und übergibt deinen Auftrag.
          Versand und Veröffentlichung erfolgen nur nach deiner Freigabe.
        </p>
      </section>

      <div className="v1-two">
        <section className="v1-card" aria-labelledby="v1-today-title">
          <div className="v1-card-head">
            <h2 id="v1-today-title">Heute zu erledigen</h2>
            <button
              type="button"
              className="v1-link"
              onClick={() => onOpen({ section: "Aufgaben" })}
            >
              Alle Aufgaben
            </button>
          </div>
          {!data && !failed ? (
            <p role="status" className="v1-small">
              Wird geladen …
            </p>
          ) : (
            <TodayList items={today.slice(0, 6)} />
          )}
          {failed && (
            <p className="v1-small">
              Freigaben und geplante Veröffentlichungen konnten gerade nicht
              geladen werden. Akquise-Aufgaben sind aktuell.
            </p>
          )}
          <p className="v1-small">
            Termine und eigene Aufgaben sind noch nicht angebunden.
          </p>
        </section>

        <section className="v1-card" aria-labelledby="v1-recent-title">
          <div className="v1-card-head">
            <h2 id="v1-recent-title">Zuletzt bearbeitet</h2>
          </div>
          {!projects ? (
            <p role="status" className="v1-small">
              Wird geladen …
            </p>
          ) : projects.length === 0 ? (
            <p className="v1-empty">Noch keine Arbeiten gespeichert.</p>
          ) : (
            <ul className="v1-recent">
              {projects.slice(0, 5).map((p) => (
                <li key={`${p.section}-${p.id}`}>
                  <span className="v1-recent-icon">
                    <Icon name={kindIcons[p.section] || "file"} size={20} />
                  </span>
                  <span className="v1-recent-text">
                    <strong>{p.title}</strong>
                    <small>
                      {p.kind}
                      {p.customer ? ` · ${p.customer}` : ""} ·{" "}
                      {new Date(p.date).toLocaleDateString("de-CH", {
                        timeZone: "Europe/Zurich",
                      })}
                    </small>
                  </span>
                  <button
                    type="button"
                    className="v1-secondary"
                    onClick={() =>
                      onOpen({ section: p.section, projectId: p.id })
                    }
                  >
                    Weiterarbeiten
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      <section aria-labelledby="v1-studios-title">
        <h2 id="v1-studios-title" className="v1-section-title">
          Deine Studios
        </h2>
        <div className="v1-tiles">
          {studios.map((g) => {
            const id = g.studio!.id;
            return (
              <article
                key={id}
                className="v1-tile"
                style={{ "--accent": studioColors[id] } as React.CSSProperties}
              >
                <span className="v1-tile-nr">{g.studio!.nr}</span>
                <span className="v1-tile-icon">
                  <Icon name={studioIcons[id]} size={28} />
                </span>
                <h3>{g.label}</h3>
                <p>{g.studio!.description}</p>
                <p className="v1-tile-status">{status[id]}</p>
                <div className="v1-tile-actions">
                  <button
                    type="button"
                    className="v1-primary"
                    onClick={() => onOpen(actions[id].target)}
                  >
                    {actions[id].label}
                  </button>
                  <button
                    type="button"
                    className="v1-secondary"
                    onClick={() => onOpen({ section: g.sections[0].section })}
                    aria-label={`${g.label} öffnen`}
                  >
                    Öffnen
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      </section>

      <section className="v1-card" aria-labelledby="v1-figures-title">
        <h2 id="v1-figures-title">Kennzahlen</h2>
        <dl className="v1-figures">
          <div>
            <dt>Neue Kontakte (30 Tage)</dt>
            <dd>{figure(data?.figures.newLeads30)}</dd>
          </div>
          <div>
            <dt>Laufende Kampagnen</dt>
            <dd>{figure(data?.figures.runningCampaigns)}</dd>
          </div>
          <div>
            <dt>Publizierte Beiträge (30 Tage)</dt>
            <dd>{figure(data?.figures.published30)}</dd>
          </div>
          {["Offene Offerten", "Offene Rechnungen", "Umsatz"].map((label) => (
            <div key={label} className="v1-unavailable">
              <dt>{label}</dt>
              <dd>Nicht verfügbar</dd>
            </div>
          ))}
        </dl>
        <p className="v1-small">
          Offerten, Rechnungen und Umsatz erscheinen, sobald das Business Studio
          angebunden ist. Publizierte Beiträge zählen die als veröffentlicht
          markierten Social-Media-Beiträge.
        </p>
      </section>
    </div>
  );
}
