"use client";
/* eslint-disable @next/next/no-img-element -- Authenticated private image routes do not use a public image loader. */
import { useEffect, useRef, useState } from "react";
import { LibraryPicker } from "../library/Library";
import { contentInput, type ContentInput } from "@/lib/hub/input";

/**
 * Geführtes Content-Studio: Ziel → Inhalt → Entwurf → Verbessern → Verwenden.
 * Eine Hauptaktion pro Schritt, keine Seitenwege. Welche KI im Hintergrund
 * arbeitet, legt die Firma einmal in den Einstellungen fest.
 */

type Channel = "INSTAGRAM" | "LINKEDIN" | "FACEBOOK";
type Step = 1 | 2 | 3 | 4 | 5;
type Media = "TEXT_IMAGE" | "TEXT";
type Goal = { id: string; label: string; goal: string; audience: string };
type Content = {
  id: string;
  title: string;
  version: number;
  versions: { payload: unknown }[];
};
type Series = { id: string; contents: Content[] };
type Saved = {
  step: Step;
  goalId: string;
  customGoal: string;
  channels: Channel[];
  topic: string;
  offer: string;
  media: Media;
  ownImage: { id: string; sha256: string; name: string } | null;
  seriesId: string;
  contentId: string;
  /** Optional assignment; creating without customer or campaign stays possible. */
  assign?: { customerId: string | null; campaignId: string | null } | null;
};
type Assignable = {
  customers: { id: string; name: string }[];
  campaigns: { id: string; title: string; customerId: string | null }[];
};

const goals: Goal[] = [
  {
    id: "offer",
    label: "Angebot bewerben",
    goal: "Interesse am Angebot wecken und Anfragen gewinnen",
    audience: "Kundinnen, Kunden und Interessierte in der Region",
  },
  {
    id: "news",
    label: "Neuigkeit teilen",
    goal: "Die Kundschaft über eine Neuigkeit informieren",
    audience: "Bestehende Kundschaft und Interessierte",
  },
  {
    id: "team",
    label: "Firma oder Team vorstellen",
    goal: "Vertrauen aufbauen und die Menschen hinter dem Betrieb zeigen",
    audience: "Kundinnen, Kunden und Interessierte in der Region",
  },
  {
    id: "event",
    label: "Anlass ankündigen",
    goal: "Möglichst viele Personen zur Teilnahme bewegen",
    audience: "Kundschaft, Partner und Interessierte in der Region",
  },
  {
    id: "job",
    label: "Stelle ausschreiben",
    goal: "Passende Bewerbungen gewinnen",
    audience: "Fachkräfte und Lernende in der Region",
  },
  {
    id: "custom",
    label: "Eigenes Ziel",
    goal: "",
    audience: "Kundinnen, Kunden und Interessierte",
  },
];
const channelLabel: Record<Channel, string> = {
  INSTAGRAM: "Instagram",
  LINKEDIN: "LinkedIn",
  FACEBOOK: "Facebook",
};
const formatFor: Record<Channel, "1:1" | "4:5"> = {
  INSTAGRAM: "4:5",
  LINKEDIN: "1:1",
  FACEBOOK: "1:1",
};
const stepNames = ["Ziel", "Inhalt", "Entwurf", "Verbessern", "Verwenden"];
const storageKey = "studioone-content-wizard";
const empty: Saved = {
  step: 1,
  goalId: "",
  customGoal: "",
  channels: ["INSTAGRAM"],
  topic: "",
  offer: "",
  media: "TEXT_IMAGE",
  ownImage: null,
  seriesId: "",
  contentId: "",
};

