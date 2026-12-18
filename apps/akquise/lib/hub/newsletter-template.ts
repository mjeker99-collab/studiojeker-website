import { z } from "zod";
import template from "../../templates/newsletter.json";
import library from "../../templates/newsletter-library.json";

// Versions are immutable: when changing a source, add a new template ID.
export const newsletterLibrary = library;
export type NewsletterTemplate = (typeof library)[number];
export const escapeHtml = (value: string) =>
  value.replace(
    /[&<>"']/g,
    (c) =>
      ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;",
      })[c]!,
  );
export function getNewsletterTemplate(id: string) {
  const template = library.find((t) => t.id === id);
  if (!template) throw new Error("Newsletter-Vorlage nicht gefunden.");
  return template;
}
export function newsletterDefaults(id: string) {
  const template = getNewsletterTemplate(id);
  return {
    templateId: id,
    fields: Object.fromEntries(
      template.slots.filter((s) => !s.special).map((s) => [s.key, s.value]),
    ),
  };
}
export type NewsletterSection = { id: string; label: string; start: number; end: number; keys: string[] };
const sectionCache = new Map<string, NewsletterSection[]>();

/**
 * Content blocks of a template: the top-level table rows that hold editable
 * slots. The first block (issue line) and blocks without slots (logo, footer,
 * unsubscribe) can never be hidden.
 */
export function newsletterSections(templateId: string): NewsletterSection[] {
  const cached = sectionCache.get(templateId);
  if (cached) return cached;
  const template = getNewsletterTemplate(templateId);
  const slots = template.slots.filter((s) => !s.special);
  const re = /<(\/?)tr\b[^>]*>/gi;
  const stack: number[] = [];
  const ranges: { start: number; end: number }[] = [];
  let m: RegExpExecArray | null;
  while ((m = re.exec(template.html))) {
    if (!m[1]) stack.push(m.index);
    else if (stack.length) ranges.push({ start: stack.pop()!, end: m.index + m[0].length });
  }
  const inside = (r: { start: number; end: number }) => slots.filter((x) => x.start >= r.start && x.end <= r.end);
  const blocks = ranges.filter((r) => { const n = inside(r).length; return n > 0 && n < slots.length; });
  const outer = blocks
    .filter((b) => !blocks.some((o) => o !== b && o.start <= b.start && o.end >= b.end))
    .sort((a, b) => a.start - b.start);
  const sections = outer.map((r) => {
    const keys = inside(r).map((x) => x.key);
    const regions = [...new Set(inside(r).map((x) => x.region))];
    return { id: keys[0], label: regions.join(" · "), start: r.start, end: r.end, keys };
  });
  sectionCache.set(templateId, sections);
  return sections;
}
export const hideableSections = (templateId: string) => newsletterSections(templateId).slice(1);
/** Field keys that are currently not shown because their section is hidden. */
export function hiddenKeys(snapshot: { templateId: string; hidden?: string[] }) {
  const hidden = new Set(snapshot.hidden || []);
  return new Set(newsletterSections(snapshot.templateId).filter((s) => hidden.has(s.id)).flatMap((s) => s.keys));
}

