// Erste Finanzrolle vergeben oder entziehen. Danach geht das in StudioONE unter Stammdaten.
// Aufruf: npm run finance:access -- <E-Mail> <VIEWER|EDITOR|MANAGER|KEINE> [Firma]
import { z } from "zod";
import { db } from "../lib/db";
const [email, role, organizationId = "studiojeker"] = process.argv.slice(2);
try {
  const parsed = z.enum(["VIEWER", "EDITOR", "MANAGER", "KEINE"]).parse(role);
  const user = await db.user.findUnique({ where: { email: z.email().parse(email).toLowerCase() } });
  if (!user) throw new Error("Benutzer nicht gefunden.");
  await db.studioOrganization.findUniqueOrThrow({ where: { id: organizationId } });
  await db.$transaction(async (tx) => {
    if (parsed === "KEINE") await tx.financeAccess.deleteMany({ where: { userId: user.id, organizationId } });
    else await tx.financeAccess.upsert({ where: { userId: user.id }, create: { userId: user.id, organizationId, role: parsed }, update: { organizationId, role: parsed } });
    await tx.financeAudit.create({ data: { organizationId, userId: user.id, userName: "Administration (Kommandozeile)", action: "ACCESS_CHANGED", entity: "ACCESS", entityId: user.id, detail: { to: parsed === "KEINE" ? "" : parsed } } });
  });
  console.log(`Finanzzugriff für ${user.name}: ${parsed}`);
} catch (e) {
  console.error(e instanceof z.ZodError ? "Aufruf: npm run finance:access -- <E-Mail> <VIEWER|EDITOR|MANAGER|KEINE> [Firma]" : (e as Error).message);
  process.exitCode = 1;
} finally {
  await db.$disconnect();
}
