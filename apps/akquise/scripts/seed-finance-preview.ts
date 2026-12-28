// Nur Testversion: erfundene Personen und Firmen.
import { randomBytes } from "node:crypto";
import { hashPassword } from "../lib/auth";
import { db } from "../lib/db";
import { seedFinance } from "./seed-finance";
if (process.env.STUDIOONE_FINANCE_PREVIEW !== "true") throw new Error("Nur in der isolierten Testversion.");
await db.studioOrganization.upsert({ where: { id: "studiojeker" }, create: { id: "studiojeker", name: "Studiojeker Testfirma", brand: {} }, update: {} });
await db.studioOrganization.create({ data: { id: "andere-testfirma", name: "Andere Testfirma", brand: {} } });
let manager = "";
for (const [key, name, organizationId, role] of [
  ["leitung", "Lea Leitung", "studiojeker", "MANAGER"], ["bearbeitung", "Ben Bearbeitung", "studiojeker", "EDITOR"], ["lesen", "Lina Lesen", "studiojeker", "VIEWER"],
  ["ohne", "Otto Ohnezugriff", "", ""], ["andere", "Anja Andersfirma", "andere-testfirma", "MANAGER"],
] as const) {
  const user = await db.user.create({ data: { name, email: `${key}@testversion.internal`, passwordHash: hashPassword(randomBytes(24).toString("base64url")) } });
  if (role) await db.financeAccess.create({ data: { userId: user.id, organizationId, role } });
  manager ||= user.id;
}
await db.customer.create({ data: { name: "Kunde der anderen Testfirma", organizationId: "andere-testfirma" } });
await seedFinance(manager);
console.log("Beispieldaten der Finanz-Testversion bereit.");
await db.$disconnect();
