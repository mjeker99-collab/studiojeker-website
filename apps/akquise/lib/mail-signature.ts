import { renderMailContent } from "./mail-content";
// Approved by Martin on 20 October 2026. No role/title requested.
// Asset hashes bind the exact original images to the reviewed message.
export const signatureAssets = [
  {
    file: "logo.png",
    width: 180,
    height: 83,
    type: "image/png",
    cid: "studiojeker-logo@signature",
    sha256: "7ce16caa2740f34913617dcadc5dbd79a5e9d12b3055209e6b946d578b2cffb7",
  },
  {
    file: "nora.jpg",
    width: 160,
    height: 90,
    type: "image/jpeg",
    cid: "nora-jeker@signature",
    sha256: "ce28fd86d1647135d6a120bfcf1457db2b38bb32cfe905b4a4deb3af49338d49",
  },
] as const;

/** Absenderin einer Kundenfirma. null = bestehende Studiojeker-Signatur. */
export type MailSender = {
  name: string;
  company: string;
  street: string;
  place: string;
  phone: string;
  email: string;
  website: string;
  claim: string;
};
// Server: aus der Firma der Anfrage. Browser: aus dem geladenen Arbeitsstand.
let resolveSender: () => MailSender | null = () => null;
export const setSenderResolver = (resolver: () => MailSender | null) => {
  resolveSender = resolver;
};
export const currentSender = () => resolveSender();
const escapeHtml = (value: string) =>
  value.replace(
    /[&<>"']/g,
    (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!,
  );
const senderLines = (sender: MailSender) =>
  [
    sender.name,
    sender.company,
    sender.street,
    sender.place,
    sender.phone,
    sender.email,
    sender.website,
    sender.claim,
  ].filter(Boolean);
function companyMessage(body: string, preview: boolean, sender: MailSender, unsubscribe = "") {
  const lines = senderLines(sender);
  const normalized = body.replace(/\r\n?/g, "\n").trim();
  const closing =
    /(?:^|\n)((?:Beste|Freundliche|Liebe|Herzliche) Gr(?:ü|ue)(?:ss|ß)e|Mit freundlichen Gr(?:ü|ue)(?:ss|ß)en)[ \t]*(?:\n|$)/i.exec(normalized);
  let before = normalized,
    after = "";
  if (closing) {
    const end = closing.index + closing[0].length;
    before = normalized.slice(0, end).trimEnd();
    const tail = normalized.slice(end).split("\n");
    while (tail.length && (!tail[0].trim() || lines.includes(tail[0].trim())))
      tail.shift();
    after = tail.join("\n").trim();
  }
  const block = (value: string) =>
    `<div style="margin:0 0 20px;line-height:1.6;overflow-wrap:anywhere">${renderMailContent(value, preview).html}</div>`;
  // The preview shows the line without a link; the real link is personal and added when sending.
  const optOut = `Keine weiteren Mails von ${sender.company}?`;
  const optOutHtml = unsubscribe
    ? `<a href="${escapeHtml(unsubscribe)}" style="color:#666666">Abmelden</a>`
    : "Abmelden";
  return {
    text: [renderMailContent(before).text, lines.join("\n"), renderMailContent(after).text, `${optOut} Abmelden${unsubscribe ? `: ${unsubscribe}` : ""}`]
      .filter(Boolean)
      .join("\n\n"),
    html: `<div style="background:#ffffff;color:#333333;font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:1.6;text-align:left">${block(before)}<p style="margin:0 0 20px;font-size:14px;line-height:21px"><strong>${escapeHtml(lines[0] || "")}</strong>${lines.slice(1).map((line) => `<br>${escapeHtml(line)}`).join("")}</p>${after ? block(after) : ""}<p style="margin:0;font-size:12px;line-height:18px;color:#666666">${escapeHtml(optOut)} ${optOutHtml}</p></div>`,
  };
}

const signatureText =
  "Nora Jeker\nStudiojeker GmbH\nHauptstrasse 73\nCH-4528 Zuchwil\n+41 78 601 78 85\nnjeker@studiojeker.ch\nstudiojeker.ch\nWE CREATE VISIBILITY.";
// Normalize known Studiojeker closings; preserve following custom/opt-out text.
export function signatureParts(body: string) {
  const normalized = body.replace(/\r\n?/g, "\n").trim();
  const match =
    /(?:^|\n)(Beste Grüsse|Beste Grüße|Freundliche Grüsse|Freundliche Grüße|Mit freundlichen Grüssen|Mit freundlichen Grüßen)\s*\n+(?:Nora|Martin) Jeker[ \t]*(?:\n|$)/i.exec(
      normalized,
    );
  if (!match) return { before: normalized, after: "" };
  const before = normalized.slice(0, match.index).trimEnd() + "\n\n" + "Beste Grüsse";
  const tail = normalized.slice(match.index + match[0].length).split("\n");
  const known =
    /^(?:Studiojeker(?: GmbH)?(?:\s*[|–—-]\s*(?:We create visibility\.?|Visibility Partner|Creating Visibility))?|(?:https?:\/\/)?(?:www\.)?studiojeker\.ch\/?|njeker@studiojeker\.ch|WE CREATE VISIBILITY\.?|Hauptstrasse 73|CH-4528 Zuchwil|\+41 78 601 78 85)$/i;
  while (tail.length && (!tail[0].trim() || known.test(tail[0].trim())))
    tail.shift();
  return { before: before.trim(), after: tail.join("\n").trim() };
}

export function signedMessage(body: string, preview = false, unsubscribe = "") {
  const sender = currentSender();
  if (sender) return companyMessage(body, preview, sender, unsubscribe);
  const { before, after } = signatureParts(body);
  const src = (index: number) =>
    preview
      ? `/brand/mail/${signatureAssets[index].file}?v=${signatureAssets[index].sha256}-${signatureAssets[index].width}x${signatureAssets[index].height}`
      : `cid:${signatureAssets[index].cid}`;
  const block = (value: string) =>
    `<div style="margin:0 0 20px;line-height:1.6;overflow-wrap:anywhere">${renderMailContent(value, preview).html}</div>`;
  const textStyle =
    "font-family:Arial,Helvetica,sans-serif;font-size:14px;line-height:21px;color:#333333;-webkit-text-size-adjust:100%;";
  const image = (index: number, alt: string) => {
    const asset = signatureAssets[index];
    return `<img src="${src(index)}" alt="${alt}" width="${asset.width}" height="${asset.height}" border="0" style="display:block;border:0;outline:none;width:${asset.width}px;height:${asset.height}px;max-width:${asset.width}px">`;
  };
  const signature = `<table role="presentation" width="240" align="left" cellpadding="0" cellspacing="0" border="0" style="width:240px;max-width:100%;table-layout:fixed;border-collapse:collapse;${textStyle}">
<tr><td width="240" style="width:240px;padding:0 0 10px;border:0;${textStyle}">${image(1, "Nora Jeker")}</td></tr>
<tr><td width="240" style="width:240px;padding:0 0 12px;border:0;${textStyle}"><font face="Arial,Helvetica,sans-serif" size="3" style="${textStyle}"><strong style="font-size:16px;line-height:24px">Nora Jeker</strong><br>Studiojeker GmbH<br>Hauptstrasse 73<br>CH-4528 Zuchwil<br><a href="tel:+41786017885" style="${textStyle}text-decoration:underline">+41 78 601 78 85</a><br><a href="mailto:njeker@studiojeker.ch" style="${textStyle}text-decoration:underline">njeker@studiojeker.ch</a><br><a href="https://studiojeker.ch" style="${textStyle}text-decoration:underline">studiojeker.ch</a></font></td></tr>
<tr><td width="240" style="width:240px;padding:0 0 8px;border:0;${textStyle}"><a href="https://studiojeker.ch">${image(0, "Studiojeker")}</a></td></tr>
<tr><td width="240" style="width:240px;padding:0 0 20px;border:0;${textStyle}"><font face="Arial,Helvetica,sans-serif" size="3" style="font-size:13px;line-height:20px;font-weight:bold;color:#333333">WE CREATE VISIBILITY.</font></td></tr></table><div style="clear:both"></div>`;
  return {
    text: [
      renderMailContent(before).text,
      signatureText,
      renderMailContent(after).text,
    ]
      .filter(Boolean)
      .join("\n\n"),
    html: `<div style="background:#ffffff;color:#333333;font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:1.6;text-align:left">${block(before)}${signature}${after ? block(after) : ""}</div>`,
  };
}
