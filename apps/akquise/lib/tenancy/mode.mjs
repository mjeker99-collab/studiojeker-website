/** Bestehende Installation; alle bisherigen Daten gehören zu dieser Firma. */
export const OPERATOR_ORG = "studiojeker";
/**
 * Standardmässig aus: Die Anwendung verhält sich exakt wie bisher.
 * @param {Record<string, string | undefined>} env
 */
export const multiTenant = (env = process.env) =>
  env.STUDIOONE_MULTI_TENANT === "true";
