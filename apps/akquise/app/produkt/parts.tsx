import type { Metadata } from "next";
import Link from "next/link";
import {
  chf,
  features,
  getPlan,
  plans,
  customerLabels,
  type FeatureKey,
  type CustomerState,
} from "@/lib/product/config";

export const page = (
  title: string,
  description: string,
  path: string,
): Metadata => ({ title, description, alternates: { canonical: path } });

export function PageHead({ title, text }: { title: string; text: string }) {
  return (
    <section className="ps-pagehead">
      <div className="ps-wrap">
        <h1>{title}</h1>
        <p className="ps-lead">{text}</p>
      </div>
    </section>
  );
}

export function Status({ status }: { status: CustomerState }) {
  return (
    <span className={`ps-status ps-status-${{ available: "live", simulated: "trial", unavailable: "planned" }[status]}`}>
      {customerLabels[status]}
    </span>
  );
}

export function StatusNote() {
  return (
    <p className="ps-note">
      Die Angaben zeigen den Stand für Kundenfirmen in der Testversion.
      «Verfügbar»: lässt sich dort vollständig bedienen. «Simuliert»: Der Ablauf
      steht, KI oder Versand sind noch nicht echt. «Noch nicht verfügbar»: ist
      vorgesehen. Zugänge für Kunden folgen nach dem Pilotbetrieb.
    </p>
  );
}

export function FeatureList({ keys }: { keys: FeatureKey[] }) {
  return (
    <ul className="ps-features">
      {keys.map((key) => (
        <li key={key}>
          <div>
            <h3>{features[key].label}</h3>
            <Status status={features[key].customer} />
          </div>
          <p>{features[key].text}</p>
        </li>
      ))}
    </ul>
  );
}

export function PlanCards() {
  return (
    <div className="ps-plans">
      {plans.map((plan) => (
        <article
          key={plan.id}
          className={plan.recommended ? "ps-plan ps-plan-top" : "ps-plan"}
          aria-labelledby={`plan-${plan.id}`}
        >
          <h3 id={`plan-${plan.id}`}>
            {plan.name}
            {plan.recommended && <span className="ps-tag">Empfohlen</span>}
          </h3>
          <p className="ps-plan-for">{plan.audience}</p>
          <p className="ps-price">
            <strong>{chf(plan.monthlyChf)}</strong> pro Monat
          </p>
          <p className="ps-setup">
            Einmalige Einrichtung: {chf(plan.setupChf)}
          </p>
          <Link
            className={
              plan.recommended ? "ps-button" : "ps-button ps-secondary"
            }
            href={`/produkt/registrierung?abo=${plan.id}`}
          >
            {plan.name} wählen
          </Link>
          <ul>
            <li>{plan.users} Benutzer</li>
            {plan.includes && (
              <li>Alle Funktionen von {getPlan(plan.includes).name}</li>
            )}
            {plan.features.map((key) => (
              <li key={key}>
                {features[key].label}
                {features[key].customer === "unavailable" && (
                  <span className="ps-soon"> (vorgesehen)</span>
                )}
              </li>
            ))}
          </ul>
        </article>
      ))}
    </div>
  );
}

/** Filmfläche: zeigt den Film, sobald er in lib/product/config.ts eingetragen ist. */
export function Film({
  src,
  title,
  note,
}: {
  src: string | null;
  title: string;
  note: string;
}) {
  return (
    <figure className="ps-film">
      {src ? (
        <video controls preload="none" src={src} aria-label={title} />
      ) : (
        <div className="ps-film-empty">
          <span>{note}</span>
        </div>
      )}
      <figcaption>{title}</figcaption>
    </figure>
  );
}

export function DemoCall() {
  return (
    <section className="ps-dark ps-call">
      <div className="ps-wrap">
        <h2>Probiere den Ablauf selbst aus.</h2>
        <p>
          Die Demo läuft in deinem Browser, ohne Anmeldung und ohne Versand.
        </p>
        <Link className="ps-button" href="/produkt/demo">
          Demo starten
        </Link>
      </div>
    </section>
  );
}
