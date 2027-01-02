import { operator } from "@/lib/product/config";
import { page, PageHead } from "../parts";

export const metadata = page(
  "Impressum",
  "Impressum von StudioONE, einem Produkt der Studiojeker GmbH.",
  "/produkt/impressum",
);
export default function Impressum() {
  return (
    <>
      <PageHead
        title="Impressum"
        text="Betreiberin und Rechnungsstellerin von StudioONE"
      />
      <section className="ps-section ps-tight">
        <div className="ps-wrap ps-narrow">
          <address>
            <strong>{operator.company}</strong>
            <span>{operator.street}</span>
            <span>{operator.place}</span>
            <span>{operator.country}</span>
            <a href={operator.phoneHref}>{operator.phone}</a>
            <a href={`mailto:${operator.email}`}>{operator.email}</a>
          </address>
        </div>
      </section>
    </>
  );
}
