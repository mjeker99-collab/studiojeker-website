"use client";
import { useEffect, useState } from "react";
import { AccessCard, account, fields, PasswordField, takeToken, useAction } from "../konto/ui";

export default function Password() {
  const { busy, run, result } = useAction();
  const [token, setToken] = useState<string | null>(null);
  const [testLink, setTestLink] = useState("");
  const [finished, setFinished] = useState(false);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- Adresszeile gibt es erst im Browser
    setToken(takeToken());
  }, []);
  if (token === null) return <AccessCard title="Passwort zurücksetzen">{null}</AccessCard>;
  return (
    <AccessCard
      title={token ? "Neues Passwort setzen" : "Passwort zurücksetzen"}
      text={token ? "Danach enden alle offenen Sitzungen." : "Gib deine E-Mail-Adresse ein. Der Link gilt 30 Minuten."}
    >
      {!finished &&
        (token ? (
          <form
            onSubmit={(e) => {
              const { password } = fields(e);
              void run(async () => {
                await account("password/reset", { token, password });
                setFinished(true);
                return "Passwort geändert. Du kannst dich jetzt anmelden.";
              });
            }}
          >
            <PasswordField label="Neues Passwort" />
            <button disabled={busy}>Passwort speichern</button>
          </form>
        ) : (
          <form
            onSubmit={(e) => {
              const input = fields(e);
              void run(async () => {
                const r = await account<{ testLink?: string }>("password/forgot", input);
                setTestLink(r.testLink || "");
                setFinished(true);
                return r.testLink
                  ? "Testumgebung: Hier geht keine Mail hinaus. Öffne den Link direkt."
                  : "Wenn es zu dieser Adresse ein Konto gibt, ist ein Link vorbereitet. In dieser Testversion ist noch kein Mailversand angeschlossen.";
              });
            }}
          >
            <label>
              E-Mail
              <input name="email" type="email" autoComplete="username" maxLength={254} required />
            </label>
            <button disabled={busy}>Link anfordern</button>
          </form>
        ))}
      {result}
      <p className="konto-links">
        {testLink && <a href={testLink}>Neues Passwort setzen</a>}
        <a href="/anmelden">Zur Anmeldung</a>
      </p>
    </AccessCard>
  );
}
