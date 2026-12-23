import { page, PageHead } from "../parts";
import Account from "./Account";

export const metadata = page(
  "Kundenbereich",
  "Vorschau des StudioONE-Kundenbereichs mit Abo, Benutzern und KI-Guthaben.",
  "/produkt/kundenbereich",
);
export default function Kundenbereich() {
  return (
    <>
      <PageHead
        title="Kundenbereich"
        text="Vorschau mit Beispieldaten. Hast du die Registrierung getestet, siehst du hier dein gewähltes Abo."
      />
      <section className="ps-section ps-tight">
        <div className="ps-wrap">
          <Account />
        </div>
      </section>
    </>
  );
}
