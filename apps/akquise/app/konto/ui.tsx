"use client";
import { useState, type FormEvent, type ReactNode } from "react";
import "../studioone-design-system.css";
import "./konto.css";
import TestBanner, { type TestNotice } from "./TestBanner";

export async function account<T = Record<string, unknown>>(route: string, body?: unknown): Promise<T> {
  const response = await fetch(`/api/account/${route}`, {
    cache: "no-store",
    ...(body === undefined
      ? {}
      : { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }),
  });
  const json = await response.json().catch(() => ({}));
  if (!response.ok)
    throw Object.assign(new Error(json.error || "Das hat nicht geklappt. Bitte versuche es nochmals."), {
      status: response.status,
    });
  return json;
}
export const fields = (event: FormEvent<HTMLFormElement>) => {
  event.preventDefault();
  return Object.fromEntries(new FormData(event.currentTarget)) as Record<string, string>;
};
/** Führt genau eine Aktion aus und zeigt deren Ergebnis am Ort der Eingabe. */
export function useAction() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState("");
  async function run(work: () => Promise<string | void>) {
    if (busy) return;
    setBusy(true);
    setError("");
    setDone("");
    try {
      setDone((await work()) || "");
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Das hat nicht geklappt.");
    } finally {
      setBusy(false);
    }
  }
  const result = (
    <>
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      {done && (
        <p role="status" className="konto-done">
          {done}
        </p>
      )}
    </>
  );
  return { busy, run, result, setError };
}
export function AccessCard({ title, text, test, children }: { title: string; text?: string; test?: TestNotice; children: ReactNode }) {
  return (
    <main className="login">
      <div className="login-card konto-card">
        <p className="konto-brand">
          Studio<strong>ONE</strong>
        </p>
        {test && <TestBanner test={test} />}
        <h1>{title}</h1>
        {text && <p className="muted">{text}</p>}
        {children}
      </div>
    </main>
  );
}
export function PasswordField({ name = "password", label, current = false }: { name?: string; label: string; current?: boolean }) {
  return (
    <label>
      {label}
      <input
        name={name}
        type="password"
        autoComplete={current ? "current-password" : "new-password"}
        minLength={current ? 1 : 14}
        maxLength={256}
        required
      />
      {!current && <small>Mindestens 14 Zeichen.</small>}
    </label>
  );
}
/** Liest den Einmal-Code aus dem Link und entfernt ihn aus Adresszeile und Verlauf. */
let taken: string | undefined;
export function takeToken() {
  if (taken !== undefined) return taken;
  const token = new URLSearchParams(window.location.search).get("token") || "";
  taken = token;
  if (token) window.history.replaceState(null, "", window.location.pathname);
  return token;
}
