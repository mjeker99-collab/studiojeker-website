/**
 * Führt die bestehenden Integrationstests im Mandantenbetrieb aus: gleiche
 * Abläufe, aber Datenbankbenutzer ohne Sonderrechte und aktive Trennung.
 * Aufruf: STUDIOONE_MULTI_TENANT=true node --import tsx --import ./tests/tenancy/preload.ts <test>
 */
import childProcess from "node:child_process";
import { syncBuiltinESMExports } from "node:module";
import "../../lib/tenancy/context";
import { emptyKnowledge } from "../../lib/customer-knowledge";
import { emptyProfile } from "../../lib/tenancy/profile";

const original = childProcess.execFileSync;
childProcess.execFileSync = ((file: string, args: string[], options: object) => {
  const result = original(file, args, options);
  if (args?.includes("migrate") && args.includes("deploy"))
    original(
      process.execPath,
      ["node_modules/prisma/build/index.js", "db", "execute", "--file", "prisma/tenancy/activate.sql", "--schema", "prisma/schema.prisma"],
      { ...options, env: { ...process.env, NODE_TEST_CONTEXT: undefined } },
    );
  return result;
}) as typeof original;
syncBuiltinESMExports();

const operator = {
  tenant: {
    organizationId: "studiojeker",
    name: "Studiojeker",
    plan: "pro",
    knowledge: emptyKnowledge,
    profile: emptyProfile,
    integrations: {},
  },
};
// Test-only default company: these suites call services without a request.
const shared = globalThis as unknown as {
  studioTenancy: { getStore(): unknown };
};
const getStore = shared.studioTenancy.getStore.bind(shared.studioTenancy);
shared.studioTenancy.getStore = () => getStore() ?? operator;