export const newsletterSnapshot = z
  .object({
    templateId: z.string().max(80),
    fields: z.record(z.string().max(100), z.string().max(8000)),
    // Optional: sections the author removed for this issue (e.g. old offers).
    hidden: z.array(z.string().max(100)).max(20).optional(),
  })
  .strict()
  .superRefine((value, ctx) => {
    const template = library.find((t) => t.id === value.templateId);
    if (!template) {
      ctx.addIssue({
        code: "custom",
        message: "Unbekannte Newsletter-Vorlage.",
      });
      return;
    }
    const slots = template.slots.filter((s) => !s.special);
    if (
      Object.keys(value.fields).length !== slots.length ||
      slots.some((s) => typeof value.fields[s.key] !== "string")
    ) {
      ctx.addIssue({
        code: "custom",
        message: "Vorlagenfelder fehlen oder wurden verändert.",
      });
      return;
    }
    if (value.hidden?.length) {
      const allowed = new Set(hideableSections(value.templateId).map((x) => x.id));
      if (value.hidden.some((id) => !allowed.has(id)) || new Set(value.hidden).size !== value.hidden.length)
        ctx.addIssue({ code: "custom", message: "Unbekannter oder geschützter Newsletter-Abschnitt." });
    }
    for (const s of slots) {
      const field = value.fields[s.key];
      if (s.kind === "image" || s.kind === "link") {
        try {
          const u = new URL(field);
          if (
            u.protocol !== "https:" ||
            u.username ||
            u.password ||
            field.length > 2000
          )
            throw new Error();
        } catch {
          ctx.addIssue({
            code: "custom",
            path: ["fields", s.key],
            message:
              "Bild und Link benötigen eine HTTPS-URL ohne Zugangsdaten.",
          });
        }
      }
      if (s.kind === "alt" && field.length > 500)
        ctx.addIssue({
          code: "custom",
          path: ["fields", s.key],
          message: "Bildbeschreibung ist zu lang.",
        });
    }
    if (Object.values(value.fields).join("").length > 24000)
      ctx.addIssue({
        code: "custom",
        message: "Newsletter-Inhalte sind zu lang.",
      });
  });
export type NewsletterSnapshot = z.infer<typeof newsletterSnapshot>;

/**
 * Move an existing V4 draft to the corrected immutable video layout.
 * Keep all authored content, replacing only the original umbrella placeholder.
 */
export function correctedV4Newsletter(source: NewsletterSnapshot): NewsletterSnapshot {
  const previous = ["newsletter-04-github-364bba2", "newsletter-04-video-promo-20261102"];
  if (!previous.includes(source.templateId))
    throw new Error("Nur bisherige V4-Ausgaben lassen sich auf die korrigierte Video-Vorlage umstellen.");
  const prior = getNewsletterTemplate(source.templateId);
  const olderPromo = getNewsletterTemplate("newsletter-04-video-promo-20261102");
  const newTemplate = getNewsletterTemplate("newsletter-04-video-promo-20261103");
  const priorFields = source.fields;
  const oldDefault = olderPromo.slots.find((s) => s.key === "promo_image.image.1")!.value;
  const oldAlt = olderPromo.slots.find((s) => s.key === "promo_image.alt.1")!.value;
  const newDefault = newTemplate.slots.find((s) => s.key === "promo_image.image.1")!.value;
  const newAlt = newTemplate.slots.find((s) => s.key === "promo_image.alt.1")!.value;
  const fields = { ...priorFields };
  // Replace only the known outdated template placeholder; never overwrite a
  // manually chosen asset from the library or the existing Nora picture.
  if (fields["promo_image.image.1"] === oldDefault)
    fields["promo_image.image.1"] = newDefault;
  if (fields["promo_image.alt.1"] === oldAlt)
    fields["promo_image.alt.1"] = newAlt;
  if (!("promo_image.link.1" in fields))
    fields["promo_image.link.1"] = fields["hero_video_cta.link.1"] ||
      newTemplate.slots.find((s) => s.key === "promo_image.link.1")!.value;
  // Prevent silent content loss if this template differs from the expected V4.
  for (const key of Object.keys(fields))
    if (!newTemplate.slots.some((s) => !s.special && s.key === key))
      throw new Error(`Unbekanntes Newsletter-Feld: ${key}`);
  if (prior.slots.filter((s) => !s.special).length < 76)
    throw new Error("Ungültige V4-Vorlage.");
  return newsletterSnapshot.parse({
    templateId: "newsletter-04-video-promo-20261103",
    fields,
  });
}

