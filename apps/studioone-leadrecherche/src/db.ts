import { PrismaClient } from "@prisma/client";

let client: PrismaClient | null = null;

export function db(): PrismaClient {
  if (!client) client = new PrismaClient();
  return client;
}

export async function closeDb(): Promise<void> {
  if (client) await client.$disconnect();
  client = null;
}

export type Db = PrismaClient;
