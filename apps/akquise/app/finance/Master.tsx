"use client";
import { useEffect, useState } from "react";
import { categories, roleLabels, unitOptions } from "@/lib/finance/labels";
import { money, parseMoney, plain } from "@/lib/finance/money";
import { Back, call, canEdit, canManage, Field, Filters, List, matches, Messages, Search, useAction, type State, type ViewProps } from "./shared";

type Area = "customers" | "items" | "company" | "access";
export default function Master(props: ViewProps) {
  const manage = canManage(props.state);
  const [area, setArea] = useState<Area>(props.state.settings.companyName ? "items" : "company");
  return (
    <section className="panel finance-panel">
      <Filters label="Bereich" value={area} onChange={setArea} options={[["items", "Leistungskatalog"], ["customers", "Kunden"], ["company", "Eigene Firma"], ...(manage ? [["access", "Zugriffe und Protokoll"] as [Area, string]] : [])]} />
      {area === "items" && <Items {...props} />}
      {area === "customers" && <Customers {...props} />}
      {area === "company" && <Company {...props} />}
      {area === "access" && manage && <Access />}
    </section>
  );
}
function Items({ state, reload }: ViewProps) {
  type Item = State["items"][number];
  const blank = { number: "", name: "", description: "", unit: "Stunde", price: "", vatRate: state.settings.vatRates[0], category: categories[0] as string };
  const [editing, setEditing] = useState<Item | "new" | null>(null);
  const [form, setForm] = useState(blank);
  const [query, setQuery] = useState("");
  const [archived, setArchived] = useState(false);
  const { busy, error, notice, run } = useAction(reload);
  const set = (patch: Partial<typeof form>) => setForm({ ...form, ...patch });
  if (editing) return (
    <form onSubmit={(e) => {
      e.preventDefault();
      const item = editing === "new" ? null : editing;
      void run(() => call(item ? `items/${item.id}` : "items", { ...(item ? { revision: item.revision } : {}), data: { ...form, price: parseMoney(form.price) } }), "Leistung gespeichert.").then((ok) => ok && setEditing(null));
    }}>
      <Back onClick={() => setEditing(null)}>Leistungskatalog</Back>
      <h2>{editing === "new" ? "Neue Leistung" : "Leistung bearbeiten"}</h2>
      <Messages error={error} />
      <fieldset className="finance-form" disabled={busy}>
        <div className="finance-grid">
          <Field label="Artikelnummer"><input required maxLength={40} value={form.number} onChange={(e) => set({ number: e.target.value })} /></Field>
          <Field label="Kategorie"><select value={form.category} onChange={(e) => set({ category: e.target.value })}>{[...new Set([...categories, form.category])].map((c) => <option key={c}>{c}</option>)}</select></Field>
        </div>
        <Field label="Bezeichnung"><input required maxLength={250} value={form.name} onChange={(e) => set({ name: e.target.value })} /></Field>
        <Field label="Beschreibung"><textarea rows={3} maxLength={4000} value={form.description} onChange={(e) => set({ description: e.target.value })} /></Field>
        <div className="finance-grid">
          <Field label="Einheit"><input required list="finance-units" maxLength={30} value={form.unit} onChange={(e) => set({ unit: e.target.value })} /></Field>
          <Field label="Einzelpreis CHF exkl. MWST"><input required inputMode="decimal" value={form.price} onChange={(e) => set({ price: e.target.value })} /></Field>
          <Field label="MWST"><select value={form.vatRate} onChange={(e) => set({ vatRate: e.target.value })}>{state.settings.vatRates.map((r) => <option key={r} value={r}>{r} %</option>)}</select></Field>
        </div>
        <datalist id="finance-units">{unitOptions.map((u) => <option key={u} value={u} />)}</datalist>
      </fieldset>
      <div className="finance-bar"><button disabled={busy}>Leistung speichern</button></div>
    </form>
  );
  const rows = state.items.filter((i) => !!i.archivedAt === archived && matches(query, i.number, i.name, i.category));
  return <>
    <div className="finance-head">
      <Search value={query} onChange={setQuery} label="Leistung suchen" />
      {canEdit(state) && <button type="button" onClick={() => { setForm(blank); setEditing("new"); }}>Neue Leistung</button>}
    </div>
    <Messages error={error} notice={notice} />
    <List caption="Leistungskatalog" empty={archived ? "Nichts archiviert." : "Noch keine Leistungen erfasst."} head={["Leistung", "Kategorie", "Einheit", "MWST", "Preis CHF", ...(canEdit(state) ? ["Bearbeiten"] : [])]}
      rows={rows.map((i) => ({ id: i.id, cells: [
        <span key="n"><strong>{i.name}</strong><small className="finance-description">{i.number}</small></span>, i.category, i.unit, `${plain(i.vatRate)} %`, money(i.price),
        ...(canEdit(state) ? [<span key="a" className="finance-row-actions">
          {!archived && <button type="button" className="secondary" aria-label={`${i.name} ändern`} onClick={() => { setForm({ number: i.number, name: i.name, description: i.description, unit: i.unit, price: i.price, vatRate: plain(i.vatRate), category: i.category }); setEditing(i); }}>Ändern</button>}
          <button type="button" className="secondary" disabled={busy} aria-label={`${i.name} ${archived ? "wiederherstellen" : "archivieren"}`} onClick={() => run(() => call(`items/${i.id}/archive`, { revision: i.revision, archived: !archived }))}>{archived ? "Wiederherstellen" : "Archivieren"}</button>
        </span>] : []),
      ] }))} />
    <label className="check"><input type="checkbox" checked={archived} onChange={(e) => setArchived(e.target.checked)} /> Archivierte Leistungen anzeigen</label>
  </>;
}
const emptyBilling = { customerNumber: "", billingName: "", addition: "", street: "", houseNumber: "", zip: "", city: "", country: "CH", deliveryDiffers: false, deliveryName: "", deliveryStreet: "", deliveryHouse: "", deliveryZip: "", deliveryCity: "", deliveryCountry: "CH", invoiceEmail: "", vatNumber: "", paymentDays: null as number | null };
function Customers({ state, reload, onOpen }: ViewProps) {
  const [editing, setEditing] = useState("");
  const [importing, setImporting] = useState(false);
  const [form, setForm] = useState(emptyBilling);
  const [query, setQuery] = useState("");
  const { busy, error, notice, run } = useAction(reload);
  const customer = state.customers.find((c) => c.id === editing);
  const set = (patch: Partial<typeof form>) => setForm({ ...form, ...patch });
  const input = (label: string, key: keyof typeof form, max: number, required = false) => (
    <Field label={label}><input required={required} maxLength={max} value={String(form[key] ?? "")} onChange={(e) => set({ [key]: e.target.value })} /></Field>
  );
  if (importing) return <Import reload={reload} onClose={() => setImporting(false)} />;
  if (customer) return (
    <form onSubmit={(e) => {
      e.preventDefault();
      void run(() => call(`customers/${customer.id}`, { revision: customer.billing?.revision ?? 0, data: form }), "Rechnungsangaben gespeichert.").then((ok) => ok && setEditing(""));
    }}>
      <Back onClick={() => setEditing("")}>Kunden</Back>
      <h2>{customer.name}</h2>
      <Messages error={error} />
      <fieldset className="finance-form" disabled={busy || !canEdit(state)}>
        <h3>Rechnungsadresse</h3>
        <div className="finance-grid">
          <Field label="Name auf der Rechnung" hint={`Leer lassen für «${customer.name}»`}><input maxLength={70} value={form.billingName} onChange={(e) => set({ billingName: e.target.value })} /></Field>
          {input("Zusatz, z. B. Abteilung", "addition", 70)}
        </div>
        <div className="finance-grid">{input("Strasse", "street", 70, true)}{input("Hausnummer", "houseNumber", 16)}{input("PLZ", "zip", 16, true)}{input("Ort", "city", 35, true)}{input("Land", "country", 2, true)}</div>
        <label className="check"><input type="checkbox" checked={form.deliveryDiffers} onChange={(e) => set({ deliveryDiffers: e.target.checked })} /> Andere Lieferadresse</label>
        {form.deliveryDiffers && <div className="finance-grid">{input("Lieferung an", "deliveryName", 70)}{input("Strasse (Lieferung)", "deliveryStreet", 70, true)}{input("Hausnummer (Lieferung)", "deliveryHouse", 16)}{input("PLZ (Lieferung)", "deliveryZip", 16, true)}{input("Ort (Lieferung)", "deliveryCity", 35, true)}{input("Land (Lieferung)", "deliveryCountry", 2, true)}</div>}
        <h3>Weitere Angaben</h3>
        <div className="finance-grid">
          {input("Kundennummer", "customerNumber", 40)}
          <Field label="E-Mail für Rechnungen"><input type="email" maxLength={254} value={form.invoiceEmail} onChange={(e) => set({ invoiceEmail: e.target.value })} /></Field>
          {input("MWST-Nummer", "vatNumber", 40)}
          <Field label="Zahlungsfrist in Tagen" hint={`Leer lassen für ${state.settings.paymentDays} Tage`}><input type="number" min={0} max={365} value={form.paymentDays ?? ""} onChange={(e) => set({ paymentDays: e.target.value === "" ? null : Number(e.target.value) })} /></Field>
        </div>
      </fieldset>
      {canEdit(state) && <div className="finance-bar"><button disabled={busy}>Angaben speichern</button></div>}
    </form>
  );
  return <>
    <div className="finance-head">
      <Search value={query} onChange={setQuery} label="Kunde suchen" />
      {canManage(state) && <button type="button" className="secondary" onClick={() => setImporting(true)}>Kundenliste importieren</button>}
    </div>
    <p className="finance-hint">Das ist die gemeinsame Kundenliste von StudioONE. Name und Ansprechperson änderst du unter Projekte, Kunden.{" "}
      <button type="button" className="contact-link" onClick={() => onOpen("Kunden")}>Dorthin wechseln</button></p>
    <Messages notice={notice} />
    <List caption="Kunden" empty="Kein Kunde gefunden." head={["Kunde", "Rechnungsadresse", "Kundennummer", "Zahlungsfrist"]}
      rows={state.customers.filter((c) => matches(query, c.name, c.billing?.customerNumber, c.billing?.city)).map((c) => ({ id: c.id, cells: [
        <button key="b" type="button" className="contact-link finance-open" onClick={() => { const b = c.billing; setForm(b ? (Object.fromEntries(Object.keys(emptyBilling).map((k) => [k, b[k as keyof typeof b]])) as typeof emptyBilling) : emptyBilling); setEditing(c.id); }}><strong>{c.name}</strong></button>,
        c.billing?.city ? `${c.billing.street} ${c.billing.houseNumber}, ${c.billing.zip} ${c.billing.city}` : <span key="m" className="finance-status is-warn">Fehlt noch</span>,
        c.billing?.customerNumber || "–", `${c.billing?.paymentDays ?? state.settings.paymentDays} Tage`,
      ] }))} />
  </>;
}
type Result = { confirmed: boolean; created: number; updated: number; skipped: number; rows: { row: number; name: string; status: string; note: string }[] };
function Import({ reload, onClose }: { reload: () => Promise<void>; onClose: () => void }) {
  const [text, setText] = useState("");
  const [result, setResult] = useState<Result | null>(null);
  const { busy, error, run } = useAction(reload);
  const send = (value: string, confirm: boolean) => run(async () => setResult(await call<Result>("customers/import", { text: value, confirm })));
  return <>
    <Back onClick={onClose}>Kunden</Back>
    <h2>Kundenliste importieren</h2>
    <p>Wähle eine CSV-Datei, zum Beispiel einen Kontaktexport aus Bexio. Nötig ist die Spalte «Firma» oder «Name». Erkannt werden auch Strasse, Hausnummer, PLZ, Ort, Land, Kundennummer, E-Mail und MWST-Nummer. Zuerst siehst du eine Vorschau. Bestehende Rechnungsadressen bleiben unverändert.</p>
    <Messages error={error} />
    <Field label="CSV-Datei"><input type="file" accept=".csv,text/csv" disabled={busy} onChange={async (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      const bytes = await file.arrayBuffer();
      // Ältere Excel-Exporte sind nicht UTF-8.
      let value: string;
      try { value = new TextDecoder("utf-8", { fatal: true }).decode(bytes); } catch { value = new TextDecoder("windows-1252").decode(bytes); }
      setResult(null);
      setText(value);
      void send(value, false);
    }} /></Field>
    {result && <>
      <p role="status" className="finance-hint is-box">{result.confirmed ? "Übernommen" : "Vorschau"}: {result.created} neu, {result.updated} ergänzt, {result.skipped} übersprungen.</p>
      {!result.confirmed && result.created + result.updated > 0 && <button type="button" disabled={busy} onClick={() => send(text, true)}>{result.created + result.updated} Kunden übernehmen</button>}
      <List caption="Vorschau" empty="" head={["Zeile", "Kunde", "Ergebnis"]} rows={result.rows.map((r) => ({ id: String(r.row), cells: [r.row, r.name || "–", `${{ NEW: "Neu", UPDATE: "Ergänzt", SKIP: "Übersprungen" }[r.status]}${r.note ? `: ${r.note}` : ""}`] }))} />
    </>}
  </>;
}
function Company({ state, reload }: ViewProps) {
  const s = state.settings;
  const [form, setForm] = useState({
    companyName: s.companyName, street: s.street, houseNumber: s.houseNumber, zip: s.zip, city: s.city, country: s.country, vatNumber: s.vatNumber, iban: s.iban.replace(/(.{4})(?=.)/g, "$1 "), bankName: s.bankName,
    email: s.email, phone: s.phone, website: s.website, paymentDays: s.paymentDays, offerDays: s.offerDays, vatRates: s.vatRates.join(", "), paymentTerms: s.paymentTerms, offerNote: s.offerNote, invoiceNote: s.invoiceNote,
  });
  const { busy, error, notice, run } = useAction(reload);
  const set = (patch: Partial<typeof form>) => setForm({ ...form, ...patch });
  const input = (label: string, key: keyof typeof form, max: number, hint?: string) => <Field label={label} hint={hint}><input maxLength={max} value={String(form[key])} onChange={(e) => set({ [key]: e.target.value })} /></Field>;
  return (
    <form onSubmit={(e) => {
      e.preventDefault();
      void run(() => call("settings", { revision: s.revision, data: { ...form, vatRates: form.vatRates.split(/[,;]\s+|\s+/).map(parseMoney).filter(Boolean) } }), "Gespeichert. Bereits abgeschlossene Belege bleiben unverändert.");
    }}>
      <Messages error={error} notice={notice} />
      <fieldset className="finance-form" disabled={busy || !canManage(state)}>
        <h3>Firma</h3>
        <div className="finance-grid">{input("Firmenname", "companyName", 70)}{input("Strasse", "street", 70)}{input("Hausnummer", "houseNumber", 16)}{input("PLZ", "zip", 16)}{input("Ort", "city", 35)}{input("Land", "country", 2)}{input("E-Mail", "email", 254)}{input("Telefon", "phone", 40)}{input("Website", "website", 200)}</div>
        <h3>Zahlung und MWST</h3>
        <div className="finance-grid">
          {input("IBAN oder QR-IBAN", "iban", 40, "Mit QR-IBAN entsteht eine QR-Referenz, sonst eine Creditor Reference")}{input("Bank", "bankName", 100)}{input("MWST-Nummer", "vatNumber", 40, "CHE-123.456.789 MWST")}
          {input("MWST-Sätze in %", "vatRates", 60, "Der erste Satz ist die Vorgabe")}
          <Field label="Zahlungsfrist in Tagen"><input type="number" min={0} max={365} required value={form.paymentDays} onChange={(e) => set({ paymentDays: Number(e.target.value) })} /></Field>
          <Field label="Offerten gültig, Tage"><input type="number" min={1} max={365} required value={form.offerDays} onChange={(e) => set({ offerDays: Number(e.target.value) })} /></Field>
        </div>
        <h3>Standardtexte</h3>
        <Field label="Zahlungsbedingungen"><textarea rows={2} maxLength={1000} value={form.paymentTerms} onChange={(e) => set({ paymentTerms: e.target.value })} /></Field>
        <Field label="Schlusstext auf Offerten"><textarea rows={2} maxLength={2000} value={form.offerNote} onChange={(e) => set({ offerNote: e.target.value })} /></Field>
        <Field label="Schlusstext auf Rechnungen"><textarea rows={2} maxLength={2000} value={form.invoiceNote} onChange={(e) => set({ invoiceNote: e.target.value })} /></Field>
      </fieldset>
      {canManage(state) ? <div className="finance-bar"><button disabled={busy}>Firmenangaben speichern</button></div> : <p className="finance-hint">Ändern darf, wer Finanzverantwortung hat.</p>}
    </form>
  );
}
const actions: Record<string, string> = {
  OFFER_CREATED: "Offerte erstellt", OFFER_SENT: "Offerte fertiggestellt", OFFER_REVISED: "Offerte überarbeitet", OFFER_ACCEPTED: "Offerte angenommen", OFFER_REJECTED: "Offerte abgelehnt", OFFER_CONVERTED: "Offerte umgewandelt", OFFER_DELETED: "Offertentwurf gelöscht",
  ORDER_CREATED: "Auftrag erstellt", ORDER_UPDATED: "Auftrag geändert", ORDER_CONFIRMED: "Auftragsbestätigung erstellt", ORDER_DONE: "Auftrag abgeschlossen", ORDER_OPEN: "Auftrag wieder geöffnet", ORDER_CANCELLED: "Auftrag storniert",
  INVOICE_CREATED: "Rechnungsentwurf erstellt", INVOICE_FINALIZED: "Rechnung abgeschlossen", INVOICE_VOIDED: "Rechnung storniert", INVOICE_MARKED_SENT: "Rechnung als versendet vermerkt", INVOICE_DRAFT_DELETED: "Rechnungsentwurf gelöscht",
  CREDIT_CREATED: "Gutschrift vorbereitet", CREDIT_FINALIZED: "Gutschrift abgeschlossen", PAYMENT_ADDED: "Zahlung erfasst", PAYMENT_VOIDED: "Zahlung ungültig gemacht", REMINDER_PREPARED: "Mahnung vorbereitet", RECURRING_SAVED: "Abonnement gespeichert",
  SETTINGS_UPDATED: "Firmenangaben geändert", ITEM_SAVED: "Leistung gespeichert", ITEM_ARCHIVED: "Leistung archiviert", ITEM_RESTORED: "Leistung wiederhergestellt", CUSTOMER_BILLING_SAVED: "Rechnungsadresse gespeichert", CUSTOMER_CREATED: "Kunde erfasst", CUSTOMERS_IMPORTED: "Kundenliste importiert",
  ACCESS_CHANGED: "Zugriff geändert", EXPORTED: "CSV exportiert", DOCUMENT_DAMAGED: "Beschädigtes Dokument erkannt",
};
function Access() {
  type User = { id: string; name: string; email: string; role: string };
  type Entry = { id: string; createdAt: string; userName: string; action: string; detail: Record<string, unknown> };
  const [data, setData] = useState<{ users: User[]; audit: Entry[] } | null>(null);
  const load = async () => setData({ users: await call<User[]>("access"), audit: await call<Entry[]>("audit") });
  const { busy, error, notice, run, setError } = useAction(load);
  useEffect(() => {
    let active = true;
    Promise.all([call<User[]>("access"), call<Entry[]>("audit")]).then(([users, audit]) => active && setData({ users, audit }), (e: Error) => active && setError(e.message));
    return () => { active = false; };
  }, [setError]);
  if (!data) return <Messages error={error} />;
  return <>
    <h2>Wer darf was?</h2>
    <p>Lesen: alles ansehen. Bearbeiten: Offerten, Aufträge und Rechnungsentwürfe. Finanzverantwortung: zusätzlich abschliessen, stornieren, Zahlungen, Mahnungen, Export und diese Einstellungen.</p>
    <Messages error={error} notice={notice} />
    <List caption="Zugriffe" empty="" head={["Person", "E-Mail", "Zugriff"]} rows={data.users.map((u) => ({ id: u.id, cells: [u.name, u.email,
      <select key="r" aria-label={`Zugriff für ${u.name}`} disabled={busy} value={u.role} onChange={(e) => run(() => call("access", { userId: u.id, role: e.target.value }), "Zugriff geändert.")}><option value="">Kein Zugriff</option>{Object.entries(roleLabels).map(([k, t]) => <option key={k} value={k}>{t}</option>)}</select>] }))} />
    <h2>Protokoll</h2>
    <List caption="Protokoll, letzte 200 Einträge" empty="Noch keine Einträge." head={["Zeitpunkt", "Person", "Was", "Beleg"]} rows={data.audit.map((a) => ({ id: a.id, cells: [
      new Date(a.createdAt).toLocaleString("de-CH", { timeZone: "Europe/Zurich", dateStyle: "short", timeStyle: "short" }), a.userName, actions[a.action] ?? a.action, String(a.detail.number ?? a.detail.invoice ?? a.detail.title ?? "–"),
    ] }))} />
  </>;
}
