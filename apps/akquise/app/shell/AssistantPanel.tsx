"use client";
import { useEffect, useRef, useState } from "react";
import Icon from "../Icon";
import AiComposer from "./AiComposer";
import { targetLabel } from "./routing";

const suggestions: Record<string, string[]> = {
  Cockpit: [
    "Erstelle einen Newsletter",
    "Plane eine Marketingkampagne",
    "Suche neue Kunden",
  ],
  "Marketing Studio": [
    "Plane eine Kampagne für unser neues Angebot",
    "Erstelle ein Marketingkonzept",
    "Definiere Zielgruppen für unsere Kampagne",
  ],
  "Content Studio": [
    "Produziere drei Social-Media-Beiträge",
    "Erstelle ein Bild für unseren nächsten Beitrag",
    "Schreibe einen kurzen Text über unser Angebot",
  ],
  "Publishing Studio": [
    "Erstelle einen Newsletter für bestehende Kunden",
    "Bereite einen LinkedIn-Beitrag vor",
    "Aktualisiere den Text auf unserer Website",
  ],
  "Sales Studio": [
    "Suche neue Kunden in der Region Solothurn",
    "Bereite personalisierte Akquise-Mails vor",
    "Zeige fällige Wiedervorlagen",
  ],
};

export default function AssistantPanel({
  open,
  onClose,
  studio,
  projectId,
  onTask,
}: {
  open: boolean;
  onClose: () => void;
  studio: string;
  projectId?: string;
  onTask: (prompt: string) => void;
}) {
  const [full, setFull] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (open) box.current?.focus();
  }, [open]);
  if (!open) return null;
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
        <p className="v1-context" aria-label="Bezug deiner Anweisung">
          <span>Studiojeker GmbH</span>
          <span>{studio}</span>
          <span>
            {projectId ? "Geöffnetes Projekt" : "Kein Projekt gewählt"}
          </span>
        </p>
        <AiComposer
          historyKey={`studioone-v1:ai:${studio}:${projectId || "ohne"}`}
          placeholder="Was soll ich für dich tun?"
          describeTarget={targetLabel}
          examples={suggestions[studio] || suggestions.Cockpit}
          onSubmit={(prompt) => {
            onTask(prompt);
            onClose();
          }}
        />
        <p className="v1-small">
          Der Auftrag wird im passenden Studio ausgeführt. StudioONE AI meldet
          nur gespeicherte Ergebnisse und veröffentlicht oder versendet nichts
          ohne deine Freigabe. Die KI wird einmal in den Einstellungen gewählt.
        </p>
      </div>
    </div>
  );
}
