import { cookies } from "next/headers";
import { sessionCookieName } from "../config.mjs";
import { customerKnowledgeSchema, emptyKnowledge } from "../customer-knowledge";
import { db } from "../db";
import { PolicyError } from "../policy-error";
import {
  multiTenant,
  OPERATOR_ORG,
  runAsSystem,
  runAsTenant,
  type Tenant,
} from "./context";
import { openSecret, sha256 } from "./crypto";
import { loadLimits } from "./limits-store";
import { companyProfileSchema, emptyProfile } from "./profile";

/** Firma mit Profil und eigenen Zugangsdaten. null, wenn sie fehlt oder gesperrt ist. */
export async function loadTenant(id: string, anyStatus = false): Promise<Tenant | null> {
  return runAsSystem(async () => {
    const org = await db.studioOrganization.findUnique({ where: { id } });
    if (!org || (org.status !== "ACTIVE" && !anyStatus)) return null;
    const rows = await db.organizationIntegration.findMany({
      where: { organizationId: id },
    });
    const [mail, limits] = await Promise.all([
      db.mailSender.findUnique({
        where: { organizationId: id },
        select: { address: true, transport: true, host: true, port: true, status: true, paused: true },
      }),
      loadLimits(),
    ]);
    return {
      confirmed: Boolean(org.confirmedAt),
      subscription: { state: org.subscription, trialEndsAt: org.trialEndsAt, endsAt: org.endsAt },
      limits,
      mail,
      organizationId: org.id,
      name: org.name,
      plan: org.plan,
      knowledge: customerKnowledgeSchema.safeParse(org.knowledge).data ?? emptyKnowledge,
      profile: companyProfileSchema.safeParse(org.profile).data ?? emptyProfile,
      integrations: Object.fromEntries(
        rows.map((row) => [
          row.provider,
          JSON.parse(openSecret(row.encrypted, `integration:${id}:${row.provider}`)),
        ]),
      ),
    };
  });
}
async function sessionTenant(): Promise<Tenant | null> {
  const token = (await cookies()).get(sessionCookieName())?.value;
  if (!token) return null;
  const session = await runAsSystem(() =>
    db.session.findUnique({
      where: { id: sha256(token) },
      include: { user: { select: { active: true, role: true, organizationId: true } } },
    }),
  );
  if (!session || session.expiresAt < new Date() || !session.user.active) return null;
  // The company always comes from the account, never from the request.
  const tenant = await loadTenant(session.user.organizationId);
  return tenant && { ...tenant, role: session.user.role };
}
/** Führt eine Anfrage in der Firma der angemeldeten Person aus. */
export async function inSession<T>(work: () => Promise<T>): Promise<T> {
  if (!multiTenant()) return work();
  const tenant = await sessionTenant();
  return tenant ? runAsTenant(tenant, work) : runAsSystem(work);
}
/** Öffentliche Links und Rückrufe: Firma über den gespeicherten Datensatz bestimmen. */
export async function inOwner<T>(
  lookup: () => Promise<{ organizationId: string } | null>,
  work: () => Promise<T>,
): Promise<T> {
  if (!multiTenant()) return work();
  const owner = await runAsSystem(lookup);
  const tenant = owner && (await loadTenant(owner.organizationId));
  if (!tenant) throw new PolicyError("Nicht verfügbar.", 404);
  return runAsTenant(tenant, work);
}
export const asOperator = <T>(work: () => Promise<T>) =>
  inOwner(async () => ({ organizationId: OPERATOR_ORG }), work);
/** Hintergrundarbeit nacheinander für jede aktive Firma. Ein Fehler stoppt die anderen nicht. */
export async function forEachTenant(work: () => Promise<unknown>) {
  if (!multiTenant()) return void (await work());
  const orgs = await runAsSystem(() =>
    db.studioOrganization.findMany({ where: { status: "ACTIVE" }, select: { id: true } }),
  );
  let failed = 0;
  for (const { id } of orgs) {
    const tenant = await loadTenant(id);
    if (!tenant) continue;
    try {
      await runAsTenant(tenant, work);
    } catch {
      failed++;
    }
  }
  if (failed) throw new Error(`${failed} Firmen nicht verarbeitet.`);
}
