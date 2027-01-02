"use client";
import Icon from "../Icon";
import { TodayList, todayItems, useCockpitData, studioIcons } from "./Cockpit";
import type { CockpitCounts } from "./Cockpit";
import type { DashboardTarget } from "../Dashboard";
import type { WorkspaceGroup } from "@/lib/workspace-navigation";

/** Header of every V1 studio: icon, number, guiding question and contextual tabs. */
export function StudioHeader({
  group,
  section,
  busy,
  onOpen,
}: {
  group: WorkspaceGroup;
  section: string;
  busy: boolean;
  onOpen: (target: DashboardTarget) => void;
}) {
  const studio = group.studio;
  return (
    <header className="v1-studio-head">
      {studio ? (
        <div className="v1-studio-title">
          <span className="v1-tile-icon">
            <Icon name={studioIcons[studio.id]} size={30} />
          </span>
          <div>
            <p className="v1-kicker">
              {studio.nr} · {group.label}
            </p>
            <h1>{studio.question}</h1>
          </div>
        </div>
      ) : (
        <h1 className="v1-plain-title">
          {group.sections.find((s) => s.section === section)?.label || section}
        </h1>
      )}
      {studio && group.sections.length > 1 && (
        <nav className="v1-tabs" aria-label={`${group.label}-Navigation`}>
          {group.sections.map((item) => (
            <button
              key={item.section}
              type="button"
              disabled={busy}
              aria-current={
                section === item.section ||
                (item.section === "Mail-Studio" &&
                  ["Freigaben", "E-Mail-Entwürfe"].includes(section))
                  ? "page"
                  : undefined
              }
              onClick={() => onOpen({ section: item.section })}
            >
              {item.label}
            </button>
          ))}
        </nav>
      )}
    </header>
  );
}

type Status = "ok" | "draft" | "plan";
const statusLabel: Record<Status, string> = {
  ok: "Vorhanden",
  draft: "Entwurf, nicht in V1",
  plan: "Noch zu entwickeln",
};
function Features({ items }: { items: [string, Status][] }) {
  return (
    <ul className="v1-features">
      {items.map(([label, status]) => (
        <li key={label}>
          <span>{label}</span>
          <span className={`v1-status v1-status-${status}`}>
            {statusLabel[status]}
          </span>
        </li>
      ))}
    </ul>
  );
}

export function BusinessStudio() {
  return (
    <div className="v1-page">
      <section className="v1-card">
        <h2>Stand des Business Studios</h2>
        <p>
          Offerten, Aufträge und Rechnungen sind als Entwurf in einer
          getrennten Testversion vorhanden. Sie werden geprüft, bevor sie hier
          eingebaut werden. Bexio bleibt vorerst das führende
          Buchhaltungssystem.
        </p>
        <p className="v1-small">
          In StudioONE V1 werden keine Rechnungen erstellt und keine Buchungen
          vorgenommen.
        </p>
      </section>
      <section className="v1-card">
        <h2>Bereiche</h2>
        <Features
          items={[
            ["Kundenstamm", "ok"],
            ["Produkte und Dienstleistungen", "draft"],
            ["Offerten", "draft"],
            ["Aufträge", "draft"],
            ["Rechnungen und offene Posten", "draft"],
            ["Schweizer QR-Rechnung", "draft"],
            ["Leistungserfassung", "plan"],
            ["Wiederkehrende Rechnungen", "plan"],
            ["Mahnwesen", "plan"],
            ["Auswertungen", "plan"],
          ]}
        />
      </section>
    </div>
  );
}

