import { db } from "@/lib/db";
import { multiTenant, runAsSystem } from "@/lib/tenancy/context";
import { assertSeparation } from "@/lib/tenancy/guard";
import { deployIdentity } from "@/lib/deploy-identity";
export const dynamic = "force-dynamic";
export const GET = () => (multiTenant() ? runAsSystem(check) : check());
async function check() {
  const deploy = deployIdentity();
  try {
    await db.$queryRaw`SELECT "lastWriteAccessAt" FROM "GptIntegration" LIMIT 0`;
    await db.$queryRaw`SELECT "entityId" FROM "GptWriteGrant" LIMIT 0`;
    await db.$queryRaw`SELECT "key" FROM "GptIdempotency" LIMIT 0`;
    await db.$queryRaw`SELECT "revision" FROM "ProjectDraft" LIMIT 0`;
    await db.$queryRaw`SELECT "mode" FROM "Delivery" LIMIT 0`;
    await db.$queryRaw`SELECT "version", "workspace", "archivedAt" FROM "MarketingContent" LIMIT 0`;
    await db.$queryRaw`SELECT "planningRevision" FROM "Draft" LIMIT 0`;
    await db.$queryRaw`SELECT "status" FROM "StudioJob" LIMIT 0`;
    await db.$queryRaw`SELECT "revision", "folderId", "deletedAt" FROM "LibraryItem" LIMIT 0`;
    await db.$queryRaw`SELECT "parentId", "revision", "deletedAt" FROM "LibraryFolder" LIMIT 0`;
    await db.$queryRaw`SELECT "brandRevision" FROM "StudioOrganization" LIMIT 0`;
    await db.$queryRaw`SELECT "studioContext", "studioContextRevision" FROM "User" LIMIT 0`;
    if (multiTenant()) await assertSeparation();
    return Response.json(
      { status: "ready", deploy },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch {
    return Response.json(
      { status: "unavailable", deploy },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  }
}
