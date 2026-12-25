"use client";
import Link from "next/link";
import { chf, features, getPlan, planFeatures } from "@/lib/product/config";
import { emptySignup, type Signup } from "@/lib/product/signup";
import { Status } from "../parts";
import { useTabDraft } from "../useTabDraft";

export default function Account() {
  const [signup] = useTabDraft<Signup>("studioone-signup", emptySignup);
  const plan = getPlan(signup.plan);
  const workspace =
    signup.values.workspace?.trim() || "Muster Schreinerei (fiktiv)";
  return (
    <div className="ps-account">
      <section className="ps-dark ps-account-start">
        <div>
          <h2>{workspace}</h2>
          <p>Was möchtest du heute erledigen?</p>
        </div>
        <Link className="ps-button" href="/produkt/demo">
          Erste Aufgabe starten
        </Link>
      </section>
      <section>
        <h2>Abo</h2>
        <dl className="ps-summary">
          <div>
            <dt>Aktuelles Abo</dt>
            <dd>{plan.name}</dd>
          </div>
          <div>
            <dt>Preis pro Monat, exkl. MWST</dt>
            <dd>{chf(plan.monthlyChf)}</dd>
          </div>
          <div>
            <dt>Benutzer</dt>
            <dd>1 von {plan.users}</dd>
          </div>
          <div>
            <dt>Rechnungen</dt>
            <dd>Keine, weil dies eine Vorschau ist</dd>
          </div>
        </dl>
        <p>
          <Link href="/produkt/preise">Abos vergleichen</Link>
        </p>
      </section>
      <section>
        <h2>KI-Guthaben</h2>
        <p>
          {plan.monthlyCredits === null
            ? "Hier siehst du später dein verfügbares Guthaben und den Verbrauch für Texte, Recherchen und Bilder. Die Höhe pro Abo ist noch nicht festgelegt."
            : `${plan.monthlyCredits} Guthaben pro Monat`}
        </p>
      </section>
      <section className="ps-wide">
        <h2>Deine Funktionen</h2>
        <ul className="ps-access">
          {planFeatures(plan).map((key) => (
            <li key={key}>
              {features[key].label} <Status status={features[key].customer} />
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
