/**
 * Nachgebildete Aussenwelt für die Generalprobe. Wird mit «--import» in den
 * Server geladen. Nur die Gegenstellen sind Ersatz: Der Mailserver spricht
 * echtes SMTP über TLS, die KI-Antwort hat das Format des Anbieters.
 */
import dns from "node:dns/promises";
import { syncBuiltinESMExports } from "node:module";
import tls from "node:tls";

if (process.env.PILOT_FAKE_PROVIDERS === "true") {
  const mailHost = "mail.pilot-probe.ch";
  const publicAddress = "93.184.216.34";
  const lookup = dns.lookup;
  dns.lookup = async (host, options) =>
    host === mailHost ? { address: publicAddress, family: 4 } : lookup(host, options);
  const connect = tls.connect;
  tls.connect = (...args) => {
    if (args[0]?.host === publicAddress)
      args[0] = { ...args[0], host: "127.0.0.1", port: Number(process.env.PILOT_FAKE_SMTP_PORT) };
    return connect(...args);
  };
  syncBuiltinESMExports();

  const real = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    if (!String(url).startsWith("https://api.anthropic.com/")) return real(url, init);
    const request = JSON.parse(init.body);
    await real(`http://127.0.0.1:${process.env.PILOT_FAKE_REPORT_PORT}/ai`, { method: "POST", body: init.body });
    const input = request.messages.at(-1).content.map((c) => c.text ?? "").join("");
    if (input.includes("Anbieter lehnt ab")) return new Response("{}", { status: 400 });
    let text = "Antwort des Anbieters.";
    if (request.output_config) {
      const { facts } = JSON.parse(input);
      text = JSON.stringify({
        leads: [], note: "",
        mails: facts.map((f) => ({ id: f.id, version: f.version, subject: "Vorschlag der KI", body: f.body.replace("\n", "\n\nDiesen Satz hat die KI geschrieben.\n") })),
      });
    }
    return Response.json({
      id: "probe", type: "message", role: "assistant", stop_reason: "end_turn",
      content: [{ type: "text", text }], usage: { input_tokens: 5000, output_tokens: 500 },
    });
  };
}