export function AnalyticsStudio({
  contacts,
  sent,
  replies,
  interested,
}: {
  contacts: number;
  sent: number;
  replies: number;
  interested: number;
}) {
  const { data } = useCockpitData();
  const rate = sent ? Math.round((replies / sent) * 1000) / 10 : null;
  const f = (v: number | undefined) =>
    v === undefined ? "–" : v.toLocaleString("de-CH");
  return (
    <div className="v1-page">
      <section className="v1-card">
        <h2>Akquise-Ergebnisse</h2>
        <dl className="v1-figures">
          <div>
            <dt>Kontakte</dt>
            <dd>{f(contacts)}</dd>
          </div>
          <div>
            <dt>Versandte Akquise-Mails</dt>
            <dd>{f(sent)}</dd>
          </div>
          <div>
            <dt>Antworten</dt>
            <dd>{f(replies)}</dd>
          </div>
          <div>
            <dt>Antwortquote</dt>
            <dd>{rate === null ? "–" : `${rate.toLocaleString("de-CH")} %`}</dd>
          </div>
          <div>
            <dt>Interesse gemeldet</dt>
            <dd>{f(interested)}</dd>
          </div>
        </dl>
        <div className="v1-bars" aria-label="Akquise-Trichter">
          {[
            ["Versandt", sent],
            ["Antworten", replies],
            ["Interesse", interested],
          ].map(([label, value]) => (
            <div key={label as string} className="v1-bar">
              <span>{label}</span>
              <span className="v1-bar-track">
                <span
                  className="v1-bar-fill"
                  style={{
                    width: `${sent ? Math.max(2, ((value as number) / sent) * 100) : 0}%`,
                  }}
                />
              </span>
              <b>{f(value as number)}</b>
            </div>
          ))}
        </div>
        <p className="v1-small">
          Quelle: Versandverlauf und erfasste Antworten in StudioONE. Stand:
          beim Öffnen dieser Seite.
        </p>
      </section>
      <section className="v1-card">
        <h2>Marketing</h2>
        <dl className="v1-figures">
          <div>
            <dt>Laufende Kampagnen</dt>
            <dd>{f(data?.figures.runningCampaigns)}</dd>
          </div>
          <div>
            <dt>Publizierte Beiträge (30 Tage)</dt>
            <dd>{f(data?.figures.published30)}</dd>
          </div>
          <div>
            <dt>Neue Kontakte (30 Tage)</dt>
            <dd>{f(data?.figures.newLeads30)}</dd>
          </div>
        </dl>
      </section>
      <section className="v1-card">
        <h2>Noch nicht angebunden</h2>
        <Features
          items={[
            ["Newsletter-Statistiken (Mailchimp)", "plan"],
            ["Social-Media-Performance", "plan"],
            ["Website-Statistiken", "plan"],
            ["Offerten, Aufträge und Umsatz", "plan"],
            ["Projektrentabilität", "plan"],
          ]}
        />
        <p className="v1-small">
          Hier erscheinen nur Zahlen aus angebundenen Quellen. Fehlende
          Quellen werden nicht geschätzt.
        </p>
      </section>
    </div>
  );
}

export function TasksPage({
  counts,
  onOpen,
  onContacts,
}: {
  counts: CockpitCounts;
  onOpen: (target: DashboardTarget) => void;
  onContacts: (filter: string) => void;
}) {
  const { data, failed } = useCockpitData();
  return (
    <div className="v1-page">
      <section className="v1-card">
        <h2>Offen</h2>
        {!data && !failed ? (
          <p role="status">Wird geladen …</p>
        ) : (
          <TodayList items={todayItems(counts, data, onOpen, onContacts)} />
        )}
        <p className="v1-small">
          Die Liste sammelt Freigaben, geplante Veröffentlichungen, Antworten
          und Wiedervorlagen aus allen Studios. Eigene Aufgaben zu erfassen ist
          noch nicht möglich.
        </p>
      </section>
    </div>
  );
}

export function HelpPage({ onOpen }: { onOpen: (t: DashboardTarget) => void }) {
  const rows: [string, string, string][] = [
    ["Neue Kunden gewinnen", "Sales Studio · Akquise", "Mail-Studio"],
    ["Newsletter schreiben und senden", "Publishing Studio · Newsletter", "Newsletter"],
    ["Bilder und Texte mit KI erstellen", "Content Studio · Erstellen", "Content-Studio"],
    ["Kampagne planen", "Marketing Studio · Kampagnen", "Kampagnen"],
    ["Social-Media-Beitrag vorbereiten", "Publishing Studio · Social Media", "Social Media"],
    ["KI wählen (Claude oder GPT)", "Einstellungen", "Einstellungen"],
  ];
  return (
    <div className="v1-page">
      <section className="v1-card">
        <h2>Wo finde ich was?</h2>
        <ul className="v1-today">
          {rows.map(([task, where, section]) => (
            <li key={task}>
              <button type="button" onClick={() => onOpen({ section })}>
                <Icon name="help" size={20} />
                <span>
                  {task}
                  <small>{where}</small>
                </span>
                <Icon name="chevron" size={18} />
              </button>
            </li>
          ))}
        </ul>
      </section>
      <section className="v1-card">
        <h2>Gut zu wissen</h2>
        <ul className="v1-plain-list">
          <li>Entwürfe werden automatisch gespeichert.</li>
          <li>
            Nichts wird versendet oder veröffentlicht, bevor du es freigibst.
          </li>
          <li>
            Über «StudioONE AI» oben rechts beschreibst du eine Aufgabe in
            eigenen Worten. Der Assistent öffnet das passende Studio.
          </li>
        </ul>
      </section>
    </div>
  );
}
