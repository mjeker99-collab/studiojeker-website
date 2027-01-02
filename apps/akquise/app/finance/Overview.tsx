"use client";
import { useEffect, useState } from "react";
import type { FinanceDashboard } from "@/lib/finance/overview";
import { addMonths, swissDate } from "@/lib/finance/labels";
import { money } from "@/lib/finance/money";
import { call, chf, List, type ViewProps } from "./shared";

type Bar = { key: string; name: string; color: string };
const monthName = (month: string, long = false) =>
  new Intl.DateTimeFormat("de-CH", { month: long ? "long" : "short", year: long ? "numeric" : undefined, timeZone: "UTC" }).format(new Date(`${month}-01T00:00:00Z`));
/** Eine Achse, alle Reihen in CHF. Die Zahlen stehen zusätzlich in der Tabelle darunter. */
function Chart({ title, rows, bars }: { title: string; rows: FinanceDashboard["months"]; bars: Bar[] }) {
  const [active, setActive] = useState<number | null>(null);
  const value = (row: (typeof rows)[number], bar: Bar) => Number(row[bar.key as "revenue"]);
  const max = Math.max(1, ...rows.flatMap((r) => bars.map((b) => value(r, b))));
  const magnitude = 10 ** Math.floor(Math.log10(max));
  const top = [1, 1.5, 2, 3, 4, 6, 8, 10].map((f) => f * magnitude).find((v) => v >= max)!;
  const height = 180;
  const shown = active === null ? null : rows[active];
  return (
    <figure className="finance-chart">
      <figcaption>{title}</figcaption>
      {bars.length > 1 && <ul className="finance-legend">{bars.map((b) => <li key={b.key}><span style={{ background: b.color }} />{b.name}</li>)}</ul>}
      <p className="finance-chart-value" aria-hidden="true">
        {shown ? <>{monthName(shown.month, true)}: {bars.map((b) => `${bars.length > 1 ? `${b.name} ` : ""}CHF ${money(shown[b.key as "revenue"])}`).join(" · ")}</> : "Monat antippen für den Betrag"}
      </p>
      <div className="finance-plot" onMouseLeave={() => setActive(null)}>
        <div className="finance-axis" aria-hidden="true">{[1, 0.5, 0].map((f) => <span key={f} style={{ bottom: f * height }}>{money(String(Math.round(top * f))).slice(0, -3)}</span>)}</div>
        <div className="finance-bars" style={{ height }}>
          {rows.map((row, i) => (
            <button key={row.month} type="button" className="finance-month" data-active={active === i || undefined} onMouseEnter={() => setActive(i)} onFocus={() => setActive(i)} onClick={() => setActive(i)}
              aria-label={`${monthName(row.month, true)}: ${bars.map((b) => `${b.name} CHF ${money(row[b.key as "revenue"])}`).join(", ")}`}>
              {bars.map((b) => <span key={b.key} className="finance-column" style={{ height: Math.max(0, (value(row, b) / top) * height), background: b.color }} />)}
            </button>
          ))}
        </div>
        <div className="finance-months" aria-hidden="true">{rows.map((r) => <span key={r.month}>{monthName(r.month)}</span>)}</div>
      </div>
    </figure>
  );
}
function periods(today: string) {
  const year = Number(today.slice(0, 4));
  const quarter = Math.floor((Number(today.slice(5, 7)) - 1) / 3) * 3 + 1;
  const start = `${year}-${String(quarter).padStart(2, "0")}-01`;
  const last = (day: string) => new Date(Date.parse(`${day}T00:00:00Z`) - 86400000).toISOString().slice(0, 10);
  return {
    year: ["Dieses Jahr", `${year}-01-01`, `${year}-12-31`],
    lastYear: ["Letztes Jahr", `${year - 1}-01-01`, `${year - 1}-12-31`],
    quarter: ["Dieses Quartal", start, last(addMonths(start, 3))],
    rolling: ["Letzte 12 Monate", addMonths(`${today.slice(0, 7)}-01`, -11), last(addMonths(`${today.slice(0, 7)}-01`, 1))],
    custom: ["Eigener Zeitraum", "", ""],
  } as const;
}
export default function Overview({ state, onOpen }: ViewProps) {
  const options = periods(state.today);
  const [choice, setChoice] = useState<keyof typeof options>("rolling");
  const [custom, setCustom] = useState({ from: options.year[1] as string, to: options.year[2] as string });
  const [customer, setCustomer] = useState("");
  const [data, setData] = useState<FinanceDashboard | null>(null);
  const [error, setError] = useState("");
  const from = choice === "custom" ? custom.from : options[choice][1];
  const to = choice === "custom" ? custom.to : options[choice][2];
  useEffect(() => {
    let active = true;
    call<FinanceDashboard>(`dashboard?${new URLSearchParams({ from, to, ...(customer ? { customer } : {}) })}`).then(
      (value) => { if (active) { setData(value); setError(""); } },
      (e: Error) => active && setError(e.message),
    );
    return () => { active = false; };
  }, [from, to, customer]);
  const tile = (label: string, value: string, note: string, section?: string, tone = "") => {
    const body = <><span className="finance-tile-label">{label}</span><strong>{value}</strong><span className="finance-tile-note">{note}</span></>;
    return section
      ? <button type="button" className={`finance-tile ${tone}`} onClick={() => onOpen(section)}>{body}</button>
      : <div className="finance-tile">{body}</div>;
  };
  return (
    <>
      <div className="finance-toolbar">
        <label>Zeitraum<select value={choice} onChange={(e) => setChoice(e.target.value as keyof typeof options)}>{Object.entries(options).map(([k, [text]]) => <option key={k} value={k}>{text}</option>)}</select></label>
        {choice === "custom" && <>
          <label>Von<input type="date" value={custom.from} onChange={(e) => e.target.value && setCustom({ ...custom, from: e.target.value })} /></label>
          <label>Bis<input type="date" value={custom.to} onChange={(e) => e.target.value && setCustom({ ...custom, to: e.target.value })} /></label>
        </>}
        <label>Kunde<select value={customer} onChange={(e) => setCustomer(e.target.value)}><option value="">Alle Kunden</option>{state.customers.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
      </div>
      {error && <p role="alert" className="error">{error}</p>}
      {data && <>
        <h2>Heute</h2>
        <div className="finance-tiles">
          {tile("Offene Forderungen", chf(data.now.open.total), `${data.now.open.count} Rechnungen${Number(data.now.credit) ? ` · Guthaben Kunden ${chf(data.now.credit)}` : ""}`, "Offene Posten")}
          {tile("Überfällig", chf(data.now.overdue.total), `${data.now.overdue.count} Rechnungen`, "Offene Posten", data.now.overdue.count ? "is-bad" : "")}
          {tile("Laufende Aufträge", String(data.now.orders.count), `Noch zu verrechnen: ${chf(data.now.orders.remaining)} exkl. MWST`, "Aufträge")}
          {tile("Rechnungsentwürfe", String(data.now.drafts), "Noch nicht abgeschlossen", "Rechnungen")}
        </div>
        <h2>{swissDate(data.from)} bis {swissDate(data.to)}</h2>
        <div className="finance-tiles">
          {tile("Umsatz exkl. MWST", chf(data.period.revenue), "Rechnungen abzüglich Gutschriften")}
          {tile("Rechnungsvolumen inkl. MWST", chf(data.period.volume), `${data.period.invoices} Rechnungen`)}
          {tile("Zahlungseingänge", chf(data.period.payments), "Erfasste Zahlungen")}
          {tile("Offertvolumen exkl. MWST", chf(data.offers.volume), `${data.offers.count} Offerten · ${data.offers.accepted} angenommen · ${data.offers.pending} ausstehend`, "Offerten")}
        </div>
        <div className="finance-charts">
          <Chart title="Umsatz pro Monat, CHF exkl. MWST" rows={data.months} bars={[{ key: "revenue", name: "Umsatz", color: "#0086a3" }]} />
          <Chart title="Rechnungen und Zahlungen pro Monat, CHF inkl. MWST" rows={data.months} bars={[{ key: "volume", name: "Rechnungsvolumen", color: "#0086a3" }, { key: "payments", name: "Zahlungseingänge", color: "#b8690b" }]} />
        </div>
        <details className="panel finance-figures">
          <summary>Zahlen als Tabelle</summary>
          <List caption="Kennzahlen pro Monat und Jahr" empty="" head={["Zeitraum", "Umsatz CHF", "Rechnungsvolumen CHF", "Zahlungen CHF"]}
            rows={[...data.years.map((y) => ({ ...y, month: y.year })), ...data.months].map((m) => ({ id: m.month, cells: [
              m.month.length === 4 ? <strong key="y">Total {m.month}</strong> : monthName(m.month, true), money(m.revenue), money(m.volume), money(m.payments),
            ] }))} />
        </details>
      </>}
    </>
  );
}
