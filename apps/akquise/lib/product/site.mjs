/** @typedef {Record<string, string | undefined>} Env */

/** Testumgebung, die nur die Produktwebsite ausliefert (ohne Anwendung und Datenbank).
 * @param {Env} env */
export const productSiteOnly = (env = process.env) =>
  env.PRODUCT_SITE_ONLY === "true";

/** Standardmässig aus: Die bestehende Installation bleibt unverändert.
 * @param {Env} env */
export const productSiteEnabled = (env = process.env) =>
  env.PRODUCT_SITE_ENABLED === "true" || productSiteOnly(env);

const credentials =
  /(DATABASE_URL$|^(SMTP|MAILCHIMP|GOOGLE|DRIVE|SANITY|OPENAI|ANTHROPIC|STUDIO_S3|META|LINKEDIN|SOCIAL|CHATGPT|STRIPE)_)/;

/** Die reine Produktwebsite darf keine Zugangsdaten der Anwendung erhalten.
 * @param {Env} env */
export function assertProductPreview(env = process.env) {
  if (!productSiteOnly(env))
    throw new Error("Produktvorschau benötigt PRODUCT_SITE_ONLY=true.");
  const found = Object.keys(env).filter(
    (key) => env[key] && credentials.test(key),
  );
  if (found.length)
    throw new Error(
      `Produktvorschau darf keine Zugangsdaten verbinden: ${found.join(", ")}`,
    );
}

/** Routen der Anwendung sind in der reinen Produktwebsite nicht erreichbar. */
export const productOnlyRedirects = [
  "/",
  "/testzugang",
  "/lead-research-preview",
  "/sites/:path*",
  "/v/:path*",
].map((source) => ({ source, destination: "/produkt", permanent: false }));
export const productOnlyRewrites = [
  {
    source: "/api/:path((?!health/live$).*)",
    destination: "/produkt/nicht-verfuegbar",
  },
];
