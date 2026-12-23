"use client";
import Link from "next/link";
import { useEffect, useRef } from "react";
import { demoCompany, demoTasks } from "@/lib/product/demo";
import { useTabDraft } from "../useTabDraft";

const stages = ["Aufgabe", "Vorarbeit", "Vorschau", "Freigabe", "Ergebnis"];
type State = {
  stage: number;
  task: string;
  subject: string;
  text: string;
  /** Wortlaut, der freigegeben wurde. Jede Änderung hebt die Freigabe auf. */
  approved: string;
};
const initial: State = {
  stage: 0,
  task: demoTasks[0].id,
  subject: demoTasks[0].subject,
  text: demoTasks[0].text,
  approved: "",
};

export default function Demo() {
  const [state, update, reset] = useTabDraft<State>("studioone-demo", initial);
  const task = demoTasks.find((t) => t.id === state.task) ?? demoTasks[0];
  const current = JSON.stringify([task.id, state.subject, state.text]);
  const approved = state.approved === current;
  const stage = state.stage === 4 && !approved ? 3 : state.stage;
  const heading = useRef<HTMLHeadingElement>(null);
  const moved = useRef(false);
  useEffect(() => {
    if (moved.current) heading.current?.focus();
    moved.current = false;
  }, [stage]);
  const go = (next: number) => {
    moved.current = true;
    update({ stage: next });
  };
  const title = (text: string) => (
    <h2 ref={heading} tabIndex={-1}>
      {text}
    </h2>
  );
  const preview = (
    <article className="ps-preview">
      <small>{task.channel}</small>
      <h3>{state.subject || "Ohne Titel"}</h3>
      <p>{state.text}</p>
    </article>
  );
  const complete = !!state.subject.trim() && !!state.text.trim();

  return (
    <div className="ps-tool">
      <ol className="ps-progress" aria-label="Fortschritt">
        {stages.map((name, index) => (
          <li
            key={name}
            data-state={
              index < stage ? "done" : index === stage ? "now" : "next"
            }
            aria-current={index === stage ? "step" : undefined}
          >
            {name}
          </li>
        ))}
      </ol>
      <div className="ps-tool-body">
        {stage === 0 && (
          <>
            {title("Was möchtest du heute erledigen?")}
            <fieldset className="ps-choices">
              <legend className="ps-hidden">Aufgabe wählen</legend>
              {demoTasks.map((item) => (
                <label key={item.id}>
                  <input
                    type="radio"
                    name="aufgabe"
                    checked={task.id === item.id}
                    onChange={() =>
                      update({
                        task: item.id,
                        subject: item.subject,
                        text: item.text,
                        approved: "",
                      })
                    }
                  />
                  <span>
                    <strong>{item.title}</strong>
                    {item.request}
                  </span>
                </label>
              ))}
            </fieldset>
            <div className="ps-actions">
              <button type="button" className="ps-button" onClick={() => go(1)}>
                Vorarbeit starten
              </button>
            </div>
          </>
        )}
        {stage === 1 && (
          <>
            {title("StudioONE hat die Aufgabe vorbereitet")}
            <p>
              Für {demoCompany}: «{task.request}»
            </p>
            <ul className="ps-done">
              {task.prepared.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
            <div className="ps-actions">
              <button type="button" className="ps-button" onClick={() => go(2)}>
                Vorschau öffnen
              </button>
              <button
                type="button"
                className="ps-button ps-secondary"
                onClick={() => go(0)}
              >
                Zurück
              </button>
            </div>
          </>
        )}
        {stage === 2 && (
          <>
            {title("Prüfe und ändere, was du willst")}
            <div className="ps-edit">
              <div>
                <label className="ps-field">
                  <span>Titel oder Betreff</span>
                  <input
                    type="text"
                    maxLength={120}
                    value={state.subject}
                    onChange={(e) => update({ subject: e.target.value })}
                  />
                </label>
                <label className="ps-field">
                  <span>Text</span>
                  <textarea
                    rows={9}
                    maxLength={2000}
                    value={state.text}
                    onChange={(e) => update({ text: e.target.value })}
                  />
                </label>
              </div>
              {preview}
            </div>
            {!complete && (
              <p role="alert" className="ps-error">
                Bitte fülle Titel und Text aus, dann geht es weiter.
              </p>
            )}
            <div className="ps-actions">
              <button
                type="button"
                className="ps-button"
                disabled={!complete}
                onClick={() => go(3)}
              >
                Weiter zur Freigabe
              </button>
              <button
                type="button"
                className="ps-button ps-secondary"
                onClick={() => go(1)}
              >
                Zurück
              </button>
            </div>
          </>
        )}
        {stage === 3 && (
          <>
            {title("Gibst du diese Fassung frei?")}
            {preview}
            <label className="ps-check">
              <input
                type="checkbox"
                checked={approved}
                onChange={(e) =>
                  update({ approved: e.target.checked ? current : "" })
                }
              />
              <span>
                Ich habe den Inhalt gelesen und gebe genau diese Fassung frei.
              </span>
            </label>
            <div className="ps-actions">
              <button
                type="button"
                className="ps-button"
                disabled={!approved}
                onClick={() => go(4)}
              >
                Ausführen (Demo)
              </button>
              <button
                type="button"
                className="ps-button ps-secondary"
                onClick={() => go(2)}
              >
                Text ändern
              </button>
            </div>
          </>
        )}
        {stage === 4 && (
          <>
            {title("Erledigt, nur zur Probe")}
            <p role="status">
              {task.result} In der Demo wurde nichts versendet oder
              veröffentlicht.
            </p>
            {preview}
            <div className="ps-actions">
              <Link className="ps-button" href="/produkt/preise">
                Passendes Abo finden
              </Link>
              <button
                type="button"
                className="ps-button ps-secondary"
                onClick={() => {
                  moved.current = true;
                  reset();
                }}
              >
                Andere Aufgabe ausprobieren
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
