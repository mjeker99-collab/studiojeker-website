// Everyday names for newsletter template slots. Template region IDs stay
// unchanged in stored data; only the labels shown to users are translated.
const regions: Record<string, string> = {
  Ausgabe: "Kopfzeile",
  Hero: "Titelbereich",
  Einleitung: "Einleitung",
  Hauptartikel: "Hauptartikel",
  Kompetenzen: "Kompetenzen",
  Kontakt: "Kontakt",
  promo_date: "Aktion · Datum",
  promo_title: "Aktion · Titel",
  promo_offer: "Aktion · Angebot",
  promo_body: "Aktion · Text",
  promo_packages: "Aktion · Pakete",
  promo_terms: "Aktion · Bedingungen",
  promo_cta: "Aktion · Knopf",
  promo_image: "Aktion · Bild",
};

export function regionLabel(region: string): string {
  if (regions[region]) return regions[region];
  if (region.startsWith("promo_")) return "Aktion · " + region.slice(6).replace(/_/g, " ");
  return region;
}

export function slotKindLabel(slot: { key: string; kind: string }): string {
  if (slot.kind === "text") return "Text";
  if (slot.kind === "image") return "Bild";
  if (slot.kind === "alt") return "Bildbeschreibung";
  const key = slot.key.toLowerCase();
  if (key.includes("video")) return "Video-Link";
  if (key.includes("cta") || key.includes("button")) return "Knopf-Link";
  if (key.includes("image")) return "Link beim Bild";
  return "Link";
}

/** Label with a running number per region and kind, e.g. «Titelbereich · Text 2». */
export function slotLabels(
  slots: { key: string; kind: string; region: string }[],
): Record<string, string> {
  const counts = new Map<string, number>();
  const labels: Record<string, string> = {};
  for (const slot of slots) {
    const kind = slotKindLabel(slot);
    const id = slot.region + "|" + kind;
    const n = (counts.get(id) || 0) + 1;
    counts.set(id, n);
    labels[slot.key] = `${regionLabel(slot.region)} · ${kind}${n > 1 ? " " + n : ""}`;
  }
  // Only number when a region has several fields of the same kind.
  for (const slot of slots) {
    const kind = slotKindLabel(slot);
    if (counts.get(slot.region + "|" + kind) && counts.get(slot.region + "|" + kind)! > 1
      && !/ \d+$/.test(labels[slot.key]))
      labels[slot.key] += " 1";
  }
  return labels;
}
