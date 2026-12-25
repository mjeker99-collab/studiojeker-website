import { db } from "../db";
import { defaultLimits, limitsSchema, type Limits } from "../product/limits";

/** Im Systemkontext aufrufen. Unlesbare Werte fallen auf die Startwerte zurück. */
export async function loadLimits(): Promise<Limits> {
  const row = await db.platformSetting.findUnique({ where: { id: "limits" } });
  return row ? (limitsSchema.safeParse(row.value).data ?? defaultLimits) : defaultLimits;
}
