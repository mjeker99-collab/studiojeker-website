"use client";
import { useEffect, useRef, useState } from "react";
import type { ContentInput } from "@/lib/hub/input";
import Icon, { type IconName } from "../Icon";
import NewsletterImageField from "./NewsletterImageField";
import {
  getNewsletterTemplate,
  hiddenKeys,
  hideableSections,
  newsletterHtml,
  previewDocument,
  type NewsletterSnapshot,
} from "@/lib/hub/newsletter-template";
import { regionLabel, slotLabels } from "@/lib/hub/newsletter-labels";

/** Icon by what the block mainly holds. */
function regionIcon(slots: { key: string; kind: string }[]): IconName {
  if (slots.some((s) => s.kind === "image")) return "picture";
  if (slots.length && slots.every((s) => s.kind === "link")) return "link";
  return "text";
}

/** Show or hide whole content sections (e.g. last issue's offers). */
export function NewsletterSectionToggles({
  value,
  change,
}: {
  value: NewsletterSnapshot;
  change: (value: NewsletterSnapshot) => void;
}) {
  const hidden = new Set(value.hidden || []);
  return (
    <fieldset className="newsletter-sections">
      <legend>Abschnitte im Newsletter</legend>
      {hideableSections(value.templateId).map((section) => (
        <label key={section.id} className="check">
          <input type="checkbox" checked={!hidden.has(section.id)} onChange={(e) => {
            const next = new Set(hidden);
            if (e.target.checked) next.delete(section.id); else next.add(section.id);
            const { hidden: _old, ...rest } = value;
            void _old;
            change(next.size ? { ...rest, hidden: [...next] } : rest);
          }} />
          {section.label}
        </label>
      ))}
    </fieldset>
  );
}

