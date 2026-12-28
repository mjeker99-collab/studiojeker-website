"use client";
import { useCallback, useEffect, useId, useRef, useState, type ReactNode } from "react";
import type { FinanceState } from "@/lib/finance/overview";
import { calculate, money, parseMoney, plain, type Totals } from "@/lib/finance/money";
import { invoiceLabels, offerLabels, orderLabels, unitOptions } from "@/lib/finance/labels";
import Icon from "../Icon";

export type State = FinanceState;
export type ViewProps = {
  state: State;
  target?: string;
  reload: () => Promise<void>;
  onOpen: (section: string, id?: string) => void;
};
export async function call<T = unknown>(path: string, body?: unknown): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`/api/finance/${path}`, body === undefined
      ? { cache: "no-store" }
      : { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  } catch {
    throw new Error("Keine Verbindung. Bitte Internet prüfen und erneut versuchen.");
  }
  const result = await response.json().catch(() => ({ error: "Das hat nicht geklappt. Bitte erneut versuchen." }));
  if (!response.ok) throw new Error(result.error);
  return result as T;
}
export const pdfUrl = (kind: string, id: string, version?: number) =>
  `/api/finance/documents/${kind}/${id}${version ? `?version=${version}` : ""}`;
export const chf = (value: string) => `CHF ${money(value)}`;
export const canEdit = (state: State) => state.role !== "VIEWER";
export const canManage = (state: State) => state.role === "MANAGER";
export const customerName = (state: State, id: string) => state.customers.find((c) => c.id === id)?.name ?? "–";

/** Aktion mit Sperre gegen Doppelklick und verständlicher Rückmeldung. */
export function useAction(reload: () => Promise<void>) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const lock = useRef(false);
  const run = useCallback(
    async (work: () => Promise<unknown>, success = "") => {
      if (lock.current) return false;
      lock.current = true;
      setBusy(true);
      setError("");
      setNotice("");
      try {
        await work();
        await reload();
        setNotice(success);
        return true;
      } catch (e) {
        setError(e instanceof Error ? e.message : "Das hat nicht geklappt.");
        return false;
      } finally {
        lock.current = false;
        setBusy(false);
      }
    },
    [reload],
  );
  return { busy, error, notice, run, setError };
}
export function Messages({ error, notice }: { error?: string; notice?: string }) {
  return (
    <div aria-live="polite">
      {error && <p role="alert" className="error">{error}</p>}
      {notice && <p className="notice">{notice}</p>}
    </div>
  );
}
type Kind = "offer" | "order" | "invoice";
const tones: Record<string, string> = {
  SENT: "info", OPEN: "info", PARTIAL: "info", ACCEPTED: "good", PAID: "good", DONE: "good", OVERDUE: "bad", REJECTED: "bad", EXPIRED: "warn",
};
export function Status({ kind, value }: { kind: Kind; value: string }) {
  const labels: Record<string, string> = { offer: offerLabels, order: orderLabels, invoice: invoiceLabels }[kind];
  return <span className={`finance-status is-${tones[value] ?? "neutral"}`}>{labels[value] ?? value}</span>;
}
export function Back({ children, onClick }: { children: ReactNode; onClick: () => void }) {
  return (
    <button type="button" className="secondary finance-back" onClick={onClick}>
      <Icon name="back" size={18} /> {children}
    </button>
  );
}
export function PdfLink({ href, children = "PDF öffnen" }: { href: string; children?: ReactNode }) {
  return (
    <a className="finance-link-button" href={href} target="_blank" rel="noopener">
      <Icon name="file" size={18} /> {children}
    </a>
  );
}
export function Filters<T extends string>({ label, options, value, onChange }: { label: string; options: [T, string, number?][]; value: T; onChange: (v: T) => void }) {
  return (
    <div className="finance-filters" role="group" aria-label={label}>
      {options.map(([key, text, count]) => (
        <button key={key} type="button" className="chip" aria-pressed={value === key} onClick={() => onChange(key)}>
          {text}{count !== undefined ? ` (${count})` : ""}
        </button>
      ))}
    </div>
  );
}
export function Search({ value, onChange, label }: { value: string; onChange: (v: string) => void; label: string }) {
  return <input type="search" className="finance-search" aria-label={label} placeholder={label} value={value} onChange={(e) => onChange(e.target.value)} />;
}
export const matches = (query: string, ...texts: (string | null | undefined)[]) =>
  texts.join(" ").toLocaleLowerCase("de-CH").includes(query.trim().toLocaleLowerCase("de-CH"));

