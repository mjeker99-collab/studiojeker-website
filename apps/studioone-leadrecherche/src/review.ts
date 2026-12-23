// Prüffälle: unsichere Firmenübereinstimmungen werden nie automatisch
// zusammengeführt, sondern in der Oberfläche entschieden.
import type { Db } from "./db.js";
import { storeKeys } from "./dedupe.js";

export async function openReviewCases(prisma: Db, take = 50) {
  const cases = await prisma.reviewCase.findMany({ where: { status: "OPEN" }, orderBy: { createdAt: "asc" }, take });
  const companies = await prisma.company.findMany({ where: { id: { in: cases.map((c) => c.companyId) } } });
  const byId = new Map(companies.map((c) => [c.id, c]));
  return cases.map((c) => {
    const company = byId.get(c.companyId);
    return {
      id: c.id,
      candidate: c.candidate,
      place: company ? `${company.zip} ${company.locality}`.trim() : "",
      sourceUrl: company?.sourceUrl ?? "",
      matched: c.matched,
      matchedFrom: c.matchedFrom,
      score: c.score,
      createdAt: c.createdAt.toISOString(),
    };
  });
}

export type ReviewDecision = "NEW" | "DUPLICATE";

export async function resolveReviewCase(prisma: Db, id: string, decision: ReviewDecision): Promise<boolean> {
  const found = await prisma.reviewCase.findUnique({ where: { id } });
  if (!found || found.status !== "OPEN") return false;
  await prisma.$transaction(async (tx) => {
    await tx.reviewCase.update({ where: { id }, data: { status: decision, resolvedAt: new Date() } });
    if (decision === "NEW") {
      // Freigegeben: zurück in den Vorrat, beim nächsten Durchgang ohne erneuten Ähnlichkeitsprüffall.
      await tx.company.update({ where: { id: found.companyId }, data: { status: "POOL", reviewApproved: true, statusReason: "Prüffall: als neues Unternehmen freigegeben." } });
    } else {
      await tx.company.update({ where: { id: found.companyId }, data: { status: "DUPLICATE", statusReason: `Prüffall: Dublette von «${found.matched}».` } });
    }
  });
  if (decision === "DUPLICATE") await storeKeys(prisma, [{ organisation: found.candidate }], "REVIEW", `Prüffall: gleiche Firma wie ${found.matched}`);
  return true;
}
