import { defineArrayMember, defineField, defineType } from "sanity";
import { aiContentDefaults, aiContentId, formatAiContentPrice } from "./aiContentDefaults";

const groups = [
  { name: "hero", title: "Einstieg", default: true },
  { name: "offers", title: "Pakete" },
  { name: "steps", title: "Ablauf" },
  { name: "references", title: "Arbeitsproben" },
  { name: "benefits", title: "Vorteile" },
  { name: "contact", title: "Anfrage" },
  { name: "teasers", title: "Teaser" },
  { name: "seo", title: "Suchmaschinen" },
];

function line(name: string, title: string, group?: string) {
  return defineField({ name, title, type: "string", group, validation: (rule) => rule.required() });
}

function copy(name: string, title: string, group?: string) {
  return defineField({ name, title, type: "text", rows: 3, group, validation: (rule) => rule.required() });
}

function link(name: string, group?: string) {
  return defineField({
    name, title: "Linkziel", type: "string", group,
    description: "Seitenpfad, Sprungmarke oder vollständige HTTPS-Adresse.",
    validation: (rule) => rule.required().regex(/^(?:#\S+|\/(?!\/)\S*|https:\/\/[^\s/]+(?:[/?#]\S*)?)$/, { name: "Linkziel" }),
  });
}

function textItems(name: string, title: string, group: string, itemName: string, itemTitle: string) {
  return defineField({
    name, title, type: "array", group,
    validation: (rule) => rule.required().min(1),
    of: [defineArrayMember({
      name: itemName, title: itemTitle, type: "object",
      fields: [line("title", "Titel"), copy("text", "Beschreibung")],
      preview: { select: { title: "title", subtitle: "text" } },
    })],
  });
}

function teaser(name: string, title: string) {
  return defineField({
    name, title, type: "object", group: "teasers",
    options: { collapsible: true },
    fields: [
      defineField({ name: "enabled", title: "Teaser anzeigen", type: "boolean" }),
      line("label", "Rubrik"),
      line("title", "Titel"),
      line("subtitle", "Untertitel"),
      copy("text", "Text"),
      line("button", "Buttonbeschriftung"),
      link("link"),
      defineField({
        name: "media", title: "Bild oder Vimeo-Video", type: "mediaField",
        description: "Ohne Medium erscheint nur der Text.",
      }),
    ],
  });
}

export const aiContent = defineType({
  name: aiContentId,
  title: "AI Content",
  type: "document",
  groups,
  initialValue: aiContentDefaults,
  fields: [
    line("heroLabel", "Rubrik", "hero"),
    line("heroTitle", "Haupttitel", "hero"),
    line("heroSubtitle", "Untertitel", "hero"),
    copy("heroText", "Einleitung", "hero"),
    line("heroButton", "Buttonbeschriftung", "hero"),
    link("heroLink", "hero"),
    defineField({
      name: "heroMedia", title: "Titelbild oder Vimeo-Video", type: "mediaField", group: "hero",
      description: "Ohne eigenes Medium erscheint das AI-Content-Titelbild (Smartphone und drei Kampagnenmotive).",
    }),
    line("offersTitle", "Titel über den Paketen", "offers"),
    line("priceUnit", "Zusatz nach dem Preis", "offers"),
    defineField({ name: "startingPricePrefix", title: "Wort vor dem Einstiegspreis", type: "string", group: "offers", description: "Der Einstiegspreis von Hero und Teasern wird automatisch aus dem günstigsten Paket berechnet." }),
    defineField({
      name: "offers", title: "Angebotspakete", type: "array", group: "offers",
      validation: (rule) => rule.required().min(1),
      of: [defineArrayMember({
        name: "aiContentOffer", title: "Paket", type: "object",
        fields: [
          line("name", "Paketname"),
          defineField({ name: "featured", title: "Paket hervorheben", type: "boolean", description: "Betont dieses Paket visuell." }),
          defineField({ name: "price", title: "Preis in CHF", type: "number", validation: (rule) => rule.required().min(0).precision(2) }),
          defineField({ name: "details", title: "Leistungen", type: "array", of: [{ type: "string" }], validation: (rule) => rule.required().min(1) }),
        ],
        preview: {
          select: { title: "name", price: "price" },
          prepare: ({ title, price }) => ({ title, subtitle: typeof price === "number" ? formatAiContentPrice(price) : undefined }),
        },
      })],
    }),
    defineField({ name: "notes", title: "Hinweise zu den Preisen", type: "text", group: "offers", rows: 4 }),
    line("offersButton", "Buttonbeschriftung", "offers"),
    link("offersLink", "offers"),
    line("stepsTitle", "Titel", "steps"),
    textItems("steps", "Schritte", "steps", "aiContentStep", "Schritt"),
    line("referencesTitle", "Titel", "references"),
    defineField({
      name: "references", title: "KI-Videos und Bilder", type: "array", group: "references",
      description: "Die drei Beispielmotive erscheinen, bis ein eigenes Medium hinterlegt ist. Neue Einträge ohne Medium bleiben Platzhalter. Ohne Einträge entfällt der ganze Bereich.",
      of: [defineArrayMember({
        name: "aiContentReference", title: "Arbeitsprobe", type: "object",
        fields: [
          line("title", "Titel"),
          defineField({
            name: "media", title: "Bild oder Vimeo-Video", type: "mediaField",
            description: "Videos benötigen ein Vorschaubild.",
            validation: (rule) => rule.custom((value) => {
              const media = value as { mediaType?: string; vimeoUrl?: string; poster?: { asset?: unknown } } | undefined;
              return media?.mediaType === "video" && media.vimeoUrl && !media.poster?.asset
                ? "Bitte ein Vorschaubild für das Video hinterlegen."
                : true;
            }),
          }),
        ],
        preview: { select: { title: "title", media: "media.image" } },
      })],
    }),
    line("benefitsTitle", "Titel", "benefits"),
    textItems("benefits", "Vorteile", "benefits", "aiContentBenefit", "Vorteil"),
    line("contactTitle", "Titel", "contact"),
    copy("contactText", "Einleitung", "contact"),
    line("contactMessage", "Beschriftung des Nachrichtenfelds", "contact"),
    line("contactSubmit", "Beschriftung des Sendebuttons", "contact"),
    teaser("homeTeaser", "Startseite"),
    teaser("serviceTeaser", "Services / Digital & Social Media Marketing"),
    line("seoTitle", "Seitentitel", "seo"),
    copy("seoDescription", "Meta-Beschreibung", "seo"),
    defineField({
      name: "seoImage", title: "Vorschaubild beim Teilen", type: "image", group: "seo", options: { hotspot: true },
      description: "Ohne eigenes Bild wird das Titelbild verwendet.",
    }),
  ],
  preview: { prepare: () => ({ title: "AI Content", subtitle: "/ai-content/" }) },
});
