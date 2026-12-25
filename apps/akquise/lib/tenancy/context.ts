import { AsyncLocalStorage } from "node:async_hooks";
import type { UserRole } from "@prisma/client";
import { multiTenant, OPERATOR_ORG } from "./mode.mjs";
import type { CompanyProfile } from "./profile";
import type { CustomerKnowledge } from "../customer-knowledge";
import type { Limits } from "../product/limits";
export { multiTenant, OPERATOR_ORG };

/**
 * Firma der laufenden Anfrage. Wird ausschliesslich serverseitig aus der
 * Sitzung (oder einem geprüften öffentlichen Link) gesetzt, nie aus Angaben
 * des Browsers. Ohne gesetzte Firma verweigert die Datenbankschicht den Zugriff.
 */
export type Tenant = {
  organizationId: string;
  name: string;
  plan: string;
  knowledge: CustomerKnowledge;
  profile: CompanyProfile;
  /** Entschlüsselte firmeneigene Zugangsdaten je Anbieter. */
  integrations: Record<string, Record<string, string>>;
  role?: UserRole;
  /** E-Mail-Adresse der Registrierung bestätigt. Vorher keine KI und kein Versand. */
  confirmed: boolean;
  subscription: { state: string; trialEndsAt: Date | null; endsAt: Date | null };
  limits: Limits;
  /** Geprüfter eigener Absender. null = noch keiner eingerichtet. */
  mail: { address: string; transport: string; host: string; port: number; status: string; paused: boolean } | null;
};
type Scope = { tenant: Tenant } | { system: true };

// One instance per process, even when the bundler duplicates this module.
const shared = globalThis as unknown as {
  studioTenancy?: AsyncLocalStorage<Scope>;
};
const storage = (shared.studioTenancy ??= new AsyncLocalStorage<Scope>());

export class TenantError extends Error {}

export const scope = () => storage.getStore();
export const runAsTenant = <T>(tenant: Tenant, work: () => Promise<T>) =>
  storage.run({ tenant }, work);
/** Nur Konten, Sitzungen und Firmenliste. Kundeninhalte bleiben auch hier unsichtbar. */
export const runAsSystem = <T>(work: () => Promise<T>) =>
  storage.run({ system: true }, work);

export function currentTenant(): Tenant | null {
  const current = storage.getStore();
  return current && "tenant" in current ? current.tenant : null;
}
export function orgId(): string {
  if (!multiTenant()) return OPERATOR_ORG;
  const tenant = currentTenant();
  if (!tenant) throw new TenantError("Keine Firma für diese Anfrage gesetzt.");
  return tenant.organizationId;
}
/** Studiojeker als Betreiberin: behält eigene Vorlagen, Absenderin und Schnittstellen. */
export const isOperator = () => orgId() === OPERATOR_ORG;
export const companyName = () =>
  isOperator() ? "Studiojeker" : currentTenant()!.name;
/** Schutz vor Doppelversand gilt je Firma. Die Schlüssel von Studiojeker bleiben unverändert. */
export const productionDeliveryKey = (recipient: string) =>
  isOperator() ? `production:${recipient}` : `production:${orgId()}:${recipient}`;
export const suppressionKey = (email: string) => ({
  organizationId_email: { organizationId: orgId(), email },
});
