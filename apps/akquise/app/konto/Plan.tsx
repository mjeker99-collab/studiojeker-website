"use client";
import { type CreditUnit, freeActions, unitLabels, unitTexts } from "@/lib/product/limits";
import { useCallback, useEffect, useState } from "react";
import { knowledgeFields, type CustomerKnowledge } from "@/lib/customer-knowledge";
import { date, type Plan, type Props, type State } from "./Account";
import { account, fields, useAction } from "./ui";

const day = (value: string) =>
  new Date(value).toLocaleDateString("de-CH", { dateStyle: "long", timeZone: "Europe/Zurich" });
const chf = (amount: number) => `CHF ${amount}`;

export function Setup({ state, open, reload }: Props & { open: (area: string) => void }) {
  const { busy, run, result } = useAction();
  const [found, setFound] = useState<{ knowledge: CustomerKnowledge; questions: string[]; sources: { url: string }[] } | null>(null);
  const steps = state.setup ?? [];
  const known = state.company.knowledge;
  return (
    <>
      <section className="panel">
        <h2>Einrichtung</h2>
        <p>
          {steps.filter((s) => s.done).length} von {steps.length} Schritten erledigt.
        </p>
        <ul className="konto-rows">
          {steps.map((step) => (
            <li key={step.label}>
              <div>
                <strong>{step.label}</strong>
                <small>{step.done ? "Erledigt" : "Offen"}</small>
              </div>
              <div className="actions">
                {["Bibliothek", "Arbeitsbereich"].includes(step.area) ? (
                  // eslint-disable-next-line @next/next/no-html-link-for-pages -- lädt Firmenangaben neu
                  <a href="/">Arbeitsbereich öffnen</a>
                ) : (
                  <button className="secondary" onClick={() => open(step.area)}>
                    {step.area} öffnen
                  </button>
                )}
              </div>
            </li>
          ))}
        </ul>
      </section>
      {state.admin && (
        <section className="panel">
          <h2>Website auswerten lassen</h2>
          <p className="muted">
            Der Assistent liest eure öffentliche Website und schlägt Texte für leere Felder vor. Das kostet{" "}
            {state.credits?.cost.RESEARCH} Guthaben.
          </p>
          {found ? (
            <>
              <h3>Vorschläge</h3>
              {knowledgeFields
                .filter(([key]) => found.knowledge[key] !== known[key])
                .map(([key, label]) => (
                  <p key={key}>
                    <strong>{label}</strong>
                    <br />
                    {found.knowledge[key]}
                  </p>
                ))}
              {found.sources.length > 0 && <p className="muted">Quelle: {found.sources.map((s) => s.url).join(", ")}</p>}
              <div className="konto-actions">
                <button
                  disabled={busy}
                  onClick={() =>
                    void run(async () => {
                      await account("company", {
                        revision: state.company.revision,
                        name: state.company.name,
                        profile: state.company.profile,
                        knowledge: found.knowledge,
                      });
                      setFound(null);
                      await reload();
                      return "Vorschläge ins Firmenprofil übernommen. Du kannst sie dort anpassen.";
                    })
                  }
                >
                  Vorschläge übernehmen
                </button>
                <button className="secondary" disabled={busy} onClick={() => setFound(null)}>
                  Verwerfen
                </button>
              </div>
            </>
          ) : (
            <form
              onSubmit={(e) => {
                const { website } = fields(e);
                void run(async () => {
                  setFound(await account("company/research", { requestKey: crypto.randomUUID(), website, consent: true }));
                  await reload();
                });
              }}
            >
              <label>
                Website
                <input name="website" defaultValue={state.company.profile.website} maxLength={200} required />
              </label>
              <label className="konto-check">
                <input type="checkbox" required />
                Ich darf diese Website auswerten lassen und bin damit einverstanden.
              </label>
              <button disabled={busy}>{busy ? "Wird ausgewertet …" : "Website auswerten"}</button>
            </form>
          )}
          {result}
        </section>
      )}
    </>
  );
}

