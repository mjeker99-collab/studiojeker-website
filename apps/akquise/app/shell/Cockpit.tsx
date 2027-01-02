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
  Kunden: "people",
  Bibliothek: "picture",
};
type RecentItem = {
  id: string;
  title: string;
  kind: string;
  section: string;
  customer?: string;
  projectId?: string;
  date: string;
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
  const [recent, setRecent] = useState<RecentItem[] | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/cockpit/recent", {
      cache: "no-store",
      signal: controller.signal,
    })
      .then(async (r) => {
        const json = await r.json();
        setRecent(r.ok && Array.isArray(json.items) ? json.items : []);
      })
      .catch(() => {
        if (!controller.signal.aborted) setRecent([]);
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
  // Nur angebundene, nachvollziehbare Kennzahlen; Nullwerte ausblenden.
  const figures = data
    ? (
        [
          ["Neue Kundenkontakte (30 Tage)", data.figures.newLeads30],
          ["Laufende Kampagnen", data.figures.runningCampaigns],
          ["Veröffentlichte Beiträge (30 Tage)", data.figures.published30],
        ] as [string, number][]
      ).filter(([, value]) => value > 0)
    : [];
  return (
    <div className="v1-cockpit">
      <section className="v1-hello">
        <h1>
          {greeting}, {firstName}
        </h1>
        <p className="v1-date">
          {now.toLocaleDateString("de-CH", {
            timeZone: "Europe/Zurich",
            weekday: "long",
            day: "numeric",
            month: "long",
            year: "numeric",
          })}{" "}
          · Studiojeker GmbH
        </p>
      </section>

      <section className="v1-ask" aria-labelledby="v1-ask-title">
        <h2 id="v1-ask-title">Was möchtest du heute erreichen?</h2>
        <AiComposer
          large
          historyKey="studioone-v1:cockpit"
          placeholder="Beschreibe deine Idee, deine Aufgabe oder dein Ziel …"
          describeTarget={targetLabel}
          onSubmit={onTask}
          examples={[
            "Kampagne planen",
            "Content erstellen",
            "Kunden gewinnen",
            "Newsletter erstellen",
          ]}
        />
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
              Alle anzeigen
            </button>
          </div>
          {!data && !failed ? (
            <p role="status" className="v1-small">
              Wird geladen …
            </p>
          ) : (
            <TodayList items={today.slice(0, 5)} />
          )}
          {failed && (
            <p className="v1-small">
              Freigaben und geplante Veröffentlichungen konnten gerade nicht
              geladen werden.
            </p>
          )}
        </section>

        <section className="v1-card" aria-labelledby="v1-recent-title">
          <div className="v1-card-head">
            <h2 id="v1-recent-title">Zuletzt bearbeitet</h2>
          </div>
          {!recent ? (
            <p role="status" className="v1-small">
              Wird geladen …
            </p>
          ) : recent.length === 0 ? (
            <p className="v1-empty">
              Sobald du etwas bearbeitest, findest du es hier wieder.
            </p>
          ) : (
            <ul className="v1-recent">
              {recent.map((p) => (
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
                      onOpen(
                        p.projectId
                          ? { section: p.section, projectId: p.projectId }
                          : { section: p.section },
                      )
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
              <button
                key={id}
                type="button"
                className="v1-tile"
                style={{ "--accent": studioColors[id] } as React.CSSProperties}
                aria-label={`${g.label} öffnen`}
                onClick={() => onOpen({ section: g.sections[0].section })}
              >
                <span className="v1-tile-icon">
                  <Icon name={studioIcons[id]} size={22} />
                </span>
                <span className="v1-tile-name">{g.label}</span>
                <span className="v1-tile-desc">{g.studio!.description}</span>
              </button>
            );
          })}
        </div>
      </section>

      {figures.length > 0 && (
        <section className="v1-card" aria-labelledby="v1-figures-title">
          <h2 id="v1-figures-title">Kennzahlen</h2>
          <dl className="v1-figures">
            {figures.map(([label, value]) => (
              <div key={label}>
                <dt>{label}</dt>
                <dd>{value.toLocaleString("de-CH")}</dd>
              </div>
            ))}
          </dl>
        </section>
      )}
    </div>
  );
}
