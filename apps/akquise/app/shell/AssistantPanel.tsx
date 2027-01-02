"use client";
import { useEffect, useRef, useState } from "react";
import Icon from "../Icon";
import AiComposer from "./AiComposer";
import { routeV1Task, sectionLabel, targetLabel } from "./routing";
import { workspaceGroup } from "@/lib/workspace-navigation";

const suggestions: Record<string, string[]> = {
  "Marketing Studio": [
    "Plane eine Kampagne für unser neues Angebot",
    "Erstelle ein Marketingkonzept",
  ],
  "Content Studio": [
    "Produziere drei Social-Media-Beiträge",
    "Erstelle ein Bild für unseren nächsten Beitrag",
  ],
  "Publishing Studio": [
    "Erstelle einen Newsletter für bestehende Kunden",
    "Bereite einen LinkedIn-Beitrag vor",
  ],
  "Sales Studio": [
    "Suche neue Kunden in der Region Solothurn",
    "Bereite personalisierte Akquise-Mails vor",
  ],
};
/** Arbeitsbereiche, die einen Auftrag übernehmen können (Kontextwechsel). */
const targets: [string, string][] = [
  ["auto", "Passend zum Auftrag"],
  ["Kampagnen", "Marketing · Kampagnen"],
  ["Content-Studio", "Content Studio"],
  ["Newsletter", "Publikation · Newsletter"],
  ["Social Media", "Publikation · Social Media"],
  ["Website", "Publikation · Websites"],
  ["Kontakte/Akquise", "Kunden & Verkauf · Akquise"],
];
type Project = {
  id: string;
  title: string;
  section: string;
  kind: string;
  customer?: string;
};

export default function AssistantPanel({
  open,
  onClose,
  section,
  projectId,
  onClearProject,
  onTask,
}: {
  open: boolean;
  onClose: () => void;
  /** Aktueller Arbeitsbereich. */
  section: string;
  projectId?: string;
  onClearProject: () => void;
  /** Übergibt den Auftrag; `keepProject` hält den Projektkontext bei gleichem Bereich. */
  onTask: (prompt: string, target: string, keepProject: boolean) => void;
}) {
  const [full, setFull] = useState(false);
  const [project, setProject] = useState<Project | null>(null);
  const [target, setTarget] = useState("auto");
  const box = useRef<HTMLDivElement>(null);
  const studio = workspaceGroup(section)?.label || section;
  const area =
    section === "Content-Studio" ? "Content Studio" : sectionLabel(section);
  useEffect(() => {
    if (!open) return;
    box.current?.focus();
    // Standard: der aktuelle Bereich, sofern er Aufträge übernehmen kann.
    const here = section === "Mail-Studio" ? "Kontakte/Akquise" : section;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- beim Öffnen setzen
    setTarget(targets.some(([id]) => id === here) ? here : "auto");
  }, [open, section]);
  useEffect(() => {
    if (!open || !projectId) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- kein Projekt
      setProject(null);
      return;
    }
    const controller = new AbortController();
    fetch("/api/dashboard", { cache: "no-store", signal: controller.signal })
      .then(async (r) => {
        const json = await r.json();
        const found = Array.isArray(json.projects)
          ? (json.projects as Project[]).find((p) => p.id === projectId)
          : undefined;
        setProject(found ?? null);
      })
      .catch(() => {});
    return () => controller.abort();
  }, [open, projectId]);
  if (!open) return null;
  const describe = (prompt: string) =>
    target === "auto"
      ? targetLabel(prompt)
      : targets.find(([id]) => id === target)?.[1] || target;
  return (
    <div className="v1-assistant" data-full={full || undefined}>
      <div
        className="v1-assistant-shade"
        onClick={onClose}
        aria-hidden="true"
      />
      <div
        ref={box}
        className="v1-assistant-box"
        role="dialog"
        aria-modal="true"
        aria-labelledby="v1-assistant-title"
        tabIndex={-1}
        onKeyDown={(e) => {
          if (e.key === "Escape") onClose();
        }}
      >
        <div className="v1-assistant-head">
          <h2 id="v1-assistant-title">
            <Icon name="spark" /> StudioONE AI
          </h2>
          <div className="v1-assistant-tools">
            <button
              type="button"
              className="v1-icon-button"
              aria-pressed={full}
              onClick={() => setFull(!full)}
              aria-label={full ? "Vollbild verlassen" : "Vollbild"}
              title={full ? "Vollbild verlassen" : "Vollbild"}
            >
              <Icon name="expand" />
            </button>
            <button
              type="button"
              className="v1-icon-button"
              onClick={onClose}
              aria-label="Assistent schliessen"
            >
              <Icon name="close" />
            </button>
          </div>
        </div>
        <dl className="v1-context" aria-label="Bezug deiner Anweisung">
          <div>
            <dt>Unternehmen</dt>
            <dd>Studiojeker GmbH</dd>
          </div>
          <div>
            <dt>Arbeitsbereich</dt>
            <dd>{area}</dd>
          </div>
          {projectId && (
            <div>
              <dt>
                {project?.section === "Kampagnen" ? "Kampagne" : "Projekt"}
              </dt>
              <dd>
                {project?.title || "Geöffnetes Projekt"}
                <button
                  type="button"
                  className="v1-context-clear"
                  aria-label="Ohne dieses Projekt fortfahren"
                  title="Ohne dieses Projekt fortfahren"
                  onClick={onClearProject}
                >
                  <Icon name="close" size={14} />
                </button>
              </dd>
            </div>
          )}
          {project?.customer && (
            <div>
              <dt>Kunde</dt>
              <dd>{project.customer}</dd>
            </div>
          )}
        </dl>
        <label className="v1-target">
          Auftrag ausführen in
          <select value={target} onChange={(e) => setTarget(e.target.value)}>
            {targets.map(([id, label]) => (
              <option key={id} value={id}>
                {label}
              </option>
            ))}
          </select>
        </label>
        <AiComposer
          allowFullscreen={false}
          historyKey={`studioone-v1:ai:${studio}:${projectId || "ohne"}`}
          placeholder="Beschreibe deine Idee, deine Aufgabe oder dein Ziel …"
          describeTarget={describe}
          examples={suggestions[studio] || []}
          onSubmit={(prompt) => {
            const resolved = target === "auto" ? routeV1Task(prompt) : target;
            const same =
              resolved === section ||
              (resolved === "Kontakte/Akquise" && section === "Mail-Studio");
            onTask(prompt, target, same);
            onClose();
          }}
        />
        <p className="v1-small">
          StudioONE AI übergibt deinen Auftrag an den gewählten Arbeitsbereich.
          Dort wird er ausgeführt. Versand und Veröffentlichung erfolgen nur mit
          deiner Freigabe. Die KI (Claude oder GPT) wird in den Einstellungen
          gewählt.
        </p>
      </div>
    </div>
  );
}
