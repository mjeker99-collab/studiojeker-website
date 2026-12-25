"use client";
import { useEffect, useState } from "react";
import type { TestNotice } from "../konto/TestBanner";
import { AccessCard, account, fields, PasswordField, useAction } from "../konto/ui";

type Person = { id: string; name: string; role: string; company: string };
export default function Login() {
  const { busy, run, result } = useAction();
  const [challenge, setChallenge] = useState("");
  const [people, setPeople] = useState<Person[]>([]);
  const [test, setTest] = useState<TestNotice>(null);
  useEffect(() => {
    // Nur in der Testumgebung vorhanden; sonst bleibt die Liste leer.
    account<{ people: Person[]; test: TestNotice }>("demo").then(
      (r) => {
        setPeople(r.people);
        setTest(r.test);
      },
      () => {},
    );
  }, []);
  const enter = () => window.location.assign("/");
  if (challenge)
    return (
      <AccessCard title="Code eingeben" text="Öffne deine Authenticator-App und gib den sechsstelligen Code ein. Ein Wiederherstellungscode geht auch.">
        <form
          onSubmit={(e) => {
            const { code } = fields(e);
            void run(async () => {
              await account("login/code", { challenge, code });
              enter();
            });
          }}
        >
          <label>
            Code
            <input name="code" autoComplete="one-time-code" maxLength={20} required autoFocus />
          </label>
          <button disabled={busy}>Anmelden</button>
        </form>
        {result}
        <p className="konto-links">
          <a href="/anmelden">Zurück zur Anmeldung</a>
        </p>
      </AccessCard>
    );
  return (
    <AccessCard title="Anmelden" test={test}>
      {people.length > 0 && (
        <section aria-labelledby="demo-title">
          <h2 id="demo-title">Testperson wählen</h2>
          <p className="muted">Nur für die erfundenen Testfirmen. Ein Klick genügt.</p>
          <ul className="konto-people">
            {people.map((p) => (
              <li key={p.id}>
                <button
                  className="secondary"
                  disabled={busy}
                  onClick={() =>
                    void run(async () => {
                      await account("demo", { id: p.id });
                      enter();
                    })
                  }
                >
                  {p.name}
                  <span>
                    {p.company} · {p.role}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
      {result}
      <form
        onSubmit={(e) => {
          const input = fields(e);
          void run(async () => {
            const r = await account<{ challenge?: string }>("login", input);
            if (r.challenge) setChallenge(r.challenge);
            else enter();
          });
        }}
      >
        <label>
          E-Mail
          <input name="email" type="email" autoComplete="username" maxLength={254} required />
        </label>
        <PasswordField label="Passwort" current />
        <button disabled={busy}>Anmelden</button>
      </form>
      <p className="konto-links">
        <a href="/passwort">Passwort vergessen</a>
        <a href="/registrieren">Neue Firma registrieren</a>
      </p>
    </AccessCard>
  );
}
