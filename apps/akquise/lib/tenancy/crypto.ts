import {
  createCipheriv,
  createDecipheriv,
  createHash,
  createHmac,
  randomBytes,
  timingSafeEqual,
} from "node:crypto";
import { PolicyError } from "../policy-error";

function key() {
  const value = process.env.ACCOUNT_ENCRYPTION_KEY || "";
  if (!/^[a-f0-9]{64}$/i.test(value))
    throw new PolicyError("Verschlüsselung ist auf dem Server nicht eingerichtet.", 503);
  return Buffer.from(value, "hex");
}
/** AES-256-GCM. Der Kontext bindet den Wert an Firma, Person und Zweck. */
export function sealSecret(value: string, context: string) {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key(), iv);
  cipher.setAAD(Buffer.from(context));
  const encrypted = Buffer.concat([cipher.update(value, "utf8"), cipher.final()]);
  return [iv, cipher.getAuthTag(), encrypted].map((b) => b.toString("base64url")).join(".");
}
export function openSecret(value: string, context: string) {
  const [iv, tag, encrypted] = value.split(".").map((v) => Buffer.from(v, "base64url"));
  const decipher = createDecipheriv("aes-256-gcm", key(), iv);
  decipher.setAAD(Buffer.from(context));
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(encrypted), decipher.final()]).toString("utf8");
}
export const sha256 = (value: string) =>
  createHash("sha256").update(value).digest("hex");

// Zeitbasierte Einmalcodes nach RFC 6238 (SHA-1, 30 Sekunden, 6 Stellen).
const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
export function newTotpSecret() {
  return [...randomBytes(32)].map((b) => alphabet[b & 31]).join("");
}
function base32(value: string) {
  let bits = 0,
    buffer = 0;
  const out: number[] = [];
  for (const char of value) {
    buffer = (buffer << 5) | alphabet.indexOf(char);
    bits += 5;
    if (bits >= 8) {
      bits -= 8;
      out.push((buffer >> bits) & 255);
      buffer &= (1 << bits) - 1;
    }
  }
  return Buffer.from(out);
}
export const totpStep = (now = Date.now()) => Math.floor(now / 30000);
export function totpCode(secret: string, step: number) {
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(step));
  const digest = createHmac("sha1", base32(secret)).update(counter).digest();
  const offset = digest[19] & 15;
  return String((digest.readUInt32BE(offset) & 0x7fffffff) % 1_000_000).padStart(6, "0");
}
/** Passender Zeitschritt oder null. Bereits benutzte Schritte gelten nicht mehr. */
export function verifyTotp(secret: string, code: string, lastStep: number | null, now = Date.now()) {
  if (!/^\d{6}$/.test(code)) return null;
  const current = totpStep(now);
  for (const step of [current, current - 1, current + 1])
    if (
      (lastStep === null || step > lastStep) &&
      timingSafeEqual(Buffer.from(totpCode(secret, step)), Buffer.from(code))
    )
      return step;
  return null;
}
