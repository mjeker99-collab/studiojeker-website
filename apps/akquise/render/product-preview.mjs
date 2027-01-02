// Startet ausschliesslich die Produktwebsite: ohne Datenbank, Versand und Zeitgeber.
import { spawn } from "node:child_process";
import { assertProductPreview } from "../lib/product/site.mjs";

assertProductPreview();
const child = spawn(process.execPath, ["server.js"], {
  cwd: ".render/runtime",
  stdio: "inherit",
  env: { ...process.env, NODE_ENV: "production", HOSTNAME: "0.0.0.0" },
});
for (const signal of ["SIGINT", "SIGTERM"])
  process.on(signal, () => child.kill(signal));
child.on("exit", (code) => process.exit(code ?? 1));
