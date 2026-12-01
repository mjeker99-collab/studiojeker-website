import { defineArrayMember, defineField, defineType } from "sanity";
import { formatKmuPrice, kmuVideosDefaults, kmuVideosId } from "./kmuVideosDefaults";

const groups = [
  { name: "hero", title: "Einstieg", default: true },
  { name: "offers", title: "Angebote" },
  { name: "reel", title: "Showreel" },
  { name: "contact", title: "Anfrage" },
  { name: "seo", title: "Suchmaschinen" },
];

function line(name: string, title: string, group: string) {
  return defineField({ name, title, type: "string", group, validation: (rule) => rule.required() });
}

function copy(name: string, title: string, group: string) {
  return defineField({ name, title, type: "text", rows: 3, group, validation: (rule) => rule.required() });
}

function link(name: string, group: string) {
  return defineField({
    name, title: "Linkziel", type: "string", group,
    description: "Seitenpfad, Sprungmarke oder vollständige HTTPS-Adresse.",
    validation: (rule) => rule.required().regex(/^(?:#\S+|\/(?!\/)\S*|https:\/\/[^\s/]+(?:[/?#]\S*)?)$/, { name: "Linkziel" }),
  });
}

export const kmuVideos = defineType({
  name: kmuVideosId,
  title: "KMU-Videos",
  type: "document",
  groups,
  initialValue: kmuVideosDefaults,
  fields: [
    line("heroLabel", "Rubrik", "hero"),
    line("heroTitle", "Haupttitel", "hero"),
    line("heroSubtitle", "Untertitel", "hero"),
    copy("heroText", "Einleitung", "hero"),
    line("heroButton", "Buttonbeschriftung", "hero"),
    link("heroLink", "hero"),
    defineField({
      name: "heroMedia", title: "Titelbild oder Vimeo-Video", type: "mediaField", group: "hero",
      description: "Ohne eigenes Medium erscheint das bestehende Titelbild der Landingpage.",
    }),
    line("offersTitle", "Titel über den Angeboten", "offers"),
    line("priceNote", "Preiszusatz", "offers"),
    defineField({
      name: "offers", title: "Videoangebote", type: "array", group: "offers",
      description: "Die Reihenfolge gilt auch für die Angebotsübersicht auf der Startseite.",
      validation: (rule) => rule.required().min(1),
      of: [defineArrayMember({
        name: "kmuVideoOffer", title: "Angebot", type: "object",
        fields: [
          defineField({ name: "name", title: "Angebotsname", type: "string", validation: (rule) => rule.required() }),
          defineField({ name: "price", title: "Preis in CHF", type: "number", validation: (rule) => rule.required().min(0).precision(2) }),
          defineField({ name: "summary", title: "Kurzbeschreibung", type: "text", rows: 2, validation: (rule) => rule.required() }),
          defineField({ name: "details", title: "Leistungen", type: "array", of: [{ type: "string" }] }),
        ],
        preview: {
          select: { title: "name", price: "price" },
          prepare: ({ title, price }) => ({ title, subtitle: typeof price === "number" ? formatKmuPrice(price) : undefined }),
        },
      })],
    }),
    defineField({ name: "notes", title: "Hinweise zu Leistungen und Lieferfrist", type: "text", group: "offers", rows: 5 }),
    line("reelLabel", "Rubrik", "reel"),
    line("reelTitle", "Titel", "reel"),
    copy("reelText", "Beschreibung", "reel"),
    defineField({
      name: "reelUrl", title: "Vimeo-Link", type: "string", group: "reel",
      description: "Ohne Video erscheint nur das Vorschaubild.",
      validation: (rule) => rule.regex(/^https:\/\/(?:(?:www\.)?vimeo\.com\/|player\.vimeo\.com\/video\/)\d+(?:[/?#].*)?$/, { name: "Vimeo-Videolink" }),
    }),
    defineField({
      name: "reelPoster", title: "Vorschaubild", type: "image", group: "reel", options: { hotspot: true },
      description: "Ohne eigenes Bild erscheint das bestehende Showreel-Vorschaubild.",
      fields: [defineField({ name: "alt", title: "Bildbeschreibung", type: "string" })],
    }),
    line("reelButton", "Buttonbeschriftung", "reel"),
    link("reelLink", "reel"),
    line("contactTitle", "Titel", "contact"),
    copy("contactText", "Einleitung", "contact"),
    line("contactMessage", "Beschriftung des Nachrichtenfelds", "contact"),
    line("contactSubmit", "Beschriftung des Sendebuttons", "contact"),
    line("seoTitle", "Seitentitel", "seo"),
    defineField({
      name: "seoDescription", title: "Meta-Beschreibung", type: "text", group: "seo", rows: 3,
      description: "Leer lassen, um die Beschreibung beim Website-Build aus den aktuellen Angeboten zu erstellen.",
    }),
  ],
  preview: { prepare: () => ({ title: "KMU-Videos", subtitle: "/kmu-videos/" }) },
});
