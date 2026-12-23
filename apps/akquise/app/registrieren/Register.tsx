"use client";
import { AccessCard, account, fields, PasswordField, useAction } from "../konto/ui";

export default function Register({ plans }: { plans: { id: string; name: string; users: number }[] }) {
  const { busy, run, result } = useAction();
  return (
    <AccessCard title="Firma registrieren" text="Du erhältst einen eigenen, abgetrennten Arbeitsbereich und verwaltest ihn als Firmen-Administration. Es wird nichts verrechnet.">
      <form
        onSubmit={(e) => {
          const input = fields(e);
          void run(async () => {
            await account("register", input);
            window.location.assign("/konto");
          });
        }}
      >
        <label>
          Firma
          <input name="company" autoComplete="organization" minLength={2} maxLength={120} required />
        </label>
        <label>
          Dein Name
          <input name="name" autoComplete="name" minLength={2} maxLength={100} required />
        </label>
        <label>
          E-Mail
          <input name="email" type="email" autoComplete="username" maxLength={254} required />
        </label>
        <PasswordField label="Passwort" />
        <label>
          Abo
          <select name="plan" defaultValue="business">
            {plans.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name} · {p.users === 1 ? "1 Benutzer" : `bis ${p.users} Benutzer`}
              </option>
            ))}
          </select>
        </label>
        <button disabled={busy}>Arbeitsbereich erstellen</button>
      </form>
      {result}
      <p className="konto-links">
        <a href="/anmelden">Zur Anmeldung</a>
      </p>
    </AccessCard>
  );
}
