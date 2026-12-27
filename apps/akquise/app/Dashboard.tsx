"use client";
import { useEffect, useState } from "react";
import "./studioone-dashboard.css";
import Icon, { type IconName } from "./Icon";
import type { dashboardState } from "@/lib/dashboard";

type Snapshot = Awaited<ReturnType<typeof dashboardState>>;
export type DashboardTarget = { section: string; projectId?: string };
export default function Dashboard({
  name,
  drafts,
  approvals,
  onOpen,
  onStartTask,
}: {
  name: string;
  contacts: number;
  drafts: number;
  approvals: number;
  sent: number;
  onOpen: (target: DashboardTarget) => void;
  onStartTask: (task: string, section: string) => void;
}) {
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  const [error, setError] = useState("");
  // Real state only: shown when Google Drive is set up but not connected yet.
  const [driveOpen, setDriveOpen] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [filter, setFilter] = useState("");
  const [search, setSearch] = useState("");
  const [task, setTask] = useState("");
  const entries = [
    {
      label: "Kunden gewinnen",
      icon: "people" as IconName,
      open: () => onStartTask("Ich möchte neue Kunden gewinnen.", "auto"),
    },
    {
      label: "Newsletter erstellen",
      icon: "mail" as IconName,
      open: () => onOpen({ section: "Newsletter" }),
    },
    {
      label: "Inhalt erstellen",
      icon: "pen" as IconName,
      open: () => onOpen({ section: "Content-Studio" }),
    },
    {
      label: "Social Media",
      icon: "megaphone" as IconName,
      open: () => onOpen({ section: "Social Media" }),
    },
  ];
  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/drive/status", { cache: "no-store", signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) return;
        const status = await response.json();
        if (!controller.signal.aborted)
          setDriveOpen(status.configured === true && !status.connection);
      })
      .catch(() => {});
    return () => controller.abort();
  }, []);
  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/dashboard", { cache: "no-store", signal: controller.signal })
      .then(async (response) => {
        if (!response.ok)
          throw new Error("Projekte konnten nicht geladen werden.");
        const result: Snapshot = await response.json();
        if (!Array.isArray(result.projects))
          throw new Error(
            "Projektübersicht ist vorübergehend nicht verfügbar.",
          );
        if (!controller.signal.aborted) setSnapshot(result);
      })
      .catch((failure) => {
        if (!controller.signal.aborted) setError(failure.message);
      });
    return () => controller.abort();
  }, [attempt]);
  const projects = snapshot?.projects.filter(
    (project) =>
      (!filter || project.section === filter) &&
      `${project.title} ${project.customer || ""}`
        .toLocaleLowerCase("de-CH")
        .includes(search.toLocaleLowerCase("de-CH")),
  );
  const last = snapshot?.projects[0];
  const hour = Number(
    new Intl.DateTimeFormat("de-CH", {
      timeZone: "Europe/Zurich",
      hour: "2-digit",
      hourCycle: "h23",
    })
      .formatToParts(new Date())
      .find((part) => part.type === "hour")?.value,
  );
  const greeting =
    hour < 11 ? "Guten Morgen" : hour < 18 ? "Guten Tag" : "Guten Abend";
  const open: { icon: IconName; label: string; action: string; run: () => void }[] = [
    ...(approvals > 0
      ? [
          {
            icon: "mail" as const,
            label: approvals === 1 ? "1 Mail prüfen" : `${approvals} Mails prüfen`,
            action: "Öffnen",
            run: () => onOpen({ section: "Freigaben" }),
          },
        ]
      : []),
    ...(drafts > 0
      ? [
          {
            icon: "pen" as const,
            label:
              drafts === 1
                ? "1 Mail-Entwurf fertigstellen"
                : `${drafts} Mail-Entwürfe fertigstellen`,
            action: "Öffnen",
            run: () => onOpen({ section: "E-Mail-Entwürfe" }),
          },
        ]
      : []),
    ...(driveOpen
      ? [
          {
            icon: "drive" as const,
            label: "Google Drive verbinden",
            action: "Verbinden",
            run: () => onOpen({ section: "Bibliothek" }),
          },
        ]
      : []),
  ];
  return (
    <div className="dashboard-home">
      <div className="simple-welcome">
        <h1>
          {greeting}
          {name ? `, ${name.split(" ")[0]}` : ""}
        </h1>
        <p>Was möchtest du heute erledigen?</p>
      </div>
      {last && (
        <section className="simple-resume" aria-labelledby="resume-title">
          <p className="resume-kicker">Zuletzt bearbeitet</p>
          <span className="resume-icon">
            <Icon name="file" size={36} />
          </span>
          <div className="resume-text">
            <h2 id="resume-title">
              {last.title.startsWith(last.kind)
                ? last.title
                : `${last.kind}: ${last.title}`}
            </h2>
            <p className="resume-state">
              Gespeichert am{" "}
              <time dateTime={last.date}>
                {new Date(last.date).toLocaleString("de-CH", {
                  timeZone: "Europe/Zurich",
                  day: "numeric",
                  month: "long",
                  hour: "2-digit",
                  minute: "2-digit",
                })}
              </time>
              {last.customer ? ` · ${last.customer}` : ""}
            </p>
          </div>
          <button
            onClick={() => onOpen({ section: last.section, projectId: last.id })}
          >
            Weiterarbeiten
          </button>
        </section>
      )}
      <section aria-labelledby="dashboard-entries-title">
        <h2 id="dashboard-entries-title">Neue Aufgabe</h2>
        <div className="dashboard-entries">
          {entries.map((item) => (
            <button
              type="button"
              className="secondary dashboard-entry"
              key={item.label}
              onClick={item.open}
            >
              <Icon name={item.icon} size={34} />
              {item.label}
            </button>
          ))}
        </div>
      </section>
      <section aria-labelledby="dashboard-today-title">
        <h2 id="dashboard-today-title">Offene Punkte</h2>
        <ul className="open-points">
          {open.map((item) => (
            <li key={item.label}>
              <button type="button" className="secondary" onClick={item.run}>
                <Icon name={item.icon} size={28} />
                <span>{item.label}</span>
                <span className="open-action">{item.action}</span>
                <Icon name="chevron" size={18} />
              </button>
            </li>
          ))}
          {!open.length && (
            <li className="open-none">
              <Icon name="check" size={24} /> Zurzeit nichts offen.
            </li>
          )}
        </ul>
      </section>
      <details
        className="dashboard-other"
        open={snapshot && !snapshot.projects.length ? true : undefined}
      >
        <summary>Andere Aufgabe beschreiben</summary>
        <form
          onSubmit={(event) => {
            event.preventDefault();
            if (task.trim()) onStartTask(task.trim(), "auto");
          }}
        >
          <label htmlFor="studio-task-input">Deine Aufgabe</label>
          <textarea
            id="studio-task-input"
            rows={2}
            maxLength={2000}
            placeholder="Zum Beispiel: Ich möchte unser neues Angebot bekannt machen."
            value={task}
            onChange={(event) => setTask(event.target.value)}
          />
          <button
            type="submit"
            className={snapshot && !snapshot.projects.length ? undefined : "secondary"}
            disabled={!task.trim()}
          >
            Aufgabe beginnen
          </button>
        </form>
      </details>
      {error && (
        <div role="alert">
          <p>{error} Die Arbeitsbereiche kannst du weiterhin öffnen.</p>
          <button
            type="button"
            className="secondary"
            onClick={() => {
              setError("");
              setAttempt((value) => value + 1);
            }}
          >
            Projekte erneut laden
          </button>
        </div>
      )}
      <details
        className="panel dashboard-projects"
        aria-labelledby="dashboard-projects-title"
      >
        <summary id="dashboard-projects-title">Weitere Projekte finden</summary>
        <div className="dashboard-section-heading">
          <div>
            <p className="muted">
              Deine jüngsten Projekte direkt weiterbearbeiten.
            </p>
          </div>
          <button
            type="button"
            className="secondary"
            onClick={() => onOpen({ section: "Content-Studio" })}
          >
            Neues Content-Projekt
          </button>
        </div>
        <div className="dashboard-project-filters">
          <label>
            Projekt suchen
            <input
              type="search"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Projektname oder Kunde"
            />
          </label>
          <label>
            Bereich
            <select
              value={filter}
              onChange={(event) => setFilter(event.target.value)}
            >
              <option value="">Alle Bereiche</option>
              <option value="Content-Studio">Content-Projekte</option>
              <option value="Newsletter">Newsletter</option>
              <option value="Social Media">Social Media</option>
              <option value="Kampagnen">Kampagnen</option>
              <option value="Website">Websites</option>
            </select>
          </label>
        </div>
        {!projects ? (
          <p role="status">Projekte werden geladen …</p>
        ) : !projects.length ? (
          <p className="empty">
            {snapshot?.projects.length
              ? "Keine Projekte für diese Auswahl gefunden."
              : "Noch keine Projekte vorhanden. Starte im Content-Studio, unter Kampagnen oder Websites."}
          </p>
        ) : (
          <ul className="dashboard-project-list">
            {projects.map((project) => (
              <li key={`${project.section}-${project.id}`}>
                <div>
                  <span className="dashboard-project-kind">
                    {project.kind}
                    {project.customer ? ` · ${project.customer}` : ""}
                  </span>
                  <h3>{project.title}</h3>
                  <span className="muted">
                    {project.dateLabel}{" "}
                    <time dateTime={project.date}>
                      {new Date(project.date).toLocaleDateString("de-CH", {
                        timeZone: "Europe/Zurich",
                      })}
                    </time>
                  </span>
                </div>
                <button
                  type="button"
                  className="secondary"
                  onClick={() =>
                    onOpen({ section: project.section, projectId: project.id })
                  }
                  aria-label={`${project.kind} ${project.title} öffnen`}
                >
                  Öffnen <span aria-hidden="true">→</span>
                </button>
              </li>
            ))}
          </ul>
        )}
        <p className="dashboard-project-note muted">
          Je Bereich bis zu 12 Projekte. Weitere findest du im jeweiligen
          Arbeitsbereich.
        </p>
      </details>
    </div>
  );
}
