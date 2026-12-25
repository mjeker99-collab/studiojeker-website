import { z } from "zod";
import { createSession } from "../auth";
import { isolatedTestEnvironment, pilotProof } from "../config.mjs";
import { db } from "../db";
import { PolicyError } from "../policy-error";
import { multiTenant, OPERATOR_ORG, runAsSystem } from "./context";
import { demoOrganizationIds } from "./demo-data";
import { roleLabels } from "./roles";

/**
 * Anmeldung per Knopfdruck, ausschliesslich in der isolierten Testumgebung und
 * nur für die mitgelieferten erfundenen Personen. In jeder anderen Umgebung 404.
 */
function assertSandbox() {
  if (!multiTenant() || !isolatedTestEnvironment())
    throw new PolicyError("Nicht gefunden.", 404);
}
/** Hinweis für jede Seite der Testumgebung. null ausserhalb. */
export const testNotice = () =>
  multiTenant() && (isolatedTestEnvironment() || pilotProof())
    ? { since: process.env.TEST_DATA_SINCE || null, pilot: pilotProof() }
    : null;
const where = {
  // Never the operator: password-free sign-in exists for invented companies only.
  organizationId: { in: demoOrganizationIds.filter((id) => id.startsWith("test_") && id !== OPERATOR_ORG) },
  email: { endsWith: ".example" },
  active: true,
};
export async function demoPeople() {
  assertSandbox();
  return runAsSystem(async () => {
    const users = await db.user.findMany({
      where,
      orderBy: [{ organizationId: "asc" }, { role: "asc" }],
      select: { id: true, name: true, role: true, organizationId: true },
    });
    const orgs = await db.studioOrganization.findMany({
      where: { id: { in: demoOrganizationIds } },
      select: { id: true, name: true },
    });
    return {
      test: testNotice(),
      people: users.map((u) => ({
        id: u.id,
        name: u.name,
        role: roleLabels[u.role],
        company: orgs.find((o) => o.id === u.organizationId)?.name ?? "",
      })),
    };
  });
}
export async function demoLogin(raw: unknown, userAgent: string) {
  assertSandbox();
  const { id } = z.object({ id: z.string().min(1).max(60) }).strict().parse(raw);
  return runAsSystem(() =>
    db.$transaction(async (tx) => {
      const user = await tx.user.findFirst({ where: { ...where, id } });
      if (!user) throw new PolicyError("Testperson nicht gefunden.", 404);
      return createSession(tx, user, userAgent);
    }),
  );
}
