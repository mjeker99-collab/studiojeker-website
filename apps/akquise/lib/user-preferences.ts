import { z } from "zod";
import { db } from "./db";
import { cleanFavorites } from "./v1-navigation";

/**
 * Persönliche V1-Einstellungen, pro Benutzer in der Datenbank gespeichert.
 * `favorites: null` heisst «noch nie gespeichert» (Standardfavoriten zeigen);
 * eine leere Liste bleibt leer.
 */
type Stored = { favorites?: unknown };

function read(value: unknown): Stored {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Stored)
    : {};
}

export async function userPreferences(userId: string) {
  const user = await db.user.findUnique({
    where: { id: userId },
    select: { uiPreferences: true },
  });
  return { favorites: cleanFavorites(read(user?.uiPreferences).favorites) };
}

export async function saveUserPreferences(userId: string, raw: unknown) {
  const input = z
    .object({ favorites: z.array(z.string().max(60)).max(40) })
    .strict()
    .parse(raw);
  const favorites = cleanFavorites(input.favorites) ?? [];
  const user = await db.user.findUnique({
    where: { id: userId },
    select: { uiPreferences: true },
  });
  await db.user.update({
    where: { id: userId },
    data: { uiPreferences: { ...read(user?.uiPreferences), favorites } },
  });
  return { favorites };
}