export function CreditMeter({ credits }: { credits: NonNullable<State["credits"]> }) {
  return (
    <>
      <p className="credit-number">
        <strong>{credits.left}</strong> von {credits.total} Guthaben verfügbar
      </p>
      <progress className="credit-bar" max={Math.max(credits.total, 1)} value={credits.left} aria-label="Verfügbares KI-Guthaben" />
    </>
  );
}
export function Subscription({ state, plans, reload }: Props & { plans: Plan[] }) {
  const { busy, run, result } = useAction();
  const sub = state.subscription!;
  const credits = state.credits!;
  const request = sub.request;
  const send = (body: object, text: string) =>
    void run(async () => {
      await account("plan", body);
      await reload();
      return text;
    });
  return (
    <>
      <section className="panel">
        <h2>KI-Guthaben</h2>
        <CreditMeter credits={credits} />
        <p className="muted">
          Neues Guthaben am {day(credits.renewsAt)}. Nicht gebrauchtes Guthaben verfällt am Monatsende.
          {credits.extra > 0 && ` Darin enthalten sind ${credits.extra} Zusatzguthaben für diesen Monat.`}
        </p>
        <ul className="konto-rows">
          {credits.units.map((u) => (
            <li key={u.label}>
              <div>
                <strong>{u.label}</strong>
                <small>{u.jobs === 1 ? "1 Auftrag" : `${u.jobs} Aufträge`} in diesem Monat</small>
              </div>
              <span>{u.credits} Guthaben</span>
            </li>
          ))}
        </ul>
        <h3>So viel kostet eine Aktion</h3>
        <ul className="konto-rows">
          {(Object.keys(unitLabels) as CreditUnit[]).map((unit) => (
            <li key={unit}>
              <div>
                <strong>{unitLabels[unit]}</strong>
                <small>{unitTexts[unit]}</small>
              </div>
              <span>{credits.cost[unit]} Guthaben</span>
            </li>
          ))}
        </ul>
        <p>
          Kein Guthaben brauchen: {freeActions}. Fehlgeschlagene Aufträge kosten nichts
          {credits.failed > 0 && `, in diesem Monat ${credits.failed}`}. Video und 3D sind nicht im Guthaben enthalten.
        </p>
        <p className="muted">Vorläufige Testwerte. Sie können sich vor dem Verkaufsstart ändern.</p>
        {credits.simulated && <p className="muted">In der Testumgebung antwortet keine echte KI. Das Guthaben wird trotzdem gezählt.</p>}
      </section>
      <section className="panel">
        <h2>Abo {state.plan.name}</h2>
        {sub.problem && <p className="error">{sub.problem}</p>}
        {!sub.problem && sub.state === "TRIAL" && sub.trialEndsAt && (
          <p>Testzeitraum bis {day(sub.trialEndsAt)}. Es wird nichts verrechnet. Danach entscheidest du, ob es weitergeht.</p>
        )}
        {!sub.problem && sub.state === "CANCELED" && sub.endsAt && <p>Gekündigt. Nutzbar bis {day(sub.endsAt)}.</p>}
        <ul className="feature-list">
          {sub.features.map((f) => (
            <li key={f.key} className={f.included ? "" : "off"}>
              {f.label}
              <small>{!f.included ? "nicht enthalten" : f.state === "available" ? "enthalten" : f.state === "simulated" ? "enthalten, in der Testversion simuliert" : "vorgesehen, noch nicht verfügbar"}</small>
            </li>
          ))}
        </ul>
        {request ? (
          <>
            <p role="status" className="konto-done">
              {request.type === "CANCEL"
                ? "Kündigung gewünscht."
                : `Wechsel zu ${plans.find((p) => p.id === request.plan)?.name} gewünscht.`}{" "}
              StudioONE bestätigt den Wunsch. Bis dahin ändert sich nichts.
            </p>
            {state.admin && (
              <button className="secondary" disabled={busy} onClick={() => send({ type: "WITHDRAW" }, "Wunsch zurückgezogen.")}>
                Wunsch zurückziehen
              </button>
            )}
          </>
        ) : (
          state.admin && (
            <form
              onSubmit={(e) => {
                const { plan } = fields(e);
                send({ type: "PLAN", plan }, "Dein Wunsch ist erfasst.");
              }}
            >
              <label>
                Abo wählen
                <select name="plan" defaultValue={state.plan.id}>
                  {plans.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} · {chf(p.monthlyChf)} pro Monat · {p.users === 1 ? "1 Benutzer" : `bis ${p.users} Benutzer`}
                    </option>
                  ))}
                </select>
                <small>Preise exkl. MWST. Hier ist noch keine Zahlung angeschlossen.</small>
              </label>
              <div className="konto-actions">
                <button disabled={busy}>Abo wünschen</button>
                {sub.state !== "CANCELED" && (
                  <button type="button" className="secondary" disabled={busy} onClick={() => send({ type: "CANCEL" }, "Dein Kündigungswunsch ist erfasst.")}>
                    Auf Monatsende kündigen
                  </button>
                )}
              </div>
            </form>
          )
        )}
        {result}
      </section>
    </>
  );
}

