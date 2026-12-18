"use client";

import { useState } from "react";
import { getNewsletterTemplate, hiddenKeys, type NewsletterSnapshot } from "@/lib/hub/newsletter-template";
import { slotLabels } from "@/lib/hub/newsletter-labels";
import { MAX_VIDEO_UPLOAD, uploadProblem } from "@/lib/studio/upload-policy";
import { LibraryPicker } from "../library/Library";

async function hub(path: string, body: unknown) {
  const response = await fetch("/api/hub/" + path, {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(result.error || "Video konnte nicht verlinkt werden.");
  return result;
}

/**
 * Short videos for newsletters. E-mails cannot play video, so the chosen
 * button or link opens a small StudioONE video page (unguessable link).
 */
export default function NewsletterVideo({
  value,
  change,
  disabled,
}: {
  value: NewsletterSnapshot;
  change: (value: NewsletterSnapshot) => void;
  disabled?: boolean;
}) {
  const slots = getNewsletterTemplate(value.templateId).slots.filter((s) => !s.special);
  const labels = slotLabels(slots);
  const hidden = hiddenKeys(value);
  const links = slots.filter((s) => s.kind === "link" && !hidden.has(s.key));
  const preferred = links.find((s) => /video/i.test(s.key)) || links.find((s) => /cta|button/i.test(s.key)) || links[0];
  const [target, setTarget] = useState(preferred?.key || "");
  const [rights, setRights] = useState(false);
  const [picker, setPicker] = useState(false);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  const current = value.fields[target] || "";
  const isVideoPage = /\/v\/[A-Za-z0-9_-]{32}$/.test(current);

  async function link(assetId: string) {
    const shared = await hub("newsletter-video", { assetId });
    if (typeof shared.token !== "string") throw new Error("Video-Link konnte nicht erstellt werden.");
    const url = `${window.location.origin}/v/${shared.token}`;
    change({ ...value, fields: { ...value.fields, [target]: url } });
    setStatus(`«${shared.name}» ist mit «${labels[target]}» verknüpft. Wird automatisch gespeichert.`);
  }

  async function run(action: () => Promise<void>) {
    setBusy(true); setError(""); setStatus("");
    try { await action(); }
    catch (e) { setError(e instanceof Error ? e.message : "Video konnte nicht verlinkt werden."); }
    finally { setBusy(false); }
  }

  if (!links.length) return null;
  return (
    <section className="newsletter-video" aria-label="Video einfügen">
      <h4>Video einfügen</h4>
      <p className="muted">
        E-Mails können keine Videos abspielen. Der gewählte Knopf oder Link öffnet das Video auf einer eigenen Seite.
        Kurze Videos als MP4 oder MOV, höchstens {Math.round(MAX_VIDEO_UPLOAD / 1024 / 1024)} MB.
      </p>
      <label>
        Welcher Knopf oder Link öffnet das Video?
        <select value={target} disabled={disabled || busy} onChange={(e) => setTarget(e.target.value)}>
          {links.map((s) => <option key={s.key} value={s.key}>{labels[s.key]}</option>)}
        </select>
      </label>
      <label className="check">
        <input type="checkbox" checked={rights} disabled={disabled || busy} onChange={(e) => setRights(e.target.checked)} />
        Ich bestätige die Rechte am Video und dass es über einen öffentlichen Link abrufbar sein darf.
      </label>
      <div className="actions">
        <button type="button" className="secondary" disabled={disabled || busy || !rights || !target} onClick={() => setPicker(true)}>
          Video aus der Bibliothek
        </button>
        <label className={`secondary newsletter-file${disabled || busy || !rights ? " is-disabled" : ""}`}>
          {busy ? "Wird hochgeladen …" : "Video hochladen"}
          <input type="file" accept="video/mp4,video/quicktime,.mp4,.m4v,.mov" disabled={disabled || busy || !rights || !target}
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = "";
              if (!file) return;
              void run(async () => {
                const problem = uploadProblem(file.name, file.size);
                if (problem) throw new Error(problem);
                setStatus("Video wird hochgeladen und geprüft …");
                const response = await fetch("/api/studio/upload", {
                  method: "POST",
                  headers: {
                    "x-rights-confirmed": "true",
                    "x-studio-kind": "ORIGINAL",
                    "x-file-name": encodeURIComponent(file.name),
                  },
                  body: file,
                  signal: AbortSignal.timeout(180000),
                });
                const asset = await response.json().catch(() => ({}));
                if (!response.ok) throw new Error(asset.error || "Video konnte nicht hochgeladen werden.");
                await link(asset.id);
              });
            }} />
        </label>
      </div>
      {isVideoPage && (
        <p className="newsletter-video-current">
          <a href={current} target="_blank" rel="noopener noreferrer">Video ansehen ↗</a>{" "}
          <button type="button" className="quiet" disabled={disabled || busy} onClick={() => void run(async () => {
            if (!window.confirm("Video-Link sperren? Bereits versendete Newsletter zeigen das Video dann nicht mehr.")) return;
            await hub("newsletter-video-revoke", { token: current.split("/v/")[1] });
            setStatus("Video-Link gesperrt. Bitte einen anderen Link eintragen.");
          })}>Link sperren</button>
        </p>
      )}
      {status && <p role="status" className="notice">{status}</p>}
      {error && <p role="alert" className="error">{error}</p>}
      {picker && <LibraryPicker videosOnly onClose={() => setPicker(false)} onSelect={(item) => {
        setPicker(false);
        if (!item.asset?.mime.startsWith("video/")) return;
        void run(() => link(item.asset!.id));
      }} />}
    </section>
  );
}
