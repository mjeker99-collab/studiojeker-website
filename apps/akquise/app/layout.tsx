import type { Metadata } from "next";
export const dynamic = "force-dynamic";
import localFont from "next/font/local";
import "./globals.css";
import "./studioone-theme.css";

// Manrope (SIL OFL 1.1, app/fonts/OFL-Manrope.txt), served from this app only.
const manrope = localFont({
  src: [
    { path: "./fonts/manrope-latin-400-normal.woff2", weight: "400", style: "normal" },
    { path: "./fonts/manrope-latin-500-normal.woff2", weight: "500", style: "normal" },
    { path: "./fonts/manrope-latin-600-normal.woff2", weight: "600", style: "normal" },
  ],
  variable: "--font-manrope",
  display: "swap",
});
// Further Latin letters (for example ğ, š, ł in names). Loaded only when a page needs them.
const manropeExt = localFont({
  src: [
    { path: "./fonts/manrope-latin-ext-400-normal.woff2", weight: "400", style: "normal" },
    { path: "./fonts/manrope-latin-ext-500-normal.woff2", weight: "500", style: "normal" },
    { path: "./fonts/manrope-latin-ext-600-normal.woff2", weight: "600", style: "normal" },
  ],
  variable: "--font-manrope-ext",
  display: "swap",
  preload: false,
  adjustFontFallback: false,
});
export const metadata: Metadata = {
  title: "StudioONE",
  description:
    "Gemeinsame Planung für Akquise, Social Marketing und Newsletter mit manueller Freigabe",
  robots: { index: false, follow: false },
};
export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="de-CH" className={`${manrope.variable} ${manropeExt.variable}`}>
      <body>
        <p
          role="note"
          style={{ margin: 0, padding: "8px 16px", background: "#fff6dd", color: "#5c4100", fontSize: 14, textAlign: "center" }}
        >
          StudioONE V1 Testversion · erfundene Daten · KI und Versand simuliert. Beginnt bei jedem Neustart neu
          {process.env.TEST_DATA_SINCE
            ? `, zuletzt ${new Date(process.env.TEST_DATA_SINCE).toLocaleString("de-CH", { timeZone: "Europe/Zurich", day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" })}`
            : ""}
          .
        </p>{children}</body>
    </html>
  );
}
