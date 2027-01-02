"use client";
import { useEffect, useRef, useState } from "react";
import Icon from "../Icon";
import { uploadProblem } from "@/lib/studio/upload-policy";

type HistoryEntry = { prompt: string; at: string; target: string };
type SpeechResultEvent = {
  results: ArrayLike<ArrayLike<{ transcript: string }>>;
};
type Recognition = {
  lang: string;
  interimResults: boolean;
  onresult: ((event: SpeechResultEvent) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
};

function speechRecognition(): (new () => Recognition) | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as {
    SpeechRecognition?: new () => Recognition;
    webkitSpeechRecognition?: new () => Recognition;
  };
  return w.SpeechRecognition || w.webkitSpeechRecognition || null;
}

function readHistory(key: string): HistoryEntry[] {
  try {
    const value = JSON.parse(localStorage.getItem(key) || "[]");
    return Array.isArray(value) ? value.slice(0, 20) : [];
  } catch {
    return [];
  }
}

/**
 * Prompt field used by the Cockpit and the StudioONE AI panel. It only hands
 * the request on: files go into the media library (with rights confirmation),
 * the prompt goes to the studio that does the real work.
 */
export default function AiComposer({
  historyKey,
  examples,
  placeholder = "Beschreibe deine Idee, deine Aufgabe oder dein Ziel …",
  onSubmit,
  large = false,
  describeTarget,
  allowFullscreen = true,
}: {
  historyKey: string;
  examples: string[];
  placeholder?: string;
  onSubmit: (prompt: string) => void;
  large?: boolean;
  describeTarget: (prompt: string) => string;
  /** Im AI-Panel übernimmt das Panel selbst das Vollbild. */
  allowFullscreen?: boolean;
}) {
  const [text, setText] = useState("");
  const [expanded, setExpanded] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);
  const [history, setHistory] = useState<HistoryEntry[]>([]);
  const [showHistory, setShowHistory] = useState(false);
  const [files, setFiles] = useState<File[]>([]);
  const [rights, setRights] = useState(false);
  const [uploadState, setUploadState] = useState("");
  const [listening, setListening] = useState(false);
  const [speechAvailable, setSpeechAvailable] = useState(false);
  const recognition = useRef<Recognition | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const imageInput = useRef<HTMLInputElement>(null);
  const draftKey = `${historyKey}:entwurf`;

  useEffect(() => {
    // Client-only state: history and an unsent draft survive a reload.
    /* eslint-disable react-hooks/set-state-in-effect */
    setHistory(readHistory(historyKey));
    setSpeechAvailable(!!speechRecognition());
    try {
      setText(sessionStorage.getItem(draftKey) || "");
    } catch {}
    /* eslint-enable react-hooks/set-state-in-effect */
  }, [historyKey, draftKey]);

  function change(value: string) {
    setText(value);
    try {
      sessionStorage.setItem(draftKey, value);
    } catch {}
  }

  function toggleSpeech() {
    const Speech = speechRecognition();
    if (!Speech) return;
    if (listening) {
      recognition.current?.stop();
      return;
    }
    const r = new Speech();
    r.lang = "de-CH";
    r.interimResults = false;
    r.onresult = (event) => {
      const said = Array.from(event.results)
        .map((result) => result[0]?.transcript || "")
        .join(" ")
        .trim();
      if (said) change((text ? text + " " : "") + said);
    };
    r.onerror = () => {
      setListening(false);
      setUploadState(
        "Die Spracheingabe ist in diesem Browser gerade nicht verfügbar. Bitte tippe deinen Auftrag.",
      );
    };
    r.onend = () => setListening(false);
    recognition.current = r;
    setListening(true);
    r.start();
  }

  async function uploadFiles(): Promise<string[] | null> {
    if (!files.length) return [];
    if (!rights) {
      setUploadState(
        "Bitte bestätige zuerst, dass du die Rechte an den angehängten Dateien hast.",
      );
      return null;
    }
    const saved: string[] = [];
    for (const f of files) {
      const problem = uploadProblem(f.name, f.size);
      if (problem) {
        setUploadState(`${f.name}: ${problem}`);
        return null;
      }
      setUploadState(`${f.name} wird in der Medienbibliothek gespeichert …`);
      const kind = /\.(pdf|txt)$/i.test(f.name) ? "DOCUMENT" : "ORIGINAL";
      const r = await fetch("/api/studio/upload", {
        method: "POST",
        headers: {
          "x-rights-confirmed": "true",
          "x-studio-kind": kind,
          "x-file-name": encodeURIComponent(f.name),
        },
        body: f,
      });
      const result = await r.json().catch(() => ({}));
      if (!r.ok) {
        setUploadState(
          `${f.name} konnte nicht gespeichert werden. ${result.error || "Bitte versuche es nochmals."}`,
        );
        return null;
      }
      saved.push(f.name);
    }
    setUploadState(
      `${saved.length === 1 ? "1 Datei" : `${saved.length} Dateien`} in der Medienbibliothek gespeichert.`,
    );
    return saved;
  }

  async function submit(value = text) {
    const prompt = value.trim();
    if (!prompt) return;
    const saved = await uploadFiles();
    if (saved === null) return;
    const full = saved.length
      ? `${prompt}\n\nVerwende diese Dateien aus der Medienbibliothek: ${saved.join(", ")}.`
      : prompt;
    const entry = {
      prompt,
      at: new Date().toISOString(),
      target: describeTarget(prompt),
    };
    const next = [entry, ...history.filter((h) => h.prompt !== prompt)].slice(
      0,
      20,
    );
    setHistory(next);
    try {
      localStorage.setItem(historyKey, JSON.stringify(next));
      sessionStorage.removeItem(draftKey);
    } catch {}
    setText("");
    setFiles([]);
    setRights(false);
    onSubmit(full);
  }

  const rows = fullscreen ? 16 : expanded ? 8 : large ? 3 : 4;
  return (
    <div
      className="v1-composer"
      data-large={large || undefined}
      data-fullscreen={fullscreen || undefined}
      role={fullscreen ? "dialog" : undefined}
      aria-modal={fullscreen || undefined}
      aria-label={fullscreen ? "StudioONE AI im Vollbild" : undefined}
      onKeyDown={(e) => {
        if (e.key === "Escape" && fullscreen) {
          e.stopPropagation();
          setFullscreen(false);
        }
      }}
    >
      {fullscreen && (
        <div className="v1-composer-fullhead">
          <h2>
            <Icon name="spark" /> StudioONE AI
          </h2>
          <button
            type="button"
            className="v1-icon-button"
            onClick={() => setFullscreen(false)}
            aria-label="Vollbild verlassen"
          >
            <Icon name="close" />
          </button>
        </div>
      )}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
      >
        <label className="sr-only" htmlFor={`${historyKey}-input`}>
          {placeholder}
        </label>
        <textarea
          id={`${historyKey}-input`}
          rows={rows}
          value={text}
          placeholder={placeholder}
          onChange={(e) => change(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
              e.preventDefault();
              void submit();
            }
          }}
        />
        {files.length > 0 && (
          <div className="v1-attachments">
            <ul>
              {files.map((f) => (
                <li key={f.name}>
                  <Icon
                    name={/^image\//.test(f.type) ? "picture" : "file"}
                    size={18}
                  />
                  {f.name}
                  <button
                    type="button"
                    className="v1-icon-button"
                    aria-label={`${f.name} entfernen`}
                    onClick={() => setFiles(files.filter((x) => x !== f))}
                  >
                    <Icon name="close" size={18} />
                  </button>
                </li>
              ))}
            </ul>
            <label className="v1-check">
              <input
                type="checkbox"
                checked={rights}
                onChange={(e) => setRights(e.target.checked)}
              />
              Ich habe die Rechte an diesen Dateien. Sie werden in der
              Medienbibliothek gespeichert.
            </label>
          </div>
        )}
        <div className="v1-composer-bar">
          <div className="v1-composer-tools">
            <button
              type="button"
              className="v1-icon-button"
              onClick={() => fileInput.current?.click()}
              aria-label="Datei anhängen"
              title="Datei anhängen"
            >
              <Icon name="file" />
            </button>
            <button
              type="button"
              className="v1-icon-button"
              onClick={() => imageInput.current?.click()}
              aria-label="Bild anhängen"
              title="Bild anhängen"
            >
              <Icon name="picture" />
            </button>
            {speechAvailable && (
              <button
                type="button"
                className="v1-icon-button"
                aria-pressed={listening}
                onClick={toggleSpeech}
                aria-label={
                  listening ? "Spracheingabe beenden" : "Spracheingabe"
                }
                title="Spracheingabe"
              >
                <Icon name="mic" />
              </button>
            )}
            <button
              type="button"
              className="v1-icon-button"
              aria-pressed={expanded}
              onClick={() => setExpanded(!expanded)}
              aria-label={
                expanded ? "Eingabefeld verkleinern" : "Eingabefeld vergrössern"
              }
              title="Eingabefeld vergrössern"
            >
              <Icon name="expand" />
            </button>
            <button
              type="button"
              className="v1-icon-button"
              aria-expanded={showHistory}
              onClick={() => setShowHistory(!showHistory)}
              aria-label="Verlauf deiner Aufträge"
              title="Verlauf"
            >
              <Icon name="history" />
            </button>
            {allowFullscreen && !fullscreen && (
              <button
                type="button"
                className="v1-icon-button"
                onClick={() => setFullscreen(true)}
                aria-label="Vollbild"
                title="Vollbild"
              >
                <Icon name="fullscreen" />
              </button>
            )}
          </div>
          <button
            type="submit"
            className="v1-send"
            disabled={!text.trim()}
            aria-label="Auftrag starten"
            title="Auftrag starten"
          >
            <Icon name="up" size={22} />
          </button>
        </div>
        <input
          ref={fileInput}
          type="file"
          hidden
          multiple
          accept=".pdf,.txt,.jpg,.jpeg,.png,.webp"
          onChange={(e) => {
            setFiles(
              [...files, ...Array.from(e.target.files || [])].slice(0, 8),
            );
            e.target.value = "";
          }}
        />
        <input
          ref={imageInput}
          type="file"
          hidden
          multiple
          accept="image/*"
          onChange={(e) => {
            setFiles(
              [...files, ...Array.from(e.target.files || [])].slice(0, 8),
            );
            e.target.value = "";
          }}
        />
      </form>
      {text.trim() && (
        <p className="v1-plan" aria-live="polite">
          <Icon name="send" size={16} /> Wird übergeben an:{" "}
          <strong>{describeTarget(text)}</strong>
        </p>
      )}
      {uploadState && (
        <p className="v1-small" role="status">
          {uploadState}
        </p>
      )}
      {examples.length > 0 && (
        <div className="v1-examples" aria-label="Vorschläge">
          {examples.map((example) => (
            <button
              key={example}
              type="button"
              className="chip"
              onClick={() => void submit(example)}
            >
              {example}
            </button>
          ))}
        </div>
      )}
      {showHistory && (
        <section className="v1-history" aria-label="Verlauf deiner Aufträge">
          <h3>Verlauf</h3>
          {history.length === 0 ? (
            <p className="v1-small">Noch keine Aufträge in diesem Bereich.</p>
          ) : (
            <ul>
              {history.map((h) => (
                <li key={h.at}>
                  <button type="button" onClick={() => change(h.prompt)}>
                    <span>{h.prompt}</span>
                    <small>
                      {new Date(h.at).toLocaleString("de-CH", {
                        timeZone: "Europe/Zurich",
                        dateStyle: "short",
                        timeStyle: "short",
                      })}{" "}
                      · {h.target}
                    </small>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
    </div>
  );
}
