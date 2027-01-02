import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { operator } from "@/lib/product/config";
import { productSiteEnabled } from "@/lib/product/site.mjs";
import ProductNav from "./ProductNav";
import "./produkt.css";

// Schalter zur Laufzeit lesen; ohne Freigabe antwortet /produkt mit 404.
export const dynamic = "force-dynamic";

export function generateMetadata(): Metadata {
  return {
    metadataBase: new URL(
      process.env.APP_URL ||
        process.env.RENDER_EXTERNAL_URL ||
        "http://localhost:3100",
    ),
    title: { template: "%s | StudioONE", default: "StudioONE" },
    icons: { icon: "/brand/logo" },
    // Bis zur Freigabe des Verkaufsstarts nicht in Suchmaschinen.
    robots: { index: false, follow: false },
  };
}

export default function ProductLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  if (!productSiteEnabled()) notFound();
  return (
    <div className="ps">
      <a className="ps-skip" href="#inhalt">
        Zum Inhalt springen
      </a>
      <p className="ps-notice">
        Testwebsite: Registrierung und Zahlung sind noch nicht geöffnet.
      </p>
      <header className="ps-header">
        <div className="ps-wrap ps-header-row">
          <Link
            href="/produkt"
            className="ps-logo"
            aria-label="StudioONE, Startseite"
          >
            <Image
              src="/brand/logo"
              alt="StudioONE. Dein Marketing. Ein Ort."
              width={1280}
              height={593}
              priority
              unoptimized
            />
          </Link>
          <ProductNav />
        </div>
      </header>
      <main id="inhalt" tabIndex={-1}>
        {children}
      </main>
      <footer className="ps-footer">
        <div className="ps-wrap ps-footer-grid">
          <div>
            <p className="ps-footer-claim">Dein Marketing. Ein Ort.</p>
            <p>
              Ein Produkt der <a href={operator.website}>{operator.company}</a>
            </p>
          </div>
          <nav aria-label="Produkt">
            <Link href="/produkt/funktionen">Funktionen</Link>
            <Link href="/produkt/demo">Demo</Link>
            <Link href="/produkt/preise">Preise</Link>
          </nav>
          <nav aria-label="Unterstützung">
            <Link href="/produkt/hilfe">Hilfe und Support</Link>
            <Link href="/produkt/kontakt">Kontakt</Link>
            <Link href="/produkt/login">Login</Link>
          </nav>
          <nav aria-label="Rechtliches">
            <Link href="/produkt/impressum">Impressum</Link>
            <Link href="/produkt/datenschutz">Datenschutz</Link>
          </nav>
        </div>
      </footer>
    </div>
  );
}