type TestMail = { id: string; recipient: string; subject: string; body: string; createdAt: string };
export function Mailing({ state, reload }: Props) {
  const { busy, run, result } = useAction();
  const { sender, simulated, released } = state.mail!;
  const [edit, setEdit] = useState(false);
  const [mails, setMails] = useState<TestMail[] | null>(null);
  const load = useCallback(async () => {
    if (simulated) setMails((await account<{ mails: TestMail[] }>("sender/mailbox")).mails);
  }, [simulated]);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- lädt den Stand vom Server
    load().catch(() => setMails([]));
  }, [load]);
  const act = (route: string, body: object, text: string) =>
    void run(async () => {
      await account(route, body);
      setEdit(false);
      await Promise.all([reload(), load()]);
      return text;
    });
  const verified = sender?.status === "VERIFIED";
  return (
    <>
      <section className="panel">
        <h2>Absender deiner Firma</h2>
        {simulated && (
          <p className="konto-done">
            Simulierter Versand: Mails durchlaufen den ganzen Ablauf, landen aber nur im Testpostfach unten.
          </p>
        )}
        {sender ? (
          <>
            <p>
              <strong>{sender.address}</strong>
              <br />
              {!verified ? "Noch nicht bestätigt" : sender.paused ? "Versandstopp ist aktiv" : "Bestätigt, bereit zum Versand"}
            </p>
            {!verified && state.admin && (
              <form
                onSubmit={(e) => {
                  const { code } = fields(e);
                  act("sender/confirm", { code }, "Absender bestätigt. Deine Firma kann jetzt Mails versenden.");
                }}
              >
                <label>
                  Code aus der Bestätigungsmail
                  <input name="code" inputMode="numeric" autoComplete="one-time-code" minLength={6} maxLength={6} required />
                  <small>{simulated ? "Die Mail liegt im Testpostfach unten." : "Wir haben den Code an diese Adresse geschickt."} Der Code gilt 30 Minuten.</small>
                </label>
                <button disabled={busy}>Absender bestätigen</button>
              </form>
            )}
            <div className="konto-actions">
              {verified && !sender.paused && (
                <button className="secondary" disabled={busy} onClick={() => act("sender/pause", { paused: true }, "Versandstopp ist aktiv. Eingeplante Mails warten.")}>
                  Versand stoppen
                </button>
              )}
              {verified && sender.paused && state.admin && (
                <button disabled={busy} onClick={() => act("sender/pause", { paused: false }, "Der Versand läuft wieder.")}>
                  Versand wieder einschalten
                </button>
              )}
              {state.admin && !edit && (
                <button className="secondary" disabled={busy} onClick={() => setEdit(true)}>
                  Absender ändern
                </button>
              )}
            </div>
          </>
        ) : (
          <p>Noch kein Absender eingerichtet.</p>
        )}
        {state.admin && released && (!sender || edit) && (
          <form
            onSubmit={(e) => {
              const input = fields(e);
              act(
                "sender",
                simulated ? { address: input.address } : { ...input, port: Number(input.port) },
                "Gespeichert. Bestätige jetzt die Adresse mit dem Code.",
              );
            }}
          >
            <label>
              Absenderadresse
              <input name="address" type="email" autoComplete="off" defaultValue={sender?.address || state.company.profile.senderEmail} required />
              {simulated && <small>Hier nur erfundene Adressen, die auf «.example» enden.</small>}
            </label>
            {!simulated && (
              <div className="konto-grid">
                <label>
                  Mailserver (SMTP)
                  <input name="host" autoComplete="off" defaultValue={sender?.host} required />
                </label>
                <label>
                  Anschluss
                  <select name="port" defaultValue="587">
                    <option value="587">587 (STARTTLS)</option>
                    <option value="465">465 (TLS)</option>
                  </select>
                </label>
                <label>
                  Benutzername
                  <input name="user" autoComplete="off" required />
                </label>
                <label>
                  Passwort des Postfachs
                  <input name="password" type="password" autoComplete="off" required />
                </label>
              </div>
            )}
            <button disabled={busy}>Speichern und Code senden</button>
          </form>
        )}
        {!released && <p>Der Mailversand für Kundenfirmen ist noch nicht freigegeben.</p>}
        {result}
      </section>
      <section className="panel">
        <h2>Signatur</h2>
        <p style={{ whiteSpace: "pre-line" }}>
          {[state.company.profile.senderName, state.company.name, state.company.profile.street, state.company.profile.place, state.company.profile.phone, sender?.address || state.company.profile.senderEmail, state.company.profile.website, state.company.profile.claim]
            .filter(Boolean)
            .join("\n")}
        </p>
        <p className="muted">Du änderst sie im Firmenprofil. Jede Mail enthält zusätzlich einen persönlichen Abmeldelink.</p>
      </section>
      {simulated && (
        <section className="panel">
          <h2>Testpostfach</h2>
          <p className="muted">Hier liegen alle simulierten Mails deiner Firma. Keine davon hat StudioONE verlassen.</p>
          <button className="secondary" onClick={() => void load()}>
            Aktualisieren
          </button>
          {mails?.length === 0 && <p>Noch keine Mails.</p>}
          {mails?.map((m) => (
            <details key={m.id} className="test-mail">
              <summary>
                <strong>{m.subject}</strong>
                <small>
                  an {m.recipient} · {date(m.createdAt)}
                </small>
              </summary>
              <p style={{ whiteSpace: "pre-line" }}>
                {m.body.split(/(https?:\/\/\S+)/).map((part, i) =>
                  /^https?:/.test(part) ? (
                    <a key={i} href={part}>
                      {part.includes("/abmelden?") ? "Abmeldelink öffnen" : part}
                    </a>
                  ) : (
                    part
                  ),
                )}
              </p>
            </details>
          ))}
        </section>
      )}
    </>
  );
}
