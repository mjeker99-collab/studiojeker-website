"use client";
import { useEffect, useState } from "react";
import { AccessCard, account, takeToken, useAction } from "../konto/ui";

/** Erst der Knopf löst den Link ein: Mailprogramme öffnen Links teils im Voraus. */
export default function Confirm() {
  const { busy, run, result } = useAction();
  const [token, setToken] = useState("");
  const [done, setDone] = useState(false);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- der Link wird genau einmal gelesen
    setToken(takeToken());
  }, []);
  return (
    <AccessCard title={done ? "Adresse bestätigt" : "E-Mail-Adresse bestätigen"} text={done ? "Jetzt stehen dir KI, Versand und Einladungen offen." : "Damit stellen wir sicher, dass die Adresse dir gehört."}>
      {!done && (
        <button
          disabled={busy || !token}
          onClick={() =>
            void run(async () => {
              await account("confirm", { token });
              setDone(true);
            })
          }
        >
          Adresse bestätigen
        </button>
      )}
      {result}
      <p className="konto-links">
        <a href="/konto?bereich=einrichtung">Weiter zur Einrichtung</a>
      </p>
    </AccessCard>
  );
}
