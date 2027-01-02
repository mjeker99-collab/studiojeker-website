"use client";
import { useEffect, useState } from "react";

type Choice = "anthropic" | "openai";
type State = {
  choice: Choice;
  chosen: boolean;
  available: Record<Choice, boolean>;
};
const labels: Record<Choice, { name: string; hint: string }> = {
  anthropic: {
    name: "Claude (Anthropic)",
    hint: "Empfohlen für natürliche, sorgfältige Texte.",
  },
  openai: {
    name: "GPT (OpenAI)",
    hint: "Alternative mit ähnlichem Funktionsumfang.",
  },
};

/** Einmalige Wahl der Text-KI für die ganze Firma. Bilder und Videos wählt StudioONE selbst. */
export default function AiProviderSetting() {
  const [state, setState] = useState<State | null>(null);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  useEffect(() => {
    fetch("/api/settings/ai")
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((r: State) => {
        if (!r?.available || !r.choice) throw new Error();
        setState(r);
      })
      .catch(() => setError("Die Einstellung konnte nicht geladen werden."));
  }, []);
  async function choose(choice: Choice) {
    if (!state || choice === state.choice) return;
    setSaving(true);
    setMessage("");
    setError("");
    try {
      const r = await fetch("/api/settings/ai", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ choice }),
      });
      const result = await r.json();
      if (!r.ok || !result?.available)
        throw new Error(result?.error || "Speichern fehlgeschlagen.");
      setState(result);
      setMessage(
        `Gespeichert. Alle Texte entstehen ab jetzt mit ${labels[choice].name}.`,
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : "Speichern fehlgeschlagen.");
    } finally {
      setSaving(false);
    }
  }
  return (
    <section className="panel padded" aria-labelledby="ai-provider-title">
      <h2 id="ai-provider-title">KI für Texte</h2>
      <p className="muted">
        Einmal für die ganze Firma festlegen. Bilder und Videos wählt StudioONE
        automatisch. Laufende Entwürfe bleiben beim Wechsel erhalten.
      </p>
      {!state && !error && <p>Wird geladen …</p>}
      {state && (
        <fieldset disabled={saving}>
          <legend className="sr-only">KI für Texte wählen</legend>
          {(Object.keys(labels) as Choice[]).map((choice) => (
            <label key={choice} className="choice-row">
              <input
                type="radio"
                name="ai-provider"
                checked={state.choice === choice}
                disabled={!state.available[choice]}
                onChange={() => void choose(choice)}
              />
              <span>
                <strong>{labels[choice].name}</strong>
                <br />
                <span className="muted">
                  {state.available[choice]
                    ? labels[choice].hint
                    : "Auf dem Server noch nicht eingerichtet."}
                </span>
              </span>
            </label>
          ))}
        </fieldset>
      )}
      {message && <p role="status">{message}</p>}
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
    </section>
  );
}
