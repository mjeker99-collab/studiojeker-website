import Link from "next/link";
import { redirect } from "next/navigation";
import { productSiteOnly } from "@/lib/product/site.mjs";
import { multiTenant } from "@/lib/tenancy/mode.mjs";
import { page, PageHead } from "../parts";

export const metadata = page(
  "Login",
  "Anmeldung zu StudioONE und Vorschau des Kundenbereichs.",
  "/produkt/login",
);
export const dynamic = "force-dynamic";
export default function Login() {
  if (multiTenant()) redirect("/anmelden");
  return (
    <>
      <PageHead
        title="Login"
        text="Kundenkonten gibt es ab dem Pilotbetrieb. Bis dahin kannst du den Kundenbereich ohne Anmeldung ansehen."
      />
      <section className="ps-section ps-tight">
        <div className="ps-wrap ps-narrow">
          <div className="ps-actions">
            <Link className="ps-button" href="/produkt/kundenbereich">
              Kundenbereich ansehen
            </Link>
            <Link className="ps-textlink" href="/produkt/registrierung">
              Registrierung testen
            </Link>
          </div>
          {!productSiteOnly() && (
            <p className="ps-note">
              Du arbeitest bei Studiojeker?{" "}
              {/* Vollständiges Laden: Die Anwendung verwendet eigene Stile. */}
              {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
              <a href="/">Zur internen Anmeldung</a>
            </p>
          )}
        </div>
      </section>
    </>
  );
}
