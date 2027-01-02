import { z } from "zod";
import { db } from "./db";
import { cleanFavorites } from "./v1-navigation";

/**
 * Persönliche V1-Einstellungen, pro Benutzer in der Datenbank gespeichert.
 * `favorites: null` heisst «noch nie gespeichert» (Standardfavoriten zeigen);
 * eine leere Liste bleibt leer.
 */
type Stored = { favorites?: unknown; favoritesAt?: unknown };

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

/**
 * Speichert die Favoriten. `at` ist der Zeitpunkt der Änderung im Browser:
 * Eine ältere Änderung, die später ankommt, überschreibt keine neuere
 * (eine einzige, atomare Anweisung).
 */
export async function saveUserPreferences(userId: string, raw: unknown) {
  const input = z
    .object({
      favorites: z.array(z.string().max(60)).max(40),
      at: z.number().int().positive().optional(),
    })
    .strict()
    .parse(raw);
  const favorites = cleanFavorites(input.favorites) ?? [];
  const now = Date.now();
  // Vorgehende Geräteuhren begrenzen, damit sie andere Geräte nicht blockieren.
  const at = Math.min(input.at ?? now, now + 60_000);
  await db.$executeRaw`
    UPDATE "User"
    SET "uiPreferences" = COALESCE("uiPreferences", '{}'::jsonb)
      || jsonb_build_object('favorites', ${JSON.stringify(favorites)}::jsonb, 'favoritesAt', ${at}::bigint)
    WHERE "id" = ${userId}
      AND COALESCE(("uiPreferences"->>'favoritesAt')::bigint, 0) <= ${at}::bigint`;
  return userPreferences(userId);
}