export function renderNewsletter(input: {
  subject: string;
  preheader: string;
  newsletter: NewsletterSnapshot;
}) {
  const snapshot = newsletterSnapshot.parse(input.newsletter);
  const template = getNewsletterTemplate(snapshot.templateId);
  const hidden = new Set(snapshot.hidden || []);
  const cut = newsletterSections(snapshot.templateId).filter((s) => hidden.has(s.id));
  // Copy template HTML between two positions, leaving out hidden sections.
  const copy = (from: number, to: number) => {
    let out = "", at = from;
    for (const s of cut) {
      if (s.end <= at || s.start >= to) continue;
      out += template.html.slice(at, Math.max(at, s.start));
      at = Math.max(at, s.end);
    }
    return out + template.html.slice(at, Math.max(at, to));
  };
  const skip = (slot: { start: number }) => cut.some((s) => slot.start >= s.start && slot.start < s.end);
  let result = "",
    cursor = 0;
  for (const slot of template.slots) {
    if (skip(slot)) continue;
    const value =
      slot.special === "subject"
        ? input.subject
        : slot.special === "preheader"
          ? input.preheader
          : snapshot.fields[slot.key];
    result += copy(cursor, slot.start);
    // Unedited slots retain even the original entity spelling and whitespace.
    result +=
      value === slot.value
        ? template.html.slice(slot.start, slot.end)
        : slot.kind === "text" && !slot.special
          ? escapeHtml(value).replace(/\r?\n/g, "<br>")
          : escapeHtml(value);
    cursor = slot.end;
  }
  const rendered = result + copy(cursor, template.html.length);
  // Existing V4 video drafts must show the contact heading before its body,
  // without altering stored slot content or the immutable source template.
  return [
    "newsletter-04-video-promo-20261102",
    "newsletter-04-video-promo-20261103",
  ].includes(snapshot.templateId) ? v4ContactHeadlineFirst(rendered) : rendered;
}

/** Make the correction in rendered HTML, shared by preview and Mailchimp export. */
export function v4ContactHeadlineFirst(html: string): string {
  const bodyStart = html.indexOf('<div mc:edit="contact_body"');
  if (bodyStart < 0) return html;
  const headingOpen = '<div style="padding-top:14px;"><h2 class="sj-heading" mc:edit="contact_headline"';
  const headingStart = html.indexOf(headingOpen, bodyStart);
  if (headingStart < 0) return html;
  const body = html.slice(bodyStart, headingStart);
  if (!body.endsWith("</div>")) return html;
  const closing = "</h2></div>";
  const headingEnd = html.indexOf(closing, headingStart);
  if (headingEnd < 0) return html;
  const afterHeading = headingEnd + closing.length;
  const headline = html.slice(headingStart, afterHeading)
    .replace('style="padding-top:14px;"', 'style="padding-top:0;"');
  return html.slice(0, bodyStart) + headline + body + html.slice(afterHeading);
}
export function newsletterText(snapshot: NewsletterSnapshot) {
  const template = getNewsletterTemplate(snapshot.templateId);
  const hidden = hiddenKeys(snapshot);
  return template.slots
    .filter((s) => !s.special && (s.kind === "text" || s.kind === "link") && !hidden.has(s.key))
    .map((s) => snapshot.fields[s.key])
    .join("\n\n");
}
export function newsletterHtml(input: {
  subject: string;
  preheader: string;
  body: string;
  newsletter?: NewsletterSnapshot;
}) {
  if (input.newsletter)
    return renderNewsletter({ ...input, newsletter: input.newsletter });
  return template.html.replace(
    /\{\{(subject|preheader|body)\}\}/g,
    (_, key: "subject" | "preheader" | "body") =>
      key === "body"
        ? escapeHtml(input.body).replace(/\n/g, "<br>\n")
        : escapeHtml(input[key]),
  );
}
export function previewDocument(html: string) {
  // Opaque iframe origin; no scripts, forms, navigation permissions or referrer.
  return html
    .replace(/(<a\b[^>]*?)\bhref=/gi, "$1data-preview-href=")
    .replace(
      /<head[^>]*>/i,
      '$&<meta http-equiv="Content-Security-Policy" content="default-src &#39;none&#39;; img-src https: data:; style-src &#39;unsafe-inline&#39;; base-uri &#39;none&#39;; form-action &#39;none&#39;"><meta name="referrer" content="no-referrer">',
    );
}