async function api(path: string, body?: unknown) {
  const r = await fetch(`/api/${path}`, {
    method: body === undefined ? "GET" : "POST",
    headers: body === undefined ? {} : { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(130000),
  });
  const result = await r.json().catch(() => ({}));
  if (!r.ok)
    throw new Error(
      result.error || "Das hat nicht geklappt. Bitte nochmals versuchen.",
    );
  return result;
}
function load(): Saved {
  try {
    const raw = localStorage.getItem(storageKey);
    return raw ? { ...empty, ...JSON.parse(raw) } : empty;
  } catch {
    return empty;
  }
}
function payloadOf(c: Content): ContentInput {
  return contentInput.parse(c.versions[0].payload);
}

export default function ContentWizard({
  onOpenNewsletter,
  onOpenExpert,
  initialMedia,
}: {
  onOpenNewsletter?: () => void;
  onOpenExpert?: () => void;
  /** Preselects «Nur Text» or «Text und Bild» when started from a visual area. */
  initialMedia?: { media: Media; request: number };
}) {
  const [s, setS] = useState<Saved>(empty);
  const [assignable, setAssignable] = useState<Assignable | null>(null);
  const [ready, setReady] = useState(false);
  const [series, setSeries] = useState<Series | null>(null);
  const [working, setWorking] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [picking, setPicking] = useState(false);
  const [preview, setPreview] = useState("");
  const [instruction, setInstruction] = useState("");
  const [history, setHistory] = useState<ContentInput[]>([]);
  const [activeChannel, setActiveChannel] = useState<Channel>("INSTAGRAM");
  const heading = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    const saved = load();
    // eslint-disable-next-line react-hooks/set-state-in-effect -- restore once after mount (localStorage is client-only)
    setS(saved);
    setReady(true);
    if (saved.seriesId) void refresh(saved.seriesId);
  }, []);
  useEffect(() => {
    if (!initialMedia || !ready) return;
    // A new area choice starts a fresh, unsaved creation with that medium.
    // eslint-disable-next-line react-hooks/set-state-in-effect -- reacts to an explicit user choice
    setS((old) =>
      old.seriesId
        ? old
        : { ...old, media: initialMedia.media, ownImage: null, step: 1 },
    );
  }, [initialMedia, ready]);
  useEffect(() => {
    if (s.step !== 2 || assignable) return;
    api("studio/state")
      .then((state) =>
        setAssignable({
          customers: Array.isArray(state.customers) ? state.customers : [],
          campaigns: Array.isArray(state.campaigns) ? state.campaigns : [],
        }),
      )
      .catch(() => setAssignable({ customers: [], campaigns: [] }));
  }, [s.step, assignable]);
  useEffect(() => {
    if (!ready) return;
    try {
      localStorage.setItem(storageKey, JSON.stringify(s));
    } catch {
      /* private mode: progress is kept only while the page is open */
    }
  }, [s, ready]);
  const firstStep = useRef(true);
  useEffect(() => {
    // Move focus only when the step changes, not when the page opens.
    if (firstStep.current) {
      firstStep.current = false;
      return;
    }
    heading.current?.focus({ preventScroll: false });
  }, [s.step]);

  const goal = goals.find((g) => g.id === s.goalId);
  const chosen = series?.contents.find((c) => c.id === s.contentId) || null;
  const chosenPayload = chosen ? payloadOf(chosen) : null;
  const motif = chosenPayload?.studio?.motifAssetId || null;
  const update = (patch: Partial<Saved>) =>
    setS((old) => ({ ...old, ...patch }));

  async function refresh(seriesId = s.seriesId) {
    const state = await api(
      `studio/state?seriesId=${encodeURIComponent(seriesId)}`,
    );
    const found: Series | undefined = state.series?.find(
      (x: Series) => x.id === seriesId,
    );
    setSeries(found || null);
    return found || null;
  }
  async function run(label: string, task: () => Promise<void>) {
    setWorking(label);
    setError("");
    setNotice("");
    try {
      await task();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Das hat nicht geklappt.");
    } finally {
      setWorking("");
    }
  }
  async function job(
    seriesId: string,
    kind: "TEXT" | "IMAGE",
    extra: Record<string, unknown> = {},
  ) {
    const j = await api("studio/jobs", {
      seriesId,
      kind,
      contentId: null,
      requestKey: crypto.randomUUID(),
      referenceIds: [],
      referenceRights: false,
      referenceTransfer: false,
      confirmedCosts: true,
      ...extra,
    });
    await api(`studio/run/${j.id}`, { confirmedCosts: true });
    const state = await api(
      `studio/state?seriesId=${encodeURIComponent(seriesId)}`,
    );
    const done = state.jobs?.find((x: { id: string }) => x.id === j.id);
    if (done?.status !== "SUCCEEDED")
      throw new Error(
        done?.error ||
          "Die KI hat kein Ergebnis geliefert. Bitte nochmals versuchen.",
      );
    await api(`studio/apply/${j.id}`, {});
  }
  async function save(next: ContentInput, remember = true) {
    if (!chosen || !chosenPayload) return;
    if (remember) setHistory((h) => [...h.slice(-9), chosenPayload]);
    await api(`hub/contents/${chosen.id}`, {
      version: chosen.version,
      data: contentInput.parse(next),
    });
    await refresh();
    setPreview("");
  }
  async function brief(topic: string, count: number) {
    const g = goal!;
    const created = await api("studio/series", {
      title: topic.split(/[.!?\n]/)[0].slice(0, 80) || "Neuer Inhalt",
      topic,
      offer: s.offer,
      goal: s.goalId === "custom" ? s.customGoal : g.goal,
      audience: g.audience,
      tone: "Persönlich, professionell, Schweizer Hochdeutsch",
      channels: s.channels,
      count,
      formats: [...new Set(s.channels.map((c) => formatFor[c]))],
      campaignId: s.assign?.campaignId ?? null,
      customerId: s.assign?.customerId ?? null,
      referenceAssetIds: [],
      workspace: "CONTENT_DRAFT",
    });
    return created.id as string;
  }

  function create() {
    void run("Die KI schreibt drei Vorschläge …", async () => {
      const seriesId = await brief(s.topic, 3);
      update({ seriesId, contentId: "", step: 3 });
      await job(seriesId, "TEXT");
      await refresh(seriesId);
    });
  }
  function pick(c: Content) {
    void run(
      s.media === "TEXT"
        ? "Wird übernommen …"
        : s.ownImage
          ? "Dein Bild wird eingesetzt …"
          : "Das Bild wird erstellt. Das dauert etwa eine Minute …",
      async () => {
        update({ contentId: c.id });
        setActiveChannel(s.channels[0]);
        if (s.media === "TEXT_IMAGE" && s.ownImage) {
          const p = payloadOf(c);
          await api(`hub/contents/${c.id}`, {
            version: c.version,
            data: contentInput.parse({
              ...p,
              studio: {
                ...p.studio!,
                motifAssetId: s.ownImage.id,
                motifSha256: s.ownImage.sha256,
                source: "OWN",
              },
              variants: p.variants.map((v) => ({
                ...v,
                mediaType: "IMAGE",
                mediaUrl: "",
                mediaReference: `Studio-Asset ${s.ownImage!.id} · ${s.ownImage!.sha256}`,
              })),
            }),
          });
        } else if (s.media === "TEXT_IMAGE")
          await job(s.seriesId, "IMAGE", { contentId: c.id });
        await refresh();
        update({ contentId: c.id, step: 4 });
      },
    );
  }
  function rewrite(how: string) {
    if (!chosenPayload) return;
    void run("Der Text wird überarbeitet …", async () => {
      const source = chosenPayload.variants
        .map((v) => `${channelLabel[v.channel as Channel]}: ${v.text}`)
        .join("\n\n");
      const tempId = await brief(
        `Überarbeite diesen bestehenden Beitrag. Vorgabe: ${how}. Inhalt und Angebot bleiben gleich.\n\nÜberschrift: ${chosenPayload.studio?.headline || ""}\n\n${source}`,
        1,
      );
      await job(tempId, "TEXT");
      const temp = (
        await api(`studio/state?seriesId=${encodeURIComponent(tempId)}`)
      ).series?.[0] as Series | undefined;
      const result = temp?.contents[0] ? payloadOf(temp.contents[0]) : null;
      if (!result)
        throw new Error(
          "Die Überarbeitung ist nicht angekommen. Bitte nochmals versuchen.",
        );
      await save({
        ...chosenPayload,
        studio: {
          ...chosenPayload.studio!,
          headline: result.studio?.headline || chosenPayload.studio!.headline,
          hashtags: result.studio?.hashtags ?? chosenPayload.studio!.hashtags,
        },
        variants: chosenPayload.variants.map((v) => {
          const r = result.variants.find((x) => x.channel === v.channel);
          return r ? { ...v, text: r.text, cta: r.cta } : v;
        }),
      });
    });
  }
  function newImage(edit?: string) {
    if (!chosen || !chosenPayload) return;
    void run(
      edit ? "Das Bild wird angepasst …" : "Ein neues Bild wird erstellt …",
      async () => {
        setHistory((h) => [...h.slice(-9), chosenPayload]);
        if (edit && motif)
          await job(s.seriesId, "IMAGE", {
            contentId: chosen.id,
            photoEdit: true,
            message: edit,
            referenceIds: [motif],
            // KI-Bild aus StudioONE oder ein Bild, für das bei der Auswahl die Rechte bestätigt wurden.
            referenceRights: true,
            referenceTransfer: true,
          });
        else await job(s.seriesId, "IMAGE", { contentId: chosen.id });
        await refresh();
        setPreview("");
      },
    );
  }
  function undo() {
    const last = history.at(-1);
    if (!last) return;
    void run("Wird zurückgesetzt …", async () => {
      setHistory((h) => h.slice(0, -1));
      await save(last, false);
    });
  }
  function showPreview(channel: Channel) {
    if (!chosen || !motif) return;
    void run("Vorschau wird erstellt …", async () => {
      const r = await api(`studio/export/${chosen.id}`, {
        version: chosen.version,
        format: formatFor[channel],
        encoding: "png",
        preview: true,
      });
      setPreview(r.url);
    });
  }
  function restart() {
    setS({ ...empty });
    setSeries(null);
    setHistory([]);
    setPreview("");
    setInstruction("");
    setNotice("");
    setError("");
  }

  const canNext1 =
    !!s.goalId &&
    s.channels.length > 0 &&
    (s.goalId !== "custom" || s.customGoal.trim().length > 2);
  const canCreate = s.topic.trim().length >= 10;
  const activeText = chosenPayload?.variants.find(
    (v) => v.channel === activeChannel,
  );

  return (
    <section className="wizard" aria-labelledby="wizard-title">
      <ol className="wizard-steps" aria-label="Fortschritt">
        {stepNames.map((name, i) => (
          <li
            key={name}
            aria-current={s.step === i + 1 ? "step" : undefined}
            className={s.step > i + 1 ? "done" : undefined}
          >
            <span>{i + 1}</span> {name}
          </li>
        ))}
      </ol>
      <p className="sr-only" aria-live="polite">
        Schritt {s.step} von 5: {stepNames[s.step - 1]}
      </p>
      {error && (
        <div role="alert" className="error">
          {error}
        </div>
      )}
      {notice && (
        <div role="status" className="notice">
          {notice}
        </div>
      )}
      {working && (
        <div className="wizard-working" role="status">
          <span className="spinner" aria-hidden="true" /> {working}
        </div>
      )}

      {s.step === 1 && (
        <div className="wizard-card">
          <h2 id="wizard-title" ref={heading} tabIndex={-1}>
            Was möchtest du erreichen?
          </h2>
          <div className="wizard-tiles" role="radiogroup" aria-label="Ziel">
            {goals.map((g) => (
              <button
                key={g.id}
                type="button"
                role="radio"
                aria-checked={s.goalId === g.id}
                className={s.goalId === g.id ? "tile selected" : "tile"}
                onClick={() => update({ goalId: g.id })}
              >
                {g.label}
              </button>
            ))}
          </div>
          {s.goalId === "custom" && (
            <label className="wizard-field">
              Dein Ziel in einem Satz
              <input
                value={s.customGoal}
                maxLength={300}
                onChange={(e) => update({ customGoal: e.target.value })}
                placeholder="Zum Beispiel: Mehr Anfragen für Fassadenreinigung im Frühling"
              />
            </label>
          )}
          <h3>Wo soll es erscheinen?</h3>
          <div className="wizard-chips">
            {(Object.keys(channelLabel) as Channel[]).map((c) => (
              <label
                key={c}
                className={s.channels.includes(c) ? "chip selected" : "chip"}
              >
                <input
                  type="checkbox"
                  checked={s.channels.includes(c)}
                  onChange={(e) =>
                    update({
                      channels: e.target.checked
                        ? [...s.channels, c]
                        : s.channels.filter((x) => x !== c),
                    })
                  }
                />
                {channelLabel[c]}
              </label>
            ))}
          </div>
          {onOpenNewsletter && (
            <p className="muted">
              Für einen Newsletter gibt es einen eigenen Ablauf:{" "}
              <button
                type="button"
                className="link-button"
                onClick={onOpenNewsletter}
              >
                Newsletter erstellen
              </button>
            </p>
          )}
          <div className="wizard-nav">
            <span />
            <button
              type="button"
              className="primary"
              disabled={!canNext1}
              onClick={() => update({ step: 2 })}
            >
              Weiter
            </button>
          </div>
        </div>
      )}

      {s.step === 2 && (
        <div className="wizard-card">
          <h2 id="wizard-title" ref={heading} tabIndex={-1}>
            Worum geht es?
          </h2>
          <label className="wizard-field">
            Beschreibe es so, wie du es einer Kollegin erzählen würdest
            <textarea
              rows={5}
              value={s.topic}
              maxLength={2000}
              onChange={(e) => update({ topic: e.target.value })}
              placeholder="Zum Beispiel: Neues Angebot «Reel Duo» für Handwerksbetriebe. Zwei kurze Videos für Social Media, Aktion bis Ende Januar."
            />
          </label>
          <label className="wizard-field">
            Angebot oder Preis <span className="muted">(freiwillig)</span>
            <input
              value={s.offer}
              maxLength={500}
              onChange={(e) => update({ offer: e.target.value })}
              placeholder="Zum Beispiel: Reel Duo CHF 590, exkl. MWST"
            />
          </label>
          <label className="wizard-field">
            Für welchen Kunden oder welche Kampagne?{" "}
            <span className="muted">(freiwillig)</span>
            <select
              value={
                s.assign?.campaignId
                  ? `campaign:${s.assign.campaignId}`
                  : s.assign?.customerId
                    ? `customer:${s.assign.customerId}`
                    : ""
              }
              onChange={(e) => {
                const [type, id] = e.target.value.split(":");
                if (type === "campaign") {
                  const c = assignable?.campaigns.find((x) => x.id === id);
                  update({
                    assign: { campaignId: id, customerId: c?.customerId ?? null },
                  });
                } else if (type === "customer")
                  update({ assign: { campaignId: null, customerId: id } });
                else update({ assign: null });
              }}
            >
              <option value="">Ohne Zuordnung</option>
              {assignable && assignable.campaigns.length > 0 && (
                <optgroup label="Kampagnen">
                  {assignable.campaigns.map((c) => (
                    <option key={c.id} value={`campaign:${c.id}`}>
                      {c.title}
                    </option>
                  ))}
                </optgroup>
              )}
              {assignable && assignable.customers.length > 0 && (
                <optgroup label="Kunden">
                  {assignable.customers.map((c) => (
                    <option key={c.id} value={`customer:${c.id}`}>
                      {c.name}
                    </option>
                  ))}
                </optgroup>
              )}
            </select>
          </label>
          <fieldset className="wizard-field">
            <legend>Was soll entstehen?</legend>
            <div className="wizard-chips">
              <label
                className={s.media === "TEXT_IMAGE" ? "chip selected" : "chip"}
              >
                <input
                  type="radio"
                  name="media"
                  checked={s.media === "TEXT_IMAGE"}
                  onChange={() => update({ media: "TEXT_IMAGE" })}
                />{" "}
                Text und Bild
              </label>
              <label className={s.media === "TEXT" ? "chip selected" : "chip"}>
                <input
                  type="radio"
                  name="media"
                  checked={s.media === "TEXT"}
                  onChange={() => update({ media: "TEXT", ownImage: null })}
                />{" "}
                Nur Text
              </label>
              <label
                className="chip disabled"
                title="Die Videoerstellung wird gerade eingerichtet."
              >
                <input type="radio" name="media" disabled /> Video{" "}
                <span className="muted">(wird eingerichtet)</span>
              </label>
            </div>
          </fieldset>
          {s.media === "TEXT_IMAGE" && (
            <div className="wizard-field">
              {s.ownImage ? (
                <p>
                  Dein Bild: <strong>{s.ownImage.name}</strong>{" "}
                  <button
                    type="button"
                    className="link-button"
                    onClick={() => update({ ownImage: null })}
                  >
                    Stattdessen ein neues Bild erstellen lassen
                  </button>
                </p>
              ) : (
                <p className="muted">
                  Die KI erstellt ein passendes Bild.{" "}
                  <button
                    type="button"
                    className="link-button"
                    onClick={() => setPicking(true)}
                  >
                    Lieber ein eigenes Bild aus der Bibliothek verwenden
                  </button>
                </p>
              )}
            </div>
          )}
          <div className="wizard-nav">
            <button
              type="button"
              className="secondary"
              onClick={() => update({ step: 1 })}
            >
              Zurück
            </button>
            <button
              type="button"
              className="primary"
              disabled={!canCreate || !!working}
              onClick={create}
            >
              Entwurf erstellen
            </button>
          </div>
          <p className="muted small">
            Die KI nutzt dafür das Firmenprofil. Jeder Entwurf verbraucht etwas
            KI-Guthaben.
          </p>
        </div>
      )}

      {s.step === 3 && (
        <div className="wizard-card">
          <h2 id="wizard-title" ref={heading} tabIndex={-1}>
            Welcher Vorschlag gefällt dir am besten?
          </h2>
          {!series?.contents.some((c) => payloadOf(c).studio?.headline) &&
            !working && (
              <p>
                Noch keine Vorschläge da.{" "}
                <button type="button" className="link-button" onClick={create}>
                  Nochmals erstellen
                </button>
              </p>
            )}
          <div className="wizard-variants">
            {series?.contents
              .filter((c) => payloadOf(c).studio?.headline)
              .map((c, i) => {
                const p = payloadOf(c);
                const v =
                  p.variants.find((x) => x.channel === s.channels[0]) ||
                  p.variants[0];
                return (
                  <article key={c.id} className="variant-card">
                    <h3>Vorschlag {i + 1}</h3>
                    <p className="variant-headline">{p.studio?.headline}</p>
                    <p className="variant-text">{v?.text}</p>
                    <button
                      type="button"
                      className="primary"
                      disabled={!!working}
                      onClick={() => pick(c)}
                    >
                      Diesen nehmen
                    </button>
                  </article>
                );
              })}
          </div>
          <div className="wizard-nav">
            <button
              type="button"
              className="secondary"
              onClick={() => update({ step: 2 })}
            >
              Zurück zum Inhalt
            </button>
            <span />
          </div>
        </div>
      )}

      {s.step === 4 && chosenPayload && (
        <div className="wizard-card wizard-edit">
          <h2 id="wizard-title" ref={heading} tabIndex={-1}>
            Passt es so?
          </h2>
          <div className="wizard-result">
            <div className="wizard-media">
              {preview ? (
                <img src={preview} alt="Vorschau mit Überschrift und Logo" />
              ) : motif ? (
                <img
                  src={`/api/studio/assets/${motif}`}
                  alt={chosenPayload.studio?.imageIdea || "Bild zum Beitrag"}
                />
              ) : (
                <div className="wizard-noimage">Nur Text</div>
              )}
              {motif && (
                <div className="wizard-quick">
                  <button
                    type="button"
                    disabled={!!working}
                    onClick={() => newImage()}
                  >
                    Anderes Bild
                  </button>
                  <button
                    type="button"
                    disabled={!!working}
                    onClick={() =>
                      newImage("Mach das Bild heller und freundlicher.")
                    }
                  >
                    Heller
                  </button>
                  <button
                    type="button"
                    disabled={!!working}
                    onClick={() =>
                      newImage(
                        "Zeige einen engeren Ausschnitt mit mehr Fokus auf das Wesentliche.",
                      )
                    }
                  >
                    Näher
                  </button>
                  <button
                    type="button"
                    disabled={!!working}
                    onClick={() => showPreview(activeChannel)}
                  >
                    Mit Logo ansehen
                  </button>
                </div>
              )}
            </div>
            <div className="wizard-texts">
              <p className="variant-headline">
                {chosenPayload.studio?.headline}
              </p>
              {s.channels.length > 1 && (
                <div className="wizard-chips" role="tablist" aria-label="Kanal">
                  {s.channels.map((c) => (
                    <button
                      key={c}
                      type="button"
                      role="tab"
                      aria-selected={activeChannel === c}
                      className={activeChannel === c ? "chip selected" : "chip"}
                      onClick={() => setActiveChannel(c)}
                    >
                      {channelLabel[c]}
                    </button>
                  ))}
                </div>
              )}
              <label className="wizard-field">
                Text für {channelLabel[activeChannel]}
                <textarea
                  rows={9}
                  key={`${chosen?.version}-${activeChannel}`}
                  defaultValue={activeText?.text || ""}
                  onBlur={(e) => {
                    const text = e.target.value.trim();
                    if (!activeText || !text || text === activeText.text)
                      return;
                    void run("Wird gespeichert …", () =>
                      save({
                        ...chosenPayload,
                        variants: chosenPayload.variants.map((v) =>
                          v.channel === activeChannel ? { ...v, text } : v,
                        ),
                      }),
                    );
                  }}
                />
              </label>
              <div className="wizard-quick">
                <button
                  type="button"
                  disabled={!!working}
                  onClick={() => rewrite("kürzer und prägnanter")}
                >
                  Kürzer
                </button>
                <button
                  type="button"
                  disabled={!!working}
                  onClick={() => rewrite("persönlicher und wärmer")}
                >
                  Persönlicher
                </button>
                <button
                  type="button"
                  disabled={!!working}
                  onClick={() =>
                    rewrite(
                      "mit klarerem Hinweis auf das Angebot und einer deutlichen Handlungsaufforderung",
                    )
                  }
                >
                  Mehr zum Angebot
                </button>
              </div>
              <label className="wizard-field">
                Oder sag in eigenen Worten, was anders sein soll
                <input
                  value={instruction}
                  maxLength={500}
                  onChange={(e) => setInstruction(e.target.value)}
                  placeholder="Zum Beispiel: Erwähne, dass wir auch samstags arbeiten."
                />
              </label>
              <div className="wizard-quick">
                <button
                  type="button"
                  disabled={!instruction.trim() || !!working}
                  onClick={() => {
                    rewrite(instruction.trim());
                    setInstruction("");
                  }}
                >
                  Text ändern
                </button>
                {motif && (
                  <button
                    type="button"
                    disabled={!instruction.trim() || !!working}
                    onClick={() => {
                      newImage(instruction.trim());
                      setInstruction("");
                    }}
                  >
                    Bild ändern
                  </button>
                )}
                <button
                  type="button"
                  className="secondary"
                  disabled={!history.length || !!working}
                  onClick={undo}
                >
                  ↶ Rückgängig
                </button>
              </div>
            </div>
          </div>
          <div className="wizard-nav">
            <button
              type="button"
              className="secondary"
              onClick={() => update({ step: 3 })}
            >
              Anderen Vorschlag wählen
            </button>
            <button
              type="button"
              className="primary"
              disabled={!!working}
              onClick={() => update({ step: 5 })}
            >
              Fertig, weiter
            </button>
          </div>
        </div>
      )}

      {s.step === 5 && chosen && chosenPayload && (
        <div className="wizard-card">
          <h2 id="wizard-title" ref={heading} tabIndex={-1}>
            Dein Inhalt ist bereit
          </h2>
          <p>
            Er ist gespeichert und bleibt unter «Zuletzt bearbeitet» auffindbar.
          </p>
          <div className="wizard-use">
            <button
              type="button"
              className="primary"
              disabled={!!working}
              onClick={() =>
                void run("Wird übernommen …", async () => {
                  await api(`hub/promote-social/${chosen.id}`, {
                    version: chosen.version,
                  });
                  setNotice(
                    "In Social Media übernommen. Dort kannst du den Beitrag planen und veröffentlichen.",
                  );
                })
              }
            >
              In Social Media übernehmen
            </button>
            {motif && (
              <button
                type="button"
                className="secondary"
                disabled={!!working}
                onClick={() =>
                  void run("Bild wird vorbereitet …", async () => {
                    const r = await api(`studio/export/${chosen.id}`, {
                      version: chosen.version,
                      format: formatFor[s.channels[0]],
                      encoding: "jpg",
                      preview: true,
                    });
                    window.location.assign(r.url + "?download");
                  })
                }
              >
                Bild herunterladen
              </button>
            )}
            <button
              type="button"
              className="secondary"
              onClick={() => {
                const text = chosenPayload.variants
                  .map(
                    (v) => `${channelLabel[v.channel as Channel]}:\n${v.text}`,
                  )
                  .join("\n\n");
                void navigator.clipboard.writeText(text).then(
                  () => setNotice("Text kopiert."),
                  () =>
                    setError(
                      "Kopieren hat nicht geklappt. Bitte den Text im vorherigen Schritt markieren.",
                    ),
                );
              }}
            >
              Text kopieren
            </button>
          </div>
          <div className="wizard-nav">
            <button
              type="button"
              className="secondary"
              onClick={() => update({ step: 4 })}
            >
              Zurück zum Verbessern
            </button>
            <button type="button" className="secondary" onClick={restart}>
              Neuen Inhalt erstellen
            </button>
          </div>
        </div>
      )}

      {onOpenExpert && (
        <details className="wizard-expert">
          <summary>Erweitert</summary>
          <p className="muted">
            Projekte, Kampagnen, Grafik-Vorlagen und Export findest du in der
            bisherigen Ansicht.
          </p>
          <button type="button" className="link-button" onClick={onOpenExpert}>
            Erweiterte Ansicht öffnen
          </button>
        </details>
      )}

      {picking && (
        <LibraryPicker
          imagesOnly
          onClose={() => setPicking(false)}
          onSelect={(i) => {
            if (i.asset?.mime.startsWith("image/"))
              update({
                ownImage: {
                  id: i.asset.id,
                  sha256: i.asset.sha256,
                  name: i.asset.name || "Bild aus der Bibliothek",
                },
              });
            setPicking(false);
          }}
        />
      )}
    </section>
  );
}
