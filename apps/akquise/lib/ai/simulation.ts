// Nur Designvorschau: Antworten ohne KI-Anbieter, immer als Simulation gekennzeichnet.
import sharp from "sharp";
import { isolatedTestEnvironment } from "../config.mjs";

export const designPreview = () =>
  process.env.STUDIOONE_DESIGN_PREVIEW === "true" && isolatedTestEnvironment();

export async function simulatedRequest(path: string, body: BodyInit) {
  if (path === "images/edits" && body instanceof FormData) {
    // A plain filter on the chosen picture, labelled as simulated.
    const file = [...body.values()].find((v): v is File => typeof v !== "string")!;
    const prompt = String(body.get("prompt") || "");
    let image = sharp(Buffer.from(await file.arrayBuffer())).resize(1200, 760, { fit: "cover" });
    if (/Ausschnitt/i.test(prompt)) image = sharp(await image.toBuffer()).extract({ left: 380, top: 200, width: 780, height: 494 }).resize(1200, 760, { fit: "cover" });
    else if (/wärmer/i.test(prompt)) image = image.tint("#e8c39a");
    else if (/dunkler/i.test(prompt)) image = image.modulate({ brightness: 0.7 });
    else image = image.modulate({ brightness: 1.15, saturation: 1.15 });
    const label = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="760"><rect x="24" y="704" width="150" height="36" rx="6" fill="#101519"/><text x="99" y="729" font-family="sans-serif" font-size="20" fill="#fff" text-anchor="middle">Simuliert</text></svg>`);
    const png = await sharp(await image.png().toBuffer()).composite([{ input: label }]).png().toBuffer();
    return { data: { data: [{ b64_json: png.toString("base64") }], usage: { simulated: true } }, requestId: null };
  }
  if (path !== "responses") {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024"><rect width="1024" height="1024" fill="#101519"/><circle cx="512" cy="420" r="200" fill="#00c5e8"/><text x="512" y="790" font-family="sans-serif" font-size="60" fill="#fff" text-anchor="middle">SIMULIERTES BILD</text></svg>`;
    const png = await sharp(Buffer.from(svg)).png().toBuffer();
    return { data: { data: [{ b64_json: png.toString("base64") }], usage: { simulated: true } }, requestId: null };
  }
  const request = JSON.parse(String(body)) as { input?: unknown; text?: { format?: { name?: string } } };
  const format = request.text?.format?.name;
  let text: string;
  if (format === "newsletter_edit")
    text = JSON.stringify({
      reply: "Simulierte Antwort der Vorschau: Betreff und Vorschautext wurden beispielhaft geändert. Es war keine KI beteiligt.",
      title: null,
      subject: "Simulierter Betreff: Ihr Betrieb im besten Licht",
      preheader: "Simulierter Vorschautext der Designvorschau.",
      changes: [],
      hideSections: [],
      showSections: [],
      suggestions: [{ target: "subject", text: "Simulierter Vorschlag: Zeigen Sie, was Sie können" }],
    });
  else if (format === "studio_posts") {
    const { briefing } = JSON.parse(String(request.input)) as {
      briefing: { count: number; channels: string[]; topic: string };
    };
    text = JSON.stringify({
      posts: Array.from({ length: briefing.count }, () => ({
        imageIdea: "Simulierte Bildidee",
        headline: "Simulierte Überschrift",
        hashtags: "#Beispiel",
        variants: briefing.channels.map((channel) => ({
          channel,
          text: `Simulierter Text: ${briefing.topic}`.slice(0, 12000),
          cta: "Mehr erfahren",
        })),
      })),
    });
  } else if (format) throw new Error("Dieser KI-Auftrag wird in der Designvorschau nicht simuliert.");
  else
    text = [
      "Simulierte Antwort der Vorschau, ohne KI.",
      "",
      "Vorschlag für den Beitrag:",
      "Gute Arbeit verdient es, gesehen zu werden. In 60 Sekunden zeigen wir, was Ihren Betrieb ausmacht: die Menschen, die Werkstatt und das fertige Ergebnis.",
      "",
      "Bildidee: Hände bei der Arbeit, Tageslicht, ruhiger Hintergrund.",
      "Aufruf: Vereinbaren Sie ein kurzes Gespräch.",
    ].join("\n");
  return {
    data: {
      status: "completed",
      usage: { simulated: true, input_tokens: 0, output_tokens: 0 },
      output: [{ type: "message", status: "completed", content: [{ type: "output_text", text }] }],
    },
    requestId: null,
  };
}
