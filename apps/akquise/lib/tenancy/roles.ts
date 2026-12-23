import type { UserRole } from "@prisma/client";
import { isolatedTestEnvironment } from "../config.mjs";
import { PolicyError } from "../policy-error";
import { currentTenant, isOperator, multiTenant } from "./context";

export const roleLabels: Record<UserRole, string> = {
  PLATFORM_ADMIN: "Plattform-Administration",
  ORG_ADMIN: "Firmen-Administration",
  MEMBER: "Mitarbeit",
};
export const isAdmin = (role?: UserRole) =>
  role === "ORG_ADMIN" || role === "PLATFORM_ADMIN";

/** Fest mit Studiojeker verbundene Bereiche: Sanity, Masterliste, Leadrecherche, SMTP-Test, ChatGPT-Zugang. */
const operatorOnly = [
  /^site-cms(\/|$)/,
  /^cms(\/|$)/,
  /^contacts\/sheets$/,
  /^lead-research(\/|$)/,
  /^integrations\/gpt(\/|$)/,
  /^smtp\/test$/,
  /^mail-review\/test$/,
  /^customers\/masterlist$/,
  /^hub\/newsletter\/import$/,
];
/** Wirkt nach aussen oder ändert Zugänge der ganzen Firma. */
const adminOnly = [
  /^send$/,
  // Pausieren und Stoppen darf jede Person; Auslösen nur die Administration.
  /^mail-schedule\/(start|settings|enqueue|resolve)$/,
  /^mail-review\/approve-and-(plan|enqueue|start|send)$/,
  /^social\/(connect\/|disconnect$|linkedin\/organization$)/,
  /^websites\/[^/]+\/(publish|unpublish)$/,
  /^hub\/newsletter-send\//,
  /^library\/brand$/,
];
/** Testumgebung: nichts verlässt das System, nichts wird öffentlich. */
const outward = [
  /^websites\/[^/]+\/publish$/,
  /^hub\/newsletter-video$/,
  /^social\/connect\//,
  /^drive\/connect$/,
];
export function authorizeRoute(method: string, route: string) {
  if (!multiTenant()) return;
  if (operatorOnly.some((r) => r.test(route)) && !isOperator())
    throw new PolicyError("Diese Funktion ist für deine Firma nicht verfügbar.", 403);
  if (
    method !== "GET" &&
    adminOnly.some((r) => r.test(route)) &&
    !isAdmin(currentTenant()?.role)
  )
    throw new PolicyError(
      "Das darf nur die Firmen-Administration. Bitte sie, diesen Schritt auszuführen.",
      403,
    );
  if (method !== "GET" && isolatedTestEnvironment() && outward.some((r) => r.test(route)))
    throw new PolicyError("In der Testumgebung wird nichts veröffentlicht oder verbunden.", 403);
}
