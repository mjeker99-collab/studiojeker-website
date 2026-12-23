import { operator } from "@/lib/product/config";
import { page, PageHead } from "../parts";

export const metadata = page(
  "Kontakt",
  "Fragen zu StudioONE oder Interesse am Pilotbetrieb: Kontakt zur Studiojeker GmbH.",
  "/produkt/kontakt",
);
export default function Kontakt() {
  return (
    <>
      <PageHead
        title="Sprich mit uns"
        text="Fragen zu StudioONE oder Interesse am Pilotbetrieb? Melde dich direkt bei uns."
      />
      <section className="ps-section ps-tight">
        <div className="ps-wrap ps-split">
          <div>
            <h2>Schreib uns</h2>
            <p>
              Beschreibe kurz deinen Betrieb und was du mit StudioONE erreichen
              möchtest. Dein Mailprogramm öffnet sich mit einer leeren
              Nachricht.
            </p>
            <a
              className="ps-button"
              href={`mailto:${operator.email}?subject=${encodeURIComponent("Anfrage zu StudioONE")}`}
            >
              E-Mail schreiben
            </a>
          </div>
          <address>
            <strong>{operator.company}</strong>
            <span>{operator.street}</span>
            <span>{operator.place}</span>
            <a href={operator.phoneHref}>{operator.phone}</a>
            <a href={`mailto:${operator.email}`}>{operator.email}</a>
          </address>
        </div>
      </section>
    </>
  );
}
