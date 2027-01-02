import Link from "next/link";
import { media, operator } from "@/lib/product/config";
import { Film, page, PageHead } from "../parts";

export const metadata = page(
  "Hilfe und Support",
  "Antworten zu StudioONE: Freigabe, KI-Guthaben, Daten und Einrichtung.",
  "/produkt/hilfe",
);
const questions: [string, string][] = [
  [
    "Brauche ich Marketingkenntnisse?",
    "Nein. Du beschreibst die Aufgabe in deinen Worten. StudioONE bereitet sie vor und fragt nach, wenn etwas fehlt.",
  ],
  [
    "Kann StudioONE etwas ohne mich verschicken?",
    "Nein. Vor jedem Versand und jeder Veröffentlichung siehst du eine Vorschau und gibst sie frei. Änderst du danach etwas, braucht es eine neue Freigabe.",
  ],
  [
    "Was passiert, wenn mein KI-Guthaben aufgebraucht ist?",
    "Geplant ist: Neue KI-Aufträge pausieren, deine Entwürfe bleiben bearbeitbar. Zusatzguthaben kaufst du nur, wenn du das willst.",
  ],
  [
    "Kann ich mich heute schon anmelden?",
    "Noch nicht. Zuerst läuft ein Pilotbetrieb mit ausgewählten Betrieben. Den Ablauf der Registrierung kannst du hier bereits testen.",
  ],
  [
    "Wer steht hinter StudioONE?",
    "Die Studiojeker GmbH entwickelt und betreibt StudioONE und stellt die Rechnungen aus.",
  ],
];
export default function Hilfe() {
  return (
    <>
      <PageHead
        title="Hilfe und Support"
        text="Kurze Antworten auf die häufigsten Fragen. Für alles andere sind wir direkt erreichbar."
      />
      <section className="ps-section ps-tight">
        <div className="ps-wrap ps-narrow">
          <h2>Fragen und Antworten</h2>
          <div className="ps-faq">
            {questions.map(([question, answer]) => (
              <details key={question}>
                <summary>{question}</summary>
                <p>{answer}</p>
              </details>
            ))}
          </div>
        </div>
      </section>
      <section className="ps-section ps-grey">
        <div className="ps-wrap">
          <h2>Erklärvideos</h2>
          <div className="ps-films">
            {media.tutorials.map((film) => (
              <Film
                key={film.title}
                src={film.src}
                title={film.title}
                note="Video folgt"
              />
            ))}
          </div>
        </div>
      </section>
      <section className="ps-section">
        <div className="ps-wrap ps-narrow">
          <h2>Frage nicht beantwortet?</h2>
          <p>
            Schreib uns an{" "}
            <a href={`mailto:${operator.email}`}>{operator.email}</a> oder ruf
            an: <a href={operator.phoneHref}>{operator.phone}</a>.
          </p>
          <Link className="ps-button" href="/produkt/kontakt">
            Zum Kontakt
          </Link>
        </div>
      </section>
    </>
  );
}
