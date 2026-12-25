"use client";
import { AccessCard, useAction } from "../konto/ui";

export default function Unsubscribe() {
  const { busy, run, result } = useAction();
  return (
    <AccessCard title="Keine Mails mehr" text="Bestätige kurz, dann schreibt dir diese Firma nicht mehr.">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void run(async () => {
            const response = await fetch(`/api/abmelden${window.location.search}`, { method: "POST" });
            const json = await response.json();
            if (!response.ok) throw new Error(json.error);
            return `Du bist abgemeldet. ${json.company} schreibt dir nicht mehr.`;
          });
        }}
      >
        <button disabled={busy}>Abmelden</button>
      </form>
      {result}
    </AccessCard>
  );
}
