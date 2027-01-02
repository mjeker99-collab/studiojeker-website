import { operator } from "@/lib/product/config";
import { page, PageHead } from "../parts";

export const metadata = page(
  "Datenschutz",
  "Welche Daten die Testwebsite von StudioONE verarbeitet.",
  "/produkt/datenschutz",
);
export default function Datenschutz() {
  return (
    <>
      <PageHead
        title="Datenschutz"
        text="Entwurf für die Testwebsite. Die Datenschutzerklärung für Kundenkonten folgt vor dem Pilotbetrieb und wird rechtlich geprüft."
      />
      <section className="ps-section ps-tight">
        <div className="ps-wrap ps-narrow ps-prose">
          <h2>Verantwortlich</h2>
          <p>
            {operator.company}, {operator.street}, {operator.place},{" "}
            <a href={`mailto:${operator.email}`}>{operator.email}</a>
          </p>
          <h2>Demo und Registrierung</h2>
          <p>
            Was du in der Demo oder im Registrierungstest eingibst, bleibt im
            Speicher dieses Browser-Tabs. Wir erhalten diese Angaben nicht. Sie
            verschwinden, wenn du den Tab schliesst oder «Zurücksetzen» wählst.
          </p>
          <h2>Cookies und Auswertung</h2>
          <p>
            Diese Testwebsite setzt keine eigenen Cookies und verwendet keine
            Analysedienste.
          </p>
          <h2>Hosting</h2>
          <p>
            Die Testwebsite läuft beim Anbieter Render am Standort Frankfurt.
            Beim Aufruf fallen technisch nötige Protokolldaten an, zum Beispiel
            IP-Adresse, Zeitpunkt und aufgerufene Seite.
          </p>
          <h2>Kontakt per E-Mail oder Telefon</h2>
          <p>
            Wenn du uns schreibst oder anrufst, verwenden wir deine Angaben, um
            dein Anliegen zu beantworten.
          </p>
        </div>
      </section>
    </>
  );
}
