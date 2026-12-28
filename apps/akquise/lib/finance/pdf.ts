import { readFileSync } from "node:fs";
import { join } from "node:path";
import PDFDocument from "pdfkit";
import { SwissQRBill } from "swissqrbill/pdf";
import type { Data } from "swissqrbill/types";
import { money, plain, type VatGroup } from "./money";

/** Vollständiger Inhalt eines Belegs. Wird mit dem PDF unveränderlich abgelegt. */
export type DocumentContent = {
  logo: boolean;
  draft: boolean;
  type: string;
  number: string;
  title: string;
  recipient: string[];
  delivery?: string[];
  meta: [string, string][];
  intro: string;
  lines: { position: number; itemNumber: string; name: string; description: string; quantity: string; unit: string; price: string; discount: string; vatRate: string; net: string }[];
  discount: string;
  discountAmount: string;
  subtotal: string;
  net: string;
  groups: VatGroup[];
  total: string;
  totalLabel: string;
  extra: [string, string][];
  closing: string[];
  company: { name: string; address: string; vatNumber: string; email: string; phone: string; website: string; iban: string; bankName: string };
  qr?: Data;
};
const mm = (v: number) => (v * 72) / 25.4;
const regular = "Liberation Sans";
const bold = "Liberation Sans-Bold";
const ink = "#11171b";
const muted = "#5b6870";
const blue = "#4186B7";
const asset = (...path: string[]) => join(process.cwd(), "brand", ...path);

