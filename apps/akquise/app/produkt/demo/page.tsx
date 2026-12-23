import { page, PageHead } from "../parts";
import Demo from "./Demo";

export const metadata = page(
  "Interaktive Demo",
  "Eine Marketingaufgabe von der Idee bis zur Freigabe durchspielen, ohne Anmeldung.",
  "/produkt/demo",
);
export default function DemoPage() {
  return (
    <>
      <PageHead
        title="Spiele eine Aufgabe durch"
        text="Die Demo arbeitet mit einer fiktiven Firma und vorbereiteten Texten. Es läuft keine KI, und nichts wird versendet."
      />
      <section className="ps-section ps-tight">
        <div className="ps-wrap">
          <Demo />
        </div>
      </section>
    </>
  );
}
