import Link from "next/link";
import {
  chf,
  features,
  planFeatures,
  plans,
  type FeatureKey,
} from "@/lib/product/config";
import { page, PageHead, PlanCards } from "../parts";

export const metadata = page(
  "Abonnemente und Preise",
  "Start, Business und Pro: Preise, Benutzer und Funktionen der StudioONE-Abonnemente im Vergleich.",
  "/produkt/preise",
);
export default function Preise() {
  const keys = planFeatures(plans[plans.length - 1]) as FeatureKey[];
  return (
    <>
      <PageHead
        title="Abonnemente und Preise"
        text="Ein fester Betrag pro Monat, dazu eine einmalige Einrichtung. Alle Preise exkl. MWST. Vorläufige Werte aus der Testphase, noch kein Angebot."
      />
      <section className="ps-section ps-tight">
        <div className="ps-wrap">
          <h2 className="ps-hidden">Abos</h2>
          <PlanCards />
        </div>
      </section>
      <section className="ps-section ps-grey">
        <div className="ps-wrap ps-split">
          <h2>KI-Guthaben: du behältst die Kosten im Griff</h2>
          <div>
            <p>
              Jedes Abo enthält ein monatliches Guthaben für KI-Arbeiten. Texte
              brauchen wenig davon, Bilder und Recherchen mehr. Videos sind nicht
              enthalten. Du siehst
              jederzeit, wie viel übrig ist, und entscheidest selbst über
              Zusatzguthaben.
            </p>
            <p>
              Die genaue Höhe legen wir vor dem Verkaufsstart anhand der
              tatsächlichen Kosten fest. Eine unbegrenzte KI-Nutzung gibt es
              nicht.
            </p>
          </div>
        </div>
      </section>
      <section className="ps-section">
        <div className="ps-wrap">
          <h2>Abos im Vergleich</h2>
          <div
            className="ps-table"
            role="region"
            aria-label="Vergleich der Abos"
            tabIndex={0}
          >
            <table>
              <thead>
                <tr>
                  <th scope="col">Leistung</th>
                  {plans.map((plan) => (
                    <th scope="col" key={plan.id}>
                      {plan.name}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                <tr>
                  <th scope="row">Preis pro Monat</th>
                  {plans.map((plan) => (
                    <td key={plan.id}>{chf(plan.monthlyChf)}</td>
                  ))}
                </tr>
                <tr>
                  <th scope="row">Einmalige Einrichtung</th>
                  {plans.map((plan) => (
                    <td key={plan.id}>{chf(plan.setupChf)}</td>
                  ))}
                </tr>
                <tr>
                  <th scope="row">Benutzer</th>
                  {plans.map((plan) => (
                    <td key={plan.id}>{plan.users}</td>
                  ))}
                </tr>
                {keys.map((key) => (
                  <tr key={key}>
                    <th scope="row">
                      {features[key].label}
                      {features[key].customer === "unavailable" && (
                        <span className="ps-soon"> (vorgesehen)</span>
                      )}
                    </th>
                    {plans.map((plan) => (
                      <td key={plan.id}>
                        {!planFeatures(plan).includes(key) ? "–" : features[key].customer === "unavailable" ? "Vorgesehen" : "Ja"}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="ps-note">
            Preise und Umfang sind vorläufig und noch kein Angebot. «Vorgesehen»
            heisst: noch nicht nutzbar. Den Stand jeder
            Funktion findest du unter{" "}
            <Link href="/produkt/funktionen">Funktionen</Link>.
          </p>
        </div>
      </section>
    </>
  );
}
