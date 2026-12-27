/**
 * Writes the Turnstile secret into the static export (deployment only).
 * Fails when a key is missing or is one of Cloudflare's public test keys.
 */
import { writeFileSync } from "node:fs";

const target = process.argv[2] ?? "out/api/turnstile.config.php";
const siteKey = process.env.TURNSTILE_SITE_KEY?.trim() ?? "";
const secret = process.env.TURNSTILE_SECRET_KEY?.trim() ?? "";
const hostnames = (process.env.TURNSTILE_HOSTNAMES ?? "")
  .split(",")
  .map((host) => host.trim())
  .filter(Boolean);

for (const [name, value] of [
  ["TURNSTILE_SITE_KEY", siteKey],
  ["TURNSTILE_SECRET_KEY", secret],
]) {
  // Real keys start with "0x"; test keys with "1x", "2x" or "3x".
  if (!/^0x[\w-]+$/.test(value)) {
    console.error(`::error::${name} is missing or not a real Turnstile key. The contact form would not work.`);
    process.exit(1);
  }
}
if (hostnames.length === 0 || hostnames.some((host) => !/^[a-z0-9.-]+$/.test(host))) {
  console.error("::error::TURNSTILE_HOSTNAMES is missing or invalid.");
  process.exit(1);
}

const list = hostnames.map((host) => `'${host}'`).join(", ");
writeFileSync(
  target,
  `<?php\ndeclare(strict_types=1);\n\nreturn [\n    'turnstile_secret' => '${secret}',\n    'turnstile_hostnames' => [${list}],\n];\n`,
);
console.log(`Captcha config written for ${hostnames.join(", ")}.`);