let logoPaths: { fill: string; d: string }[] | undefined;
/** Originallogo als Vektor; Formen und Farben unverändert aus der SVG-Datei. */
function drawLogo(doc: PDFKit.PDFDocument, x: number, y: number, width: number) {
  if (!logoPaths) {
    const svg = readFileSync(asset("studiojeker-original.svg"), "utf8");
    const colors = Object.fromEntries([...svg.matchAll(/\.(st\d+)\{fill:(#[0-9A-Fa-f]{6});\}/g)].map((m) => [m[1], m[2]]));
    logoPaths = [...svg.matchAll(/<(path|polygon|rect)\b([^>]*)>/g)].flatMap(([, tag, attributes]) => {
      const get = (name: string) => attributes.match(new RegExp(`(?:^|\\s)${name}="([^"]*)"`))?.[1] ?? "";
      const fill = colors[get("class")] ?? ink;
      if (tag === "path") return [{ fill, d: get("d").replace(/\s+/g, " ") }];
      if (tag === "polygon") return [{ fill, d: `M${get("points").trim().replace(/\s+/g, " L")}Z` }];
      const [rx, ry, w, h] = ["x", "y", "width", "height"].map((n) => Number(get(n) || 0));
      return [{ fill, d: `M${rx},${ry}h${w}v${h}h${-w}Z` }];
    });
  }
  doc.save().translate(x, y).scale(width / 489.7);
  for (const { fill, d } of logoPaths) doc.path(d).fill(fill);
  doc.restore();
}

export function renderPdf(content: DocumentContent): Promise<Buffer> {
  const doc = new PDFDocument({
    size: "A4", bufferPages: true, autoFirstPage: true, lang: "de-CH", displayTitle: true,
    margins: { top: mm(20), left: mm(20), right: mm(20), bottom: mm(24) },
    info: { Title: `${content.type} ${content.number}`.trim(), Author: content.company.name },
  });
  const chunks: Buffer[] = [];
  const done = new Promise<Buffer>((resolve, reject) => {
    doc.on("data", (c: Buffer) => chunks.push(c));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);
  });
  doc.registerFont(regular, asset("fonts", "LiberationSans-Regular.ttf"));
  doc.registerFont(bold, asset("fonts", "LiberationSans-Bold.ttf"));
  const left = mm(20);
  const right = mm(190);
  const width = right - left;
  const bottom = mm(297 - 24);
  const font = (name: string, size: number, color = ink) => doc.font(name).fontSize(size).fillColor(color);

  if (content.logo) drawLogo(doc, right - mm(42), mm(14), mm(42));
  else font(bold, 14).text(content.company.name, left, mm(18), { width, align: "right" });
  font(regular, 7, muted).text([content.company.name, content.company.address].filter(Boolean).join(" · "), left, mm(46), { width: mm(85) });
  font(regular, 10.5).text(content.recipient.join("\n"), left, mm(51), { width: mm(85), lineGap: 1.5 });
  let metaY = mm(51);
  for (const [label, value] of content.meta) {
    font(regular, 9, muted).text(label, mm(118), metaY, { width: mm(30) });
    font(regular, 9).text(value, mm(148), metaY, { width: mm(42) });
    metaY = Math.max(doc.y, metaY + mm(4.6)) + 1;
  }
  if (content.delivery) {
    font(regular, 9, muted).text("Lieferadresse", mm(118), metaY, { width: mm(30) });
    font(regular, 9).text(content.delivery.join("\n"), mm(148), metaY, { width: mm(42) });
    metaY = doc.y;
  }
  let y = Math.max(mm(92), metaY + mm(8));
  font(bold, 17).text([content.type, content.number].filter(Boolean).join(" "), left, y, { width });
  if (content.title) font(regular, 11.5, blue).text(content.title, left, doc.y + 3, { width });
  if (content.intro) font(regular, 10).text(content.intro, left, doc.y + 9, { width, lineGap: 2 });
  y = doc.y + mm(6);

  const showDiscount = content.lines.some((l) => Number(l.discount) > 0);
  const columns = {
    position: [left, mm(8)], name: [left + mm(8), showDiscount ? mm(66) : mm(78)], quantity: [mm(showDiscount ? 95 : 107), mm(27)],
    price: [mm(showDiscount ? 122 : 134), mm(21)], discount: [mm(143), mm(12)], vat: [mm(155), mm(13)], net: [mm(168), mm(22)],
  } as const;
  const cell = (key: keyof typeof columns, value: string, at: number, align: "left" | "right" = "right") =>
    doc.text(value, columns[key][0], at, { width: columns[key][1], align });
  const header = () => {
    font(bold, 8, muted);
    cell("position", "Pos.", y, "left");
    cell("name", "Bezeichnung", y, "left");
    cell("quantity", "Menge", y);
    cell("price", "Preis CHF", y);
    if (showDiscount) cell("discount", "Rabatt", y);
    cell("vat", "MWST", y);
    cell("net", "Betrag CHF", y);
    y += 13;
    doc.moveTo(left, y).lineTo(right, y).lineWidth(0.8).strokeColor(ink).stroke();
    y += 6;
  };
  const page = () => {
    doc.addPage();
    y = mm(20);
  };
  if (content.lines.length) {
    header();
    for (const line of content.lines) {
      const description = [line.itemNumber, line.description].filter(Boolean).join("\n");
      font(bold, 9.5);
      const nameHeight = doc.heightOfString(line.name || " ", { width: columns.name[1] });
      font(regular, 8.5);
      const textHeight = description ? doc.heightOfString(description, { width: columns.name[1], lineGap: 1 }) + 2 : 0;
      // Sehr lange Beschreibungen dürfen über die Seite laufen; kurze bleiben zusammen.
      if (y + Math.min(nameHeight + textHeight, mm(120)) + 8 > bottom) {
        page();
        header();
      }
      const start = y;
      font(regular, 9.5);
      cell("position", String(line.position), start, "left");
      cell("quantity", `${plain(line.quantity)} ${line.unit}`.trim(), start);
      cell("price", money(line.price), start);
      if (showDiscount && Number(line.discount) > 0) cell("discount", `${plain(line.discount)} %`, start);
      cell("vat", `${plain(line.vatRate)} %`, start);
      cell("net", money(line.net), start);
      const quantityBottom = start + doc.heightOfString(`${line.quantity} ${line.unit}`, { width: columns.quantity[1] });
      const before = doc.bufferedPageRange().count;
      font(bold, 9.5).text(line.name || " ", columns.name[0], start, { width: columns.name[1] });
      if (description) font(regular, 8.5, muted).text(description, columns.name[0], doc.y + 2, { width: columns.name[1], lineGap: 1 });
      y = (doc.bufferedPageRange().count > before ? doc.y : Math.max(doc.y, quantityBottom)) + 5;
      doc.moveTo(left, y).lineTo(right, y).lineWidth(0.4).strokeColor("#d7e0e5").stroke();
      y += 6;
    }
    const rows: [string, string, boolean][] = [];
    if (Number(content.discountAmount) > 0) {
      rows.push(["Zwischentotal", content.subtotal, false], [`Rabatt ${plain(content.discount)} %${Number(content.subtotal) * Number(content.discount) === Number(content.discountAmount) * 100 ? "" : " auf Leistungen"}`, `-${content.discountAmount}`, false]);
    }
    rows.push(["Total exkl. MWST", content.net, false]);
    for (const g of content.groups) rows.push([`MWST ${plain(g.rate)} % auf CHF ${money(g.net)}`, g.vat, false]);
    rows.push([content.totalLabel, content.total, true]);
    for (const [label, value] of content.extra) rows.push([label, value, true]);
    if (y + rows.length * 16 + 10 > bottom) page();
    y += 4;
    for (const [label, value, strong] of rows) {
      if (strong) {
        doc.moveTo(mm(105), y).lineTo(right, y).lineWidth(0.8).strokeColor(ink).stroke();
        y += 5;
      }
      font(strong ? bold : regular, strong ? 11 : 9.5);
      doc.text(label, mm(105), y, { width: mm(60) });
      doc.text(money(value), mm(160), y, { width: mm(30), align: "right" });
      y += strong ? 19 : 15;
    }
  }
  y += mm(4);
  for (const text of content.closing.filter(Boolean)) {
    font(regular, 9.5);
    if (y + Math.min(doc.heightOfString(text, { width, lineGap: 2 }), mm(60)) > bottom) page();
    doc.text(text, left, y, { width, lineGap: 2 });
    y = doc.y + 8;
  }
  if (content.qr) {
    // Der Zahlteil braucht 105 mm am Seitenende. Reicht der Platz nicht, folgt er allein auf einer Seite.
    if (y > mm(297 - 105 - 6)) {
      doc.addPage();
      font(regular, 9.5, muted).text(`Zahlteil zu ${content.qr.message ?? ""}`, left, mm(297 - 105 - 14), { width });
    }
    new SwissQRBill(content.qr, { fontName: "Liberation Sans", language: "DE", scissors: true }).attachTo(doc, 0, mm(297 - 105));
  }
  const range = doc.bufferedPageRange();
  const footer = [
    [content.company.name, content.company.address].filter(Boolean).join(", "),
    [content.company.phone, content.company.email, content.company.website, content.company.vatNumber && `MWST-Nr. ${content.company.vatNumber}`].filter(Boolean).join(" · "),
  ];
  for (let i = 0; i < range.count; i++) {
    doc.switchToPage(range.start + i);
    doc.page.margins.bottom = 0;
    const qrPage = !!content.qr && i === range.count - 1;
    const at = qrPage ? mm(297 - 105 - 5) : mm(297 - 16);
    if (!qrPage) font(regular, 7.5, muted).text(footer.filter(Boolean).join("\n"), left, at, { width: width - mm(25), lineGap: 1.5 });
    font(regular, 7.5, muted).text(`Seite ${i + 1} von ${range.count}`, right - mm(25), at, { width: mm(25), align: "right" });
    if (content.draft) {
      doc.save().rotate(-35, { origin: [mm(105), mm(148)] }).fillOpacity(0.09);
      font(bold, 92).text("ENTWURF", mm(5), mm(130), { width: mm(200), align: "center", lineBreak: false });
      doc.restore().fillOpacity(1);
    }
  }
  doc.end();
  return done;
}
