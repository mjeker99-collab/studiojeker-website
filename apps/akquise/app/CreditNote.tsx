"use client";
import { useEffect, useState } from "react";
import { type CreditUnit, unitLabels } from "@/lib/product/limits";
import { companyCredits } from "@/lib/workspace-company";

type Credits = { left: number; total: number };
const changed = "studioone:credits";

/** Verbrauch vor dem Start. Leer bei Studiojeker, dort gilt kein Guthaben. */
export function CreditNote({ unit, busy }: { unit: CreditUnit; busy?: boolean }) {
  const start = companyCredits();
  const [left, setLeft] = useState(start?.left ?? 0);
  useEffect(() => {
    if (!start || busy) return;
    let current = true;
    // After every job, so that the next price is compared with the real balance.
    void fetch("/api/account/credits", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((r: { credits: Credits | null } | null) => {
        if (!current || !r?.credits) return;
        setLeft(r.credits.left);
        window.dispatchEvent(new CustomEvent(changed, { detail: r.credits }));
      })
      .catch(() => {});
    return () => {
      current = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- nur nach Aufträgen neu laden
  }, [busy]);
  if (!start) return null;
  const cost = start.cost[unit];
  const enough = cost <= left;
  return (
    <p className={enough ? "credit-note" : "credit-note short"} role="note">
      <strong>
        {unitLabels[unit]}: {cost} Guthaben.
      </strong>{" "}
      {enough ? `Danach bleiben ${left - cost}. Schlägt der Auftrag fehl, kostet er nichts.` : `Verfügbar sind nur ${left}.`}
    </p>
  );
}
export function CreditLink({ credits }: { credits: Credits }) {
  const [now, setNow] = useState(credits);
  const [seen, setSeen] = useState(credits);
  if (seen.left !== credits.left || seen.total !== credits.total) {
    setSeen(credits);
    setNow(credits);
  }
  useEffect(() => {
    const update = (e: Event) => setNow((e as CustomEvent<Credits>).detail);
    window.addEventListener(changed, update);
    return () => window.removeEventListener(changed, update);
  }, []);
  return (
    <a className="credit-link" href="/konto?bereich=abo">
      KI-Guthaben {now.left} von {now.total}
    </a>
  );
}
