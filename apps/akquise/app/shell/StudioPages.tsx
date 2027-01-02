"use client";
import Icon from "../Icon";
import { TodayList, todayItems, useCockpitData, studioIcons } from "./Cockpit";
import type { CockpitCounts } from "./Cockpit";
import type { DashboardTarget } from "../Dashboard";
import type { WorkspaceGroup } from "@/lib/workspace-navigation";
import { useEffect, useState } from "react";
import { navGroupOf, navItem } from "@/lib/v1-navigation";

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
          Offerten, Aufträge und Rechnungen sind als Entwurf in einer getrennten
          Testversion vorhanden. Sie werden geprüft, bevor sie hier eingebaut
          werden. Bexio bleibt vorerst das führende Buchhaltungssystem.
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
  focus,
  contacts,
  sent,
  replies,
  interested,
}: {
  focus?: "marketing" | "akquise";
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
      {focus !== "marketing" && (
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
              <dd>
                {rate === null ? "–" : `${rate.toLocaleString("de-CH")} %`}
              </dd>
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
      )}
      {focus !== "akquise" && (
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
      )}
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
          Hier erscheinen nur Zahlen aus angebundenen Quellen. Fehlende Quellen
          werden nicht geschätzt.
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
    [
      "Newsletter schreiben und senden",
      "Publishing Studio · Newsletter",
      "Newsletter",
    ],
    [
      "Bilder und Texte mit KI erstellen",
      "Content Studio · Erstellen",
      "Content-Studio",
    ],
    ["Kampagne planen", "Marketing Studio · Kampagnen", "Kampagnen"],
    [
      "Social-Media-Beitrag vorbereiten",
      "Publishing Studio · Social Media",
      "Social Media",
    ],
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

const prepLinks: Record<string, [string, string]> = {
  "marketing.planung": ["Kalender öffnen", "Kalender"],
  "akquise.pipeline": ["Kontakte mit Wiedervorlagen", "Kontakte"],
  "business.offerten": ["Stand des Business Studios", "Business"],
  "business.auftraege": ["Stand des Business Studios", "Business"],
  "business.rechnungen": ["Stand des Business Studios", "Business"],
  "business.finanzen": ["Stand des Business Studios", "Business"],
  "auswertung.finanzen": ["Vorhandene Auswertungen", "Analytics"],
  "content.animation": ["Content Studio öffnen", "Content-Studio"],
  "content.audio": ["Content Studio öffnen", "Content-Studio"],
  "medien.audio": ["Medienbibliothek öffnen", "Bibliothek"],
};

/** Ehrliche Statusseite für Navigationspunkte, die noch nicht verfügbar sind. */
export function PrepPage({
  id,
  onOpen,
}: {
  id: string;
  onOpen: (t: DashboardTarget) => void;
}) {
  const item = navItem(id);
  const group = navGroupOf(id);
  const next = prepLinks[id];
  return (
    <div className="v1-page">
      <section className="v1-card">
        <p className="v1-kicker">{group?.label}</p>
        <h2>{item?.label} ist in Vorbereitung</h2>
        <p>{item?.prep}</p>
        <p className="v1-small">
          Diese Funktion ist in StudioONE V1 noch nicht verfügbar. Sie wird in
          einer späteren Phase entwickelt.
        </p>
        {next && (
          <button
            type="button"
            className="v1-secondary"
            onClick={() => onOpen({ section: next[1] })}
          >
            {next[0]}
          </button>
        )}
      </section>
    </div>
  );
}

type ProjectRow = {
  id: string;
  title: string;
  kind: string;
  section: string;
  customer?: string;
  date: string;
};
type ArchiveRow = {
  id: string;
  title: string;
  kind: string;
  campaign: string;
  archivedAt: string;
};

/** Aktive Projekte aus allen Bereichen und archivierte Inhalte (lesend). */
export function ProjectsPage({
  archive,
  onArchive,
  onOpen,
}: {
  archive: boolean;
  onArchive: (archive: boolean) => void;
  onOpen: (t: DashboardTarget) => void;
}) {
  const [active, setActive] = useState<ProjectRow[] | null>(null);
  const [archived, setArchived] = useState<ArchiveRow[] | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    const url = archive ? "/api/projects/archive" : "/api/dashboard";
    fetch(url, { cache: "no-store", signal: controller.signal })
      .then(async (r) => {
        const json = await r.json();
        if (!r.ok) throw new Error();
        if (archive) setArchived(Array.isArray(json.items) ? json.items : []);
        else setActive(Array.isArray(json.projects) ? json.projects : []);
      })
      .catch(() => {
        if (!controller.signal.aborted) setFailed(true);
      });
    return () => controller.abort();
  }, [archive]);
  const date = (iso: string) =>
    new Date(iso).toLocaleDateString("de-CH", { timeZone: "Europe/Zurich" });
  const rows = archive ? archived : active;
  return (
    <div className="v1-page">
      <nav className="v1-tabs" aria-label="Projekte-Ansicht">
        <button
          type="button"
          aria-current={!archive ? "page" : undefined}
          onClick={() => onArchive(false)}
        >
          Aktive Projekte
        </button>
        <button
          type="button"
          aria-current={archive ? "page" : undefined}
          onClick={() => onArchive(true)}
        >
          Archiv
        </button>
      </nav>
      <section className="v1-card">
        {failed ? (
          <p role="alert">
            Die Projekte konnten gerade nicht geladen werden. Bitte lade die
            Seite neu.
          </p>
        ) : !rows ? (
          <p role="status">Wird geladen …</p>
        ) : rows.length === 0 ? (
          <p className="v1-empty">
            {archive
              ? "Im Archiv liegen keine Inhalte."
              : "Noch keine Projekte gespeichert."}
          </p>
        ) : archive ? (
          <>
            <ul className="v1-recent">
              {(rows as ArchiveRow[]).map((p) => (
                <li key={p.id}>
                  <span className="v1-recent-icon">
                    <Icon name="history" size={20} />
                  </span>
                  <span className="v1-recent-text">
                    <strong>{p.title}</strong>
                    <small>
                      {p.kind}
                      {p.campaign ? ` · ${p.campaign}` : ""} · archiviert am{" "}
                      {date(p.archivedAt)}
                    </small>
                  </span>
                </li>
              ))}
            </ul>
            <p className="v1-small">
              Archivierte Inhalte stellst du im jeweiligen Bereich wieder her,
              zum Beispiel im Newsletter über «Papierkorb».
            </p>
          </>
        ) : (
          <ul className="v1-recent">
            {(rows as ProjectRow[]).map((p) => (
              <li key={`${p.section}-${p.id}`}>
                <span className="v1-recent-icon">
                  <Icon name="folder" size={20} />
                </span>
                <span className="v1-recent-text">
                  <strong>{p.title}</strong>
                  <small>
                    {p.kind}
                    {p.customer ? ` · ${p.customer}` : ""} · {date(p.date)}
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
  );
}

export function ProfilePage({
  name,
  favorites,
  onResetFavorites,
  onOpenSettings,
}: {
  name: string;
  favorites: string[] | null;
  onResetFavorites: () => void;
  onOpenSettings: () => void;
}) {
  return (
    <div className="v1-page">
      <section className="v1-card">
        <h2>{name}</h2>
        <p className="v1-small">Angemeldet bei Studiojeker GmbH.</p>
        <button type="button" className="v1-secondary" onClick={onOpenSettings}>
          Einstellungen öffnen
        </button>
      </section>
      <section className="v1-card">
        <h2>Meine Favoriten</h2>
        {favorites === null ? (
          <p role="status">Wird geladen …</p>
        ) : favorites.length === 0 ? (
          <p className="v1-empty">Keine Favoriten gespeichert.</p>
        ) : (
          <ol className="v1-plain-list">
            {favorites.map((id) => (
              <li key={id}>
                {navItem(id)?.favoriteLabel || navItem(id)?.label}
                <span className="v1-small"> · {navGroupOf(id)?.label}</span>
              </li>
            ))}
          </ol>
        )}
        <p className="v1-small">
          Favoriten fügst du mit dem Stern in der Navigation hinzu. Sie gelten
          nur für dein Benutzerkonto und bleiben nach dem Abmelden erhalten.
        </p>
        <button
          type="button"
          className="v1-secondary"
          onClick={onResetFavorites}
        >
          Standardfavoriten wiederherstellen
        </button>
      </section>
    </div>
  );
}