/** Liste: auf dem Computer Tabelle, auf dem Telefon Karten mit denselben Angaben. */
export function List({ caption, head, rows, empty }: { caption: string; head: string[]; rows: { id: string; cells: ReactNode[] }[]; empty: string }) {
  if (!rows.length) return <p className="finance-empty">{empty}</p>;
  return (
    <div className="table-wrap">
      <table className="finance-table">
        <caption className="sr-only">{caption}</caption>
        <thead><tr>{head.map((h) => <th key={h} scope="col" className={/CHF|Tage|Preis/.test(h) ? "is-number" : ""}>{h}</th>)}</tr></thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.id}>{row.cells.map((c, i) => <td key={i} data-label={head[i]} className={/CHF|Tage|Preis/.test(head[i]) ? "is-number" : ""}>{c}</td>)}</tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export type LineForm = { itemNumber: string; name: string; description: string; quantity: string; unit: string; price: string; discount: string; vatRate: string };
type StoredLine = LineForm & { id: string; position: number; kind: string; net: string };
export const lineForm = (l: StoredLine): LineForm => ({
  itemNumber: l.itemNumber, name: l.name, description: l.description, quantity: plain(l.quantity), unit: l.unit, price: l.price, discount: plain(l.discount), vatRate: plain(l.vatRate),
});
export const lineData = (l: LineForm): LineForm => ({ ...l, quantity: parseMoney(l.quantity), price: parseMoney(l.price), discount: parseMoney(l.discount) || "0" });
export function preview(lines: LineForm[], discount: string): Totals | null {
  try {
    return calculate(lines.map(lineData), parseMoney(discount) || "0");
  } catch {
    return null;
  }
}
export function TotalsView({ totals, discount }: { totals: Totals | null; discount: string }) {
  if (!totals) return <p className="finance-hint" role="status">Bitte Mengen, Preise und Rabatte prüfen. Danach erscheint das Total.</p>;
  return (
    <dl className="finance-totals" aria-label="Zusammenfassung">
      {Number(totals.discountAmount) > 0 && <>
        <div><dt>Zwischentotal</dt><dd>{money(totals.subtotal)}</dd></div>
        <div><dt>Rabatt {plain(parseMoney(discount))} %</dt><dd>-{money(totals.discountAmount)}</dd></div>
      </>}
      <div><dt>Total exkl. MWST</dt><dd>{money(totals.net)}</dd></div>
      {totals.groups.map((g) => <div key={g.rate}><dt>MWST {plain(g.rate)} % auf {money(g.net)}</dt><dd>{money(g.vat)}</dd></div>)}
      <div className="is-total"><dt>Total CHF inkl. MWST</dt><dd>{money(totals.total)}</dd></div>
    </dl>
  );
}
export function LinesView({ lines }: { lines: StoredLine[] }) {
  return (
    <List caption="Positionen" empty="Keine Positionen." head={["Bezeichnung", "Menge", "Preis CHF", "Rabatt", "MWST", "Betrag CHF"]}
      rows={lines.map((l) => ({ id: l.id, cells: [
        <span key="n"><strong>{l.name}</strong>{l.description && <small className="finance-description">{l.description}</small>}</span>,
        `${plain(l.quantity)} ${l.unit}`, money(l.price), Number(l.discount) ? `${plain(l.discount)} %` : "–", `${plain(l.vatRate)} %`, money(l.net),
      ] }))} />
  );
}
export function LineEditor({ state, lines, discount, onLines, onDiscount }: { state: State; lines: LineForm[]; discount: string; onLines: (l: LineForm[]) => void; onDiscount: (v: string) => void }) {
  const units = useId();
  const totals = preview(lines, discount);
  const set = (i: number, patch: Partial<LineForm>) => onLines(lines.map((l, n) => (n === i ? { ...l, ...patch } : l)));
  const move = (i: number, by: number) => {
    const next = [...lines];
    [next[i], next[i + by]] = [next[i + by], next[i]];
    onLines(next);
  };
  const blank: LineForm = { itemNumber: "", name: "", description: "", quantity: "1", unit: "Stück", price: "0.00", discount: "0", vatRate: state.settings.vatRates[0] };
  const items = state.items.filter((i) => !i.archivedAt);
  const categories = [...new Set(items.map((i) => i.category))];
  return (
    <section className="finance-lines" aria-label="Positionen">
      <h3>Positionen</h3>
      <datalist id={units}>{unitOptions.map((u) => <option key={u} value={u} />)}</datalist>
      {lines.map((line, i) => {
        const n = i + 1;
        return (
          <fieldset key={i} className="finance-line">
            <legend>Position {n}</legend>
            <label className="is-name">Bezeichnung<input value={line.name} maxLength={250} onChange={(e) => set(i, { name: e.target.value })} /></label>
            <label>Menge<input inputMode="decimal" value={line.quantity} onChange={(e) => set(i, { quantity: e.target.value })} /></label>
            <label>Einheit<input list={units} value={line.unit} maxLength={30} onChange={(e) => set(i, { unit: e.target.value })} /></label>
            <label>Einzelpreis CHF<input inputMode="decimal" value={line.price} onChange={(e) => set(i, { price: e.target.value })} /></label>
            <label>Rabatt %<input inputMode="decimal" value={line.discount} onChange={(e) => set(i, { discount: e.target.value })} /></label>
            <label>MWST<select value={line.vatRate} onChange={(e) => set(i, { vatRate: e.target.value })}>
              {[...new Set([...state.settings.vatRates, line.vatRate])].map((r) => <option key={r} value={r}>{r} %</option>)}
            </select></label>
            <p className="finance-line-net"><span>Betrag</span> <strong>{totals ? money(totals.lines[i]) : "–"}</strong></p>
            <details open={line.description ? true : undefined}>
              <summary>Beschreibung</summary>
              <textarea aria-label={`Beschreibung Position ${n}`} rows={3} maxLength={4000} value={line.description} onChange={(e) => set(i, { description: e.target.value })} />
            </details>
            <div className="finance-line-actions">
              <button type="button" className="secondary" disabled={!i} aria-label={`Position ${n} nach oben`} onClick={() => move(i, -1)}>↑</button>
              <button type="button" className="secondary" disabled={i === lines.length - 1} aria-label={`Position ${n} nach unten`} onClick={() => move(i, 1)}>↓</button>
              <button type="button" className="secondary" aria-label={`Position ${n} entfernen`} onClick={() => onLines(lines.filter((_, k) => k !== i))}>Entfernen</button>
            </div>
          </fieldset>
        );
      })}
      <div className="finance-add">
        {items.length > 0 && (
          <label>Aus dem Leistungskatalog
            <select value="" onChange={(e) => {
              const item = items.find((x) => x.id === e.target.value);
              if (item) onLines([...lines, { itemNumber: item.number, name: item.name, description: item.description, quantity: "1", unit: item.unit, price: item.price, discount: "0", vatRate: plain(item.vatRate) }]);
            }}>
              <option value="">Leistung hinzufügen …</option>
              {categories.map((c) => <optgroup key={c} label={c}>{items.filter((i) => i.category === c).map((i) => <option key={i.id} value={i.id}>{i.name} · {chf(i.price)} / {i.unit}</option>)}</optgroup>)}
            </select>
          </label>
        )}
        <button type="button" className="secondary" onClick={() => onLines([...lines, blank])}>Freie Position hinzufügen</button>
      </div>
      <div className="finance-sum">
        <label>Gesamtrabatt %<input inputMode="decimal" value={discount} onChange={(e) => onDiscount(e.target.value)} /></label>
        <TotalsView totals={totals} discount={discount} />
      </div>
    </section>
  );
}
/** Kunde aus der bestehenden StudioONE-Liste; Neue landen in derselben Liste. */
export function CustomerSelect({ state, value, onChange, reload, disabled }: { state: State; value: string; onChange: (id: string) => void; reload: () => Promise<void>; disabled?: boolean }) {
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState("");
  const { busy, error, run } = useAction(reload);
  const customer = state.customers.find((c) => c.id === value);
  const incomplete = customer && !(customer.billing?.street && customer.billing.zip && customer.billing.city);
  return (
    <div className="finance-customer">
      <label>Kunde
        <select required disabled={disabled} value={value} onChange={(e) => onChange(e.target.value)}>
          <option value="">Bitte wählen …</option>
          {state.customers.filter((c) => c.status === "ACTIVE" || c.id === value).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
      </label>
      {!disabled && !adding && <button type="button" className="secondary" onClick={() => setAdding(true)}>Neuer Kunde</button>}
      {adding && (
        <div className="finance-inline">
          <label>Firma oder Name<input value={name} maxLength={250} onChange={(e) => setName(e.target.value)} /></label>
          <button type="button" className="secondary" disabled={busy || !name.trim()} onClick={() => run(async () => {
            const created = await call<{ id: string }>("customers", { name });
            onChange(created.id);
            setAdding(false);
            setName("");
          })}>Hinzufügen</button>
          <button type="button" className="secondary" onClick={() => setAdding(false)}>Abbrechen</button>
        </div>
      )}
      <Messages error={error} />
      {incomplete && <p className="finance-hint">Die Rechnungsadresse fehlt noch. Ergänze sie unter Stammdaten, Kunden.</p>}
    </div>
  );
}

/**
 * Entwürfe speichern sich selbst. Speichervorgänge laufen nacheinander; flush()
 * wartet vor Versand oder Abschluss, bis der letzte Stand auf dem Server liegt.
 */
export function useDraft<T>(initial: T, start: { id?: string; revision?: number }, path: string, convert: (v: T) => unknown, ready: (v: T) => boolean) {
  const [value, setValue] = useState(initial);
  const [status, setStatus] = useState<"new" | "saved" | "dirty" | "saving" | "failed">(start.id ? "saved" : "new");
  const [error, setError] = useState("");
  const [id, setId] = useState(start.id);
  const ref = useRef({ value: initial, saved: JSON.stringify(initial), id: start.id, revision: start.revision, chain: Promise.resolve(true), convert, ready });
  useEffect(() => {
    ref.current.convert = convert;
    ref.current.ready = ready;
  });
  const flush = useCallback(() => {
    const r = ref.current;
    r.chain = r.chain.then(async () => {
      const text = JSON.stringify(r.value);
      if (text === r.saved && r.id) return true;
      if (!r.ready(r.value)) return false;
      setStatus("saving");
      try {
        const result = await call<{ id: string; revision: number }>(r.id ? `${path}/${r.id}` : path, { ...(r.id ? { revision: r.revision } : {}), data: r.convert(r.value) });
        Object.assign(r, { id: result.id, revision: result.revision, saved: text });
        setId(result.id);
        setError("");
        setStatus(JSON.stringify(r.value) === text ? "saved" : "dirty");
        return true;
      } catch (e) {
        setError(e instanceof Error ? e.message : "Speichern nicht möglich.");
        setStatus("failed");
        return false;
      }
    });
    return r.chain;
  }, [path]);
  const change = useCallback((patch: Partial<T>) => {
    ref.current.value = { ...ref.current.value, ...patch };
    setValue(ref.current.value);
    setStatus("dirty");
  }, []);
  useEffect(() => {
    if (status !== "dirty") return;
    const timer = setTimeout(() => void flush(), 1200);
    return () => clearTimeout(timer);
  }, [value, status, flush]);
  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => {
      if (JSON.stringify(ref.current.value) !== ref.current.saved) e.preventDefault();
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, []);
  return { value, change, status, error, id, flush, revision: () => ref.current.revision, currentId: () => ref.current.id };
}
export function SaveStatus({ status, error, hint }: { status: string; error: string; hint: string }) {
  return (
    <p className="finance-save" data-state={status} role="status">
      {{ new: hint, saved: "Gespeichert", dirty: "Änderungen werden gleich gespeichert", saving: "Wird gespeichert …", failed: `Nicht gespeichert: ${error}` }[status]}
    </p>
  );
}
export function Field({ label, children, hint }: { label: string; children: ReactNode; hint?: string }) {
  return <label>{label}{children}{hint && <small>{hint}</small>}</label>;
}
