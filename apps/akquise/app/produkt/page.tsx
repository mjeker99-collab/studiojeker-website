import Link from "next/link";
import { media, type FeatureKey } from "@/lib/product/config";
import {
  DemoCall,
  FeatureList,
  Film,
  page,
  PlanCards,
  StatusNote,
} from "./parts";

export const metadata = page(
  "Dein Marketing. Ein Ort.",
  "StudioONE ist der persönliche Marketingassistent für Schweizer KMU: Aufgabe formulieren, Vorschau prüfen, freigeben.",
  "/produkt",
);

const workflow = [
  ["Aufgabe formulieren", "Du schreibst in einem Satz, was du brauchst."],
  ["KI-Vorarbeit", "StudioONE bereitet Text, Bildidee und Empfänger vor."],
  [
    "Vorschau",
    "Du siehst das Ergebnis so, wie es ankommt, und änderst es direkt.",
  ],
  [
    "Freigabe",
    "Ohne dein Ja geht nichts hinaus. Jede Änderung braucht ein neues Ja.",
  ],
  ["Ausführung", "StudioONE erledigt den Rest und zeigt dir den Stand."],
];
const areas: FeatureKey[] = [
  "acquisition",
  "studio",
  "texts",
  "social",
  "newsletter",
  "website",
  "campaigns",
  "library",
  "calendar",
  "images",
  "video",
];

export default function Home() {
  return (
    <>
      <section className="ps-dark ps-hero">
        <div className="ps-wrap ps-hero-grid">
          <div>
            <h1>
              Weniger organisieren. <span>Mehr erreichen.</span>
            </h1>
            <p className="ps-lead">
              StudioONE ist dein persönlicher Marketingassistent. Er kennt dein
              Unternehmen, bereitet die Arbeit vor und wartet auf deine
              Freigabe.
            </p>
            <div className="ps-actions">
              <Link className="ps-button" href="/produkt/demo">
                Demo starten
              </Link>
              <Link className="ps-textlink" href="/produkt/preise">
                Preise ansehen
              </Link>
            </div>
          </div>
          <figure
            className="ps-app"
            aria-label="Beispielansicht einer Aufgabe in StudioONE"
          >
            <div className="ps-app-task">
              <small>Deine Aufgabe</small>
              <p>«Kündige unseren Tag der offenen Werkstatt an.»</p>
            </div>
            <ul>
              <li data-done="true">Firmenprofil und Ton berücksichtigt</li>
              <li data-done="true">Beitrag für drei Kanäle geschrieben</li>
              <li data-done="true">Termin vorgeschlagen: Dienstag, 09:00</li>
              <li>Wartet auf deine Freigabe</li>
            </ul>
            <div className="ps-app-post">
              <strong>Schau uns bei der Arbeit zu.</strong>
              <p>
                Am Samstag öffnen wir die Werkstatt. Du siehst, wie aus einem
                Eichenbrett ein Tisch wird.
              </p>
            </div>
            <figcaption>Beispielansicht mit fiktiver Firma</figcaption>
          </figure>
        </div>
      </section>

      <section className="ps-section">
        <div className="ps-wrap">
          <h2>Von der Aufgabe zum Ergebnis</h2>
          <ol className="ps-steps">
            {workflow.map(([title, text]) => (
              <li key={title}>
                <h3>{title}</h3>
                <p>{text}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      <section className="ps-section ps-grey">
        <div className="ps-wrap ps-split">
          <div>
            <h2>Ein Assistent, der dein Unternehmen kennt</h2>
            <p className="ps-lead">
              Du erklärst dein Angebot einmal. Danach arbeitet StudioONE mit
              deinem Profil weiter, statt jedes Mal bei null zu beginnen.
            </p>
          </div>
          <dl className="ps-profile">
            <div>
              <dt>Angebot</dt>
              <dd>Was du verkaufst und was dich unterscheidet</dd>
            </div>
            <div>
              <dt>Zielgruppen</dt>
              <dd>Wen du erreichen willst</dd>
            </div>
            <div>
              <dt>Ton</dt>
              <dd>Wie dein Betrieb spricht</dd>
            </div>
            <div>
              <dt>Auftritt</dt>
              <dd>Logo, Farben und Bilder</dd>
            </div>
          </dl>
        </div>
      </section>

      <section className="ps-section">
        <div className="ps-wrap">
          <h2>Deine Arbeitsbereiche</h2>
          <FeatureList keys={areas} />
          <StatusNote />
        </div>
      </section>

      <section className="ps-section ps-grey">
        <div className="ps-wrap ps-narrow">
          <h2>StudioONE in einer Minute</h2>
          <Film
            src={media.promo}
            title="Produktfilm"
            note="Der Produktfilm folgt (45 bis 60 Sekunden)."
          />
        </div>
      </section>

      <section className="ps-section">
        <div className="ps-wrap">
          <h2>Ein Abo, das zu deinem Betrieb passt</h2>
          <PlanCards />
          <p className="ps-note">
            Alle Preise exkl. MWST.{" "}
            <Link href="/produkt/preise">Abos im Detail vergleichen</Link>
          </p>
        </div>
      </section>
      <DemoCall />
    </>
  );
}