export function NewsletterFields({
  value,
  change,
}: {
  value: NewsletterSnapshot;
  change: (value: NewsletterSnapshot) => void;
}) {
  const template = getNewsletterTemplate(value.templateId);
  const all = template.slots.filter((s) => !s.special);
  const labels = slotLabels(all);
  const hidden = hiddenKeys(value);
  const fields = all.filter((s) => !hidden.has(s.key));
  const groups = [...new Set(fields.map((s) => s.region))];
  // Long templates start with the first blocks, so the next field stays in sight.
  const [showAll, setAll] = useState(false);
  const shown = showAll ? groups : groups.slice(0, 4);
  return (
    <section className="newsletter-fields" aria-label="Newsletter-Bausteine">
      <h3>Bausteine</h3>
      {shown.map((group) => (
        <details key={group}>
          <summary>
            <Icon name={regionIcon(fields.filter((s) => s.region === group))} size={20} />
            <span>{regionLabel(group)}</span>
            <Icon name="chevron" size={16} />
          </summary>
          {fields
            .filter((s) => s.region === group)
            .map((slot) => (
              <label key={slot.key}>
                {labels[slot.key]}
                {slot.kind === "text" ? (
                  <textarea
                    rows={slot.value.length > 100 ? 4 : 2}
                    maxLength={8000}
                    value={value.fields[slot.key]}
                    onChange={(e) =>
                      change({
                        ...value,
                        fields: { ...value.fields, [slot.key]: e.target.value },
                      })
                    }
                  />
                ) : slot.kind === "link" ? (
                  <div style={{ display: "grid", gap: 8 }}>
                    <input type="url" inputMode="url" required maxLength={2000} placeholder="https://www.studiojeker.ch/… oder https://vimeo.com/…" value={value.fields[slot.key]} onChange={(e) => change({ ...value, fields: { ...value.fields, [slot.key]: e.target.value } })} />
                    <div className="actions">
                      <button type="button" className="secondary" onClick={() => change({ ...value, fields: { ...value.fields, [slot.key]: "https://www.studiojeker.ch/content-abo/" } })}>Landingpage Abo</button>
                      <button type="button" className="secondary" onClick={() => change({ ...value, fields: { ...value.fields, [slot.key]: "https://vimeo.com/1216349266" } })}>Social-Media-Showreel</button>
                      {/^https:\/\//.test(value.fields[slot.key]) && <a href={value.fields[slot.key]} target="_blank" rel="noopener noreferrer">Link öffnen ↗</a>}
                    </div>
                    <small className="muted">Videos erscheinen im Newsletter als Link, nicht eingebettet.</small>
                  </div>
                ) : slot.kind === "image" ? (
                  <NewsletterImageField
                    value={value.fields[slot.key]}
                    onChange={(url) => change({ ...value, fields: { ...value.fields, [slot.key]: url } })}
                  />
                ) : (
                  <input
                    type={
                      slot.kind === "image" || slot.kind === "link"
                        ? "url"
                        : "text"
                    }
                    required={slot.kind === "image" || slot.kind === "link"}
                    maxLength={slot.kind === "alt" ? 500 : 2000}
                    value={value.fields[slot.key]}
                    onChange={(e) =>
                      change({
                        ...value,
                        fields: { ...value.fields, [slot.key]: e.target.value },
                      })
                    }
                  />
                )}
              </label>
            ))}
        </details>
      ))}
      {groups.length > 4 && (
        <button type="button" className="quiet newsletter-all" aria-expanded={showAll} onClick={() => setAll(!showAll)}>
          {showAll ? "Weniger Bausteine zeigen" : `Alle ${groups.length} Bausteine zeigen`}
        </button>
      )}
      {template.note && <p className="muted newsletter-note">{template.note}</p>}
    </section>
  );
}
export function NewsletterPreview({
  content,
  html: originalHtml,
}:
  | { content: Pick<ContentInput, "subject" | "preheader" | "body" | "newsletter">; html?: never }
  | { html: string; content?: never }
) {
  const [width, setWidth] = useState(700);
  const viewport = useRef<HTMLDivElement>(null);
  const [availableWidth, setAvailableWidth] = useState(0);
  const scale = availableWidth > 0 ? Math.min(1, availableWidth / width) : 0;
  let html = originalHtml || "",
    error = "";
  if (content) {
    try {
      html = newsletterHtml(content);
    } catch {
      error =
        "Bitte die markierten Inhalte prüfen: Alle Bild- und Ziel-Links benötigen vollständige HTTPS-Adressen.";
    }
  }
  useEffect(() => {
    const element = viewport.current;
    if (!element) return;
    const observer = new ResizeObserver(([entry]) => {
      setAvailableWidth(entry.contentRect.width);
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, [error]);
  return (
    <section
      className="newsletter-preview"
      aria-label="Newsletter-Layoutvorschau"
    >
      <div className="newsletter-preview-bar">
        <p>Vorschau: Newsletter</p>
        <div role="group" aria-label="Vorschaubreite">
          {[700, 390, 320].map((w) => (
            <button
              key={w}
              type="button"
              className="secondary"
              aria-pressed={width === w}
              title={`${w} px`}
              onClick={() => setWidth(w)}
            >
              <Icon name={w === 700 ? "desktop" : "phone"} size={w === 320 ? 16 : 20} />
              {w === 700 ? "Desktop" : w === 390 ? "Mobil" : "Klein"}
            </button>
          ))}
        </div>
      </div>
      {error ? (
        <p role="alert">{error}</p>
      ) : (
        <div className="newsletter-frame-viewport" ref={viewport}>
          <div
            style={{
              width: width * scale,
              height: 900 * scale,
              margin: "0 auto",
            }}
          >
            <iframe
              title="Newsletter HTML-Vorschau"
              sandbox=""
              referrerPolicy="no-referrer"
              srcDoc={previewDocument(html)}
              style={{
                width,
                maxWidth: "none",
                height: 900,
                transform: `scale(${scale})`,
                transformOrigin: "top left",
              }}
            />
          </div>
        </div>
      )}
      <p className="muted">
        Links sind in der Vorschau inaktiv. Auf schmalen Bildschirmen wird die
        gewählte Vorschaubreite verkleinert dargestellt. Mailchimp-Platzhalter
        werden beim Versand aufgelöst.
      </p>
    </section>
  );
}
