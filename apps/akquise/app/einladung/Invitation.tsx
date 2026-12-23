"use client";
import { useEffect, useState } from "react";
import { AccessCard, account, fields, PasswordField, takeToken, useAction } from "../konto/ui";

type Invite = { token: string; company: string; email: string };
export default function Invitation() {
  const { busy, run, result, setError } = useAction();
  const [invite, setInvite] = useState<Invite | null>(null);
  useEffect(() => {
    const token = takeToken();
    account<Omit<Invite, "token">>(`invitation?token=${encodeURIComponent(token)}`).then(
      (r) => setInvite({ ...r, token }),
      (failure) => setError(failure.message),
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps -- der Link wird genau einmal gelesen
  }, []);
  return (
    <AccessCard
      title={invite ? `Willkommen bei ${invite.company}` : "Einladung"}
      text={invite ? `Dein Konto lautet auf ${invite.email}.` : undefined}
    >
      {invite && (
        <form
          onSubmit={(e) => {
            const { name, password } = fields(e);
            void run(async () => {
              await account("invitation/accept", { token: invite.token, name, password });
              window.location.assign("/");
            });
          }}
        >
          <label>
            Dein Name
            <input name="name" autoComplete="name" minLength={2} maxLength={100} required />
          </label>
          <PasswordField label="Passwort" />
          <button disabled={busy}>Konto erstellen</button>
        </form>
      )}
      {result}
      <p className="konto-links">
        <a href="/anmelden">Zur Anmeldung</a>
      </p>
    </AccessCard>
  );
}
