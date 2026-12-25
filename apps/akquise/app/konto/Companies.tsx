"use client";
import { useCallback, useEffect, useState } from "react";
import { unitLabels, type CreditUnit, type Limits } from "@/lib/product/limits";
import type { Plan, Request } from "./Account";
import { account, fields, useAction } from "./ui";

type Company = {
  id: string; name: string; status: string; plan: string; users: number; limit: number;
  subscription: string; trialEndsAt: string | null; endsAt: string | null; planRequest: Request | null;
  usage: { used: number; total: number; costUsd: number; costLimitUsd: number };
};
type Platform = { companies: Company[]; limits: Limits; monthlyChf: number; simulated: boolean };
const day = (v: string) => new Date(v).toLocaleDateString("de-CH", { timeZone: "Europe/Zurich" });
const usd = (n: number) => `USD ${n.toFixed(2)}`;

export default function Companies({ plans, own }: { plans: Plan[]; own: string }) {
  const { busy, run, result, setError } = useAction();
  const [data, setData] = useState<Platform | null>(null);
  const load = useCallback(async () => setData(await account<Platform>("platform")), []);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- lädt den Stand vom Server
    load().catch((e) => setError(e.message));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- einmal beim Öffnen
  }, []);
  const change = (body: object, text: string, route = "platform/company") =>
    void run(async () => {
      await account(route, body);
      await load();
      return text;
    });
  const status = (c: Company) =>
    c.status === "SUSPENDED"
      ? "gesperrt"
      : c.subscription === "TRIAL"
        ? `Testzeitraum bis ${day(c.trialEndsAt!)}`
        : c.subscription === "CANCELED"
          ? `gekündigt per ${day(c.endsAt!)}`
          : "aktiv";
  return (
    <>
      <section className="panel">
        <h2>Kundenfirmen</h2>
        <p className="muted">Du siehst Abos, Benutzerzahlen und Verbrauch. Inhalte der Kunden sind hier nicht einsehbar.</p>
        {data && (
          <p>
            Freigeschaltete Abos ergeben rechnerisch CHF {data.monthlyChf} pro Monat. Es ist keine Zahlung angeschlossen.
          </p>
        )}
        {result}
        <ul className="konto-rows">
          {data?.companies.map((c) => (
            <li key={c.id}>
              <div>
                <strong>{c.name}</strong>
                <small>
                  {status(c)} · {c.users} von {c.limit} Benutzern
                </small>
                <small>
                  {c.usage.used} von {c.usage.total} Guthaben verbraucht · KI-Kosten {usd(c.usage.costUsd)} von höchstens{" "}
                  {usd(c.usage.costLimitUsd)}
                  {data.simulated && " (simuliert)"}
                </small>
                {c.planRequest && (
                  <p className="konto-done">
                    {c.planRequest.type === "CANCEL"
                      ? "Wünscht Kündigung auf Monatsende."
                      : `Wünscht ${plans.find((p) => p.id === c.planRequest!.plan)?.name}.`}
                  </p>
                )}
              </div>
              <div className="actions">
                {c.planRequest && (
                  <>
                    <button disabled={busy} onClick={() => change({ id: c.id, request: "ACCEPT" }, `Wunsch von ${c.name} bestätigt.`)}>
                      Bestätigen
                    </button>
                    <button className="secondary" disabled={busy} onClick={() => change({ id: c.id, request: "DECLINE" }, `Wunsch von ${c.name} abgelehnt.`)}>
                      Ablehnen
                    </button>
                  </>
                )}
                {c.subscription !== "ACTIVE" && (
                  <button className="secondary" disabled={busy} onClick={() => change({ id: c.id, activate: true }, `${c.name} ist freigeschaltet.`)}>
                    Freischalten
                  </button>
                )}
                <select
                  aria-label={`Abo von ${c.name}`}
                  value={c.plan}
                  disabled={busy}
                  onChange={(e) => change({ id: c.id, plan: e.target.value }, `Abo von ${c.name} geändert.`)}
                >
                  {plans.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
                <button
                  className="secondary"
                  disabled={busy}
                  onClick={() => change({ id: c.id, grant: { credits: 50, note: "Zusatzguthaben" } }, `${c.name} hat 50 Zusatzguthaben für diesen Monat.`)}
                >
                  50 Guthaben geben
                </button>
                {c.id !== own && (
                  <button
                    className="secondary"
                    disabled={busy}
                    onClick={() =>
                      change(
                        { id: c.id, status: c.status === "SUSPENDED" ? "ACTIVE" : "SUSPENDED" },
                        c.status === "SUSPENDED" ? `${c.name} ist wieder aktiv.` : `${c.name} ist gesperrt. Die Daten bleiben erhalten.`,
                      )
                    }
                  >
                    {c.status === "SUSPENDED" ? "Entsperren" : "Sperren"}
                  </button>
                )}
              </div>
            </li>
          ))}
        </ul>
      </section>
      {data && (
        <section className="panel">
          <h2>Guthaben und Kostengrenzen</h2>
          <p className="muted">Vorschlagswerte, noch nicht festgelegt. Änderungen gelten sofort für alle Firmen.</p>
          <form
            key={JSON.stringify(data.limits)}
            onSubmit={(e) => {
              const input = fields(e);
              const n = (key: string) => Number(input[key]);
              const value = {
                cost: Object.fromEntries((Object.keys(unitLabels) as CreditUnit[]).map((u) => [u, n(u)])) as Limits["cost"],
                trial: { days: n("trial.days"), credits: n("trial.credits"), costUsd: n("trial.costUsd") },
                plans: Object.fromEntries(
                  plans.map((p) => [p.id, { credits: n(`${p.id}.credits`), perDay: n(`${p.id}.perDay`), costUsd: n(`${p.id}.costUsd`) }]),
                ),
              };
              change(value, "Werte gespeichert.", "platform/limits");
            }}
          >
            {plans.map((p) => {
              const limit = data.limits.plans[p.id as keyof Limits["plans"]];
              return (
                <fieldset key={p.id} className="konto-grid">
                  <legend>
                    {p.name} · CHF {p.monthlyChf} pro Monat
                  </legend>
                  <Field name={`${p.id}.credits`} label="Guthaben pro Monat" value={limit.credits} />
                  <Field name={`${p.id}.perDay`} label="Aufträge pro Tag, höchstens" value={limit.perDay} />
                  <Field name={`${p.id}.costUsd`} label="Kostengrenze pro Monat in USD" value={limit.costUsd} />
                </fieldset>
              );
            })}
            <fieldset className="konto-grid">
              <legend>Testzeitraum</legend>
              <Field name="trial.days" label="Tage" value={data.limits.trial.days} />
              <Field name="trial.credits" label="Guthaben" value={data.limits.trial.credits} />
              <Field name="trial.costUsd" label="Kostengrenze in USD" value={data.limits.trial.costUsd} />
            </fieldset>
            <fieldset className="konto-grid">
              <legend>So viel Guthaben kostet ein Auftrag</legend>
              {(Object.keys(unitLabels) as CreditUnit[]).map((unit) => (
                <Field key={unit} name={unit} label={unitLabels[unit]} value={data.limits.cost[unit]} />
              ))}
            </fieldset>
            <button disabled={busy}>Werte speichern</button>
          </form>
        </section>
      )}
    </>
  );
}
function Field({ name, label, value }: { name: string; label: string; value: number }) {
  return (
    <label>
      {label}
      <input name={name} type="number" min={0} step="any" defaultValue={value} required />
    </label>
  );
}
