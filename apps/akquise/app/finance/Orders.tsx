"use client";
import { useState } from "react";
import { orderLabels, swissDate } from "@/lib/finance/labels";
import { compare, money, parseMoney, plain } from "@/lib/finance/money";
import { Back, call, canEdit, chf, customerName, CustomerSelect, Field, Filters, LineEditor, lineData, lineForm, LinesView, List, matches, Messages, PdfLink, pdfUrl, preview, Search, Status, TotalsView, useAction, type LineForm, type State, type ViewProps } from "./shared";
import { kindLabels } from "@/lib/finance/labels";

type Order = State["orders"][number];
const share = (o: Order) => (Number(o.net) > 0 ? Math.min(100, Math.round((Number(o.billing.billed) / Number(o.net)) * 100)) : 0);
export function Progress({ order }: { order: Order }) {
  return (
    <span className="finance-progress">
      <span className="finance-progress-track" aria-hidden="true"><span style={{ width: `${share(order)}%` }} /></span>
      <span>{share(order)} % verrechnet</span>
    </span>
  );
}
export default function Orders(props: ViewProps) {
  const { state, target, onOpen } = props;
  const [filter, setFilter] = useState<"ALL" | keyof typeof orderLabels>("OPEN");
  const [query, setQuery] = useState("");
  const order = state.orders.find((o) => o.id === target);
  if (target === "new") return <Editor {...props} onClose={() => onOpen("Aufträge")} />;
  if (order) return <Detail {...props} order={order} />;
  const rows = state.orders.filter((o) => (filter === "ALL" || o.status === filter) && matches(query, o.number, o.title, customerName(state, o.customerId)));
  return (
    <section className="panel finance-panel">
      <div className="finance-head">
        <Search value={query} onChange={setQuery} label="Auftrag suchen" />
        {canEdit(state) && <button type="button" onClick={() => onOpen("Aufträge", "new")}>Neuer Auftrag</button>}
      </div>
      <Filters label="Status" value={filter} onChange={setFilter} options={[["OPEN", "In Arbeit", state.orders.filter((o) => o.status === "OPEN").length], ["DONE", "Abgeschlossen"], ["CANCELLED", "Storniert"], ["ALL", "Alle"]]} />
      <List caption="Aufträge" empty={state.orders.length ? "Kein Auftrag für diese Auswahl." : "Noch keine Aufträge. Eine angenommene Offerte wird mit einem Klick zum Auftrag."} head={["Auftrag", "Kunde", "Termin", "Stand", "Auftragswert CHF exkl. MWST"]}
        rows={rows.map((o) => ({ id: o.id, cells: [
          <button key="b" type="button" className="contact-link finance-open" onClick={() => onOpen("Aufträge", o.id)}><strong>{o.number}</strong><small>{o.title}</small></button>,
          customerName(state, o.customerId), swissDate(o.dueOn), o.status === "OPEN" ? <Progress key="p" order={o} /> : <Status key="s" kind="order" value={o.status} />, money(o.net),
        ] }))} />
    </section>
  );
}
function Editor({ state, order, reload, onOpen, onClose }: ViewProps & { order?: Order; onClose: () => void }) {
  const locked = !!order && order.billing.count > 0;
  const [form, setForm] = useState({
    customerId: order?.customerId ?? "", title: order?.title ?? "", notes: order?.notes ?? "", paymentTerms: order?.paymentTerms ?? state.settings.paymentTerms,
    orderedOn: order?.orderedOn ?? state.today, startsOn: order?.startsOn ?? "", dueOn: order?.dueOn ?? "", responsibleId: order?.responsibleId ?? "",
    project: order?.projectKind ? `${order.projectKind}:${order.projectId}` : "", discount: plain(order?.discount ?? "0"), lines: (order?.lines.map(lineForm) ?? []) as LineForm[],
  });
  const { busy, error, run } = useAction(reload);
  const set = (patch: Partial<typeof form>) => setForm({ ...form, ...patch });
  const projects = state.projects.filter((p) => !form.customerId || !p.customerId || p.customerId === form.customerId || form.project === `${p.kind}:${p.id}`);
  return (
    <form className={order ? "finance-edit" : "panel finance-panel"} onSubmit={(e) => {
      e.preventDefault();
      const { project, ...rest } = form;
      const [projectKind = "", projectId = ""] = project.split(":");
      let id = "";
      void run(async () => {
        id = (await call<{ id: string }>(order ? `orders/${order.id}` : "orders", {
          ...(order ? { revision: order.revision } : {}),
          data: { ...rest, startsOn: form.startsOn || null, dueOn: form.dueOn || null, responsibleId: form.responsibleId || null, projectKind, projectId, discount: parseMoney(form.discount) || "0", lines: form.lines.map(lineData) },
        })).id;
      }).then((ok) => { if (ok) { if (order) onClose(); else onOpen("Aufträge", id); } });
    }}>
      {!order && <><div className="finance-head"><Back onClick={onClose}>Alle Aufträge</Back></div><h2>Neuer Auftrag</h2></>}
      <Messages error={error} />
      <fieldset className="finance-form" disabled={busy}>
        <CustomerSelect state={state} value={form.customerId} reload={reload} disabled={locked} onChange={(customerId) => set({ customerId })} />
        <Field label="Projektbezeichnung"><input required value={form.title} maxLength={250} onChange={(e) => set({ title: e.target.value })} /></Field>
        <div className="finance-grid">
          <Field label="StudioONE-Projekt"><select value={form.project} onChange={(e) => set({ project: e.target.value })}><option value="">Nicht zugeordnet</option>{projects.map((p) => <option key={p.id} value={`${p.kind}:${p.id}`}>{p.title} ({p.label})</option>)}</select></Field>
          <Field label="Verantwortlich"><select value={form.responsibleId} onChange={(e) => set({ responsibleId: e.target.value })}><option value="">Noch offen</option>{state.team.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</select></Field>
          <Field label="Auftragsdatum"><input type="date" required value={form.orderedOn} onChange={(e) => set({ orderedOn: e.target.value })} /></Field>
          <Field label="Beginn"><input type="date" value={form.startsOn} onChange={(e) => set({ startsOn: e.target.value })} /></Field>
          <Field label="Termin"><input type="date" value={form.dueOn} onChange={(e) => set({ dueOn: e.target.value })} /></Field>
        </div>
        {locked ? <p className="finance-hint">Kunde, Positionen und Rabatt sind fest, weil bereits Rechnungen bestehen.</p>
          : <LineEditor state={state} lines={form.lines} discount={form.discount} onLines={(lines) => set({ lines })} onDiscount={(discount) => set({ discount })} />}
        <div className="finance-grid">
          <Field label="Zahlungsbedingungen"><textarea rows={2} maxLength={1000} value={form.paymentTerms} onChange={(e) => set({ paymentTerms: e.target.value })} /></Field>
          <Field label="Bemerkungen (optional)"><textarea rows={2} maxLength={4000} value={form.notes} onChange={(e) => set({ notes: e.target.value })} /></Field>
        </div>
      </fieldset>
      <div className="finance-bar">
        {order && <button type="button" className="secondary" onClick={onClose}>Abbrechen</button>}
        <button disabled={busy || !form.customerId || !form.lines.length}>Auftrag speichern</button>
      </div>
    </form>
  );
}
function Billing({ order, reload, onOpen, onClose }: ViewProps & { order: Order; onClose: () => void }) {
  const lines = order.lines.filter((l) => Number(order.billing.quantities[l.id]) > 0);
  const [mode, setMode] = useState<"REST" | "PARTIAL" | "DEPOSIT">("REST");
  const [percent, setPercent] = useState("30");
  const [amount, setAmount] = useState("");
  const [quantities, setQuantities] = useState<Record<string, string>>({});
  const { busy, error, run } = useAction(reload);
  const first = !order.billing.count;
  const chosen = lines.filter((l) => Number(parseMoney(quantities[l.id] || "0")) > 0);
  const partial = preview(chosen.map((l) => ({ ...lineForm(l), quantity: quantities[l.id] })), order.discount);
  return (
    <form className="finance-box" onSubmit={(e) => {
      e.preventDefault();
      let id = "";
      const body = mode === "REST" ? {} : mode === "DEPOSIT" ? (amount.trim() ? { amount: parseMoney(amount) } : { percent: parseMoney(percent) })
        : { quantities: Object.fromEntries(Object.entries(quantities).filter(([, q]) => q.trim()).map(([k, q]) => [k, parseMoney(q)])) };
      void run(async () => { id = (await call<{ invoiceId: string }>(`orders/${order.id}/bill`, { revision: order.revision, mode, ...body })).invoiceId; }).then((ok) => ok && onOpen("Rechnungen", id));
    }}>
      <h3>Was möchtest du verrechnen?</h3>
      <Messages error={error} />
      <fieldset className="finance-choice" disabled={busy}>
        <legend className="sr-only">Art der Rechnung</legend>
        <label><input type="radio" name="mode" checked={mode === "REST"} onChange={() => setMode("REST")} /> <span><strong>{first ? "Den ganzen Auftrag" : "Den Rest (Schlussrechnung)"}</strong><small>{chf(order.billing.remaining)} exkl. MWST{Number(order.billing.deposit) > 0 ? `, Akonto von ${chf(order.billing.deposit)} abgezogen` : ""}</small></span></label>
        <label><input type="radio" name="mode" checked={mode === "PARTIAL"} disabled={!lines.length} onChange={() => setMode("PARTIAL")} /> <span><strong>Einzelne Leistungen (Teilrechnung)</strong><small>Mengen je Position wählen</small></span></label>
        <label><input type="radio" name="mode" checked={mode === "DEPOSIT"} onChange={() => setMode("DEPOSIT")} /> <span><strong>Eine Anzahlung (Akontorechnung)</strong><small>Prozentsatz oder Betrag. Die Schlussrechnung zieht sie ab.</small></span></label>
      </fieldset>
      {mode === "DEPOSIT" && <div className="finance-grid">
        <Field label="Prozent des Auftragswerts"><input inputMode="decimal" value={percent} disabled={!!amount.trim()} onChange={(e) => setPercent(e.target.value)} /></Field>
        <Field label="oder Betrag CHF exkl. MWST"><input inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} /></Field>
      </div>}
      {mode === "PARTIAL" && <>
        <ul className="finance-quantities">{lines.map((l) => (
          <li key={l.id}><span><strong>{l.name}</strong><small>Offen: {plain(order.billing.quantities[l.id])} {l.unit}</small></span>
            <input inputMode="decimal" aria-label={`Menge für ${l.name}`} placeholder="0" value={quantities[l.id] ?? ""} onChange={(e) => setQuantities({ ...quantities, [l.id]: e.target.value })} />
            <button type="button" className="secondary" onClick={() => setQuantities({ ...quantities, [l.id]: plain(order.billing.quantities[l.id]) })}>Alles</button></li>
        ))}</ul>
        {chosen.length > 0 && <p className="finance-hint">Diese Rechnung: {partial ? `${chf(partial.net)} exkl. MWST` : "Bitte Mengen prüfen"}</p>}
      </>}
      <div className="finance-actions">
        <button disabled={busy || (mode === "PARTIAL" && !chosen.length)}>Rechnungsentwurf erstellen</button>
        <button type="button" className="secondary" onClick={onClose}>Abbrechen</button>
      </div>
    </form>
  );
}
function Detail(props: ViewProps & { order: Order }) {
  const { state, order, reload, onOpen } = props;
  const [panel, setPanel] = useState<"" | "edit" | "bill">("");
  const { busy, error, notice, run } = useAction(reload);
  const act = (action: string, success = "") => run(() => call(`orders/${order.id}/${action}`, { revision: order.revision }), success);
  const invoices = state.invoices.filter((i) => i.order?.id === order.id);
  const project = state.projects.find((p) => p.kind === order.projectKind && p.id === order.projectId);
  const open = compare(order.billing.remaining, "0") > 0;
  const edit = canEdit(state);
  return (
    <section className="panel finance-panel">
      <div className="finance-head"><Back onClick={() => onOpen("Aufträge")}>Alle Aufträge</Back><Status kind="order" value={order.status} /></div>
      <h2>Auftrag {order.number}</h2>
      <p className="finance-lead">{order.title} · {customerName(state, order.customerId)}</p>
      <Messages error={error} notice={notice} />
      {panel === "edit" ? <Editor {...props} onClose={() => setPanel("")} /> : <>
        <dl className="finance-facts">
          <div><dt>Auftragswert exkl. MWST</dt><dd>{chf(order.net)}</dd></div>
          <div><dt>Verrechnet</dt><dd>{chf(order.billing.billed)}</dd></div>
          <div><dt>Verbleibend</dt><dd>{chf(order.billing.remaining)}</dd></div>
          <div><dt>Verantwortlich</dt><dd>{state.team.find((t) => t.id === order.responsibleId)?.name ?? "Noch offen"}</dd></div>
          <div><dt>Termin</dt><dd>{swissDate(order.dueOn)}</dd></div>
          <div><dt>Projekt</dt><dd>{project?.title ?? "Nicht zugeordnet"}</dd></div>
        </dl>
        <Progress order={order} />
        {panel === "bill" ? <Billing {...props} onClose={() => setPanel("")} /> : (
          <div className="finance-actions">
            {edit && order.status !== "CANCELLED" && open && <button type="button" disabled={busy} onClick={() => setPanel("bill")}>Rechnung erstellen</button>}
            {edit && order.status === "OPEN" && !open && <button type="button" disabled={busy} onClick={() => act("done", "Auftrag abgeschlossen.")}>Auftrag abschliessen</button>}
            {edit && <button type="button" className="secondary" disabled={busy} onClick={() => act("confirm", "Auftragsbestätigung erstellt. Du kannst das PDF jetzt öffnen.")}>Auftragsbestätigung erstellen</button>}
            {order.confirmation > 0 && <PdfLink href={pdfUrl("order", order.id, order.confirmation)}>Bestätigung öffnen</PdfLink>}
            {edit && order.status === "OPEN" && <button type="button" className="secondary" disabled={busy} onClick={() => setPanel("edit")}>Bearbeiten</button>}
            {edit && order.status === "OPEN" && open && <button type="button" className="secondary" disabled={busy} onClick={() => window.confirm(`Es sind noch ${chf(order.billing.remaining)} nicht verrechnet. Auftrag trotzdem abschliessen?`) && act("done", "Auftrag abgeschlossen.")}>Abschliessen</button>}
            {edit && order.status !== "OPEN" && <button type="button" className="secondary" disabled={busy} onClick={() => act("reopen")}>Wieder öffnen</button>}
            {edit && order.status === "OPEN" && !order.billing.count && <button type="button" className="danger" disabled={busy} onClick={() => window.confirm("Auftrag stornieren?") && act("cancel")}>Stornieren</button>}
          </div>
        )}
        <h3>Rechnungen</h3>
        <List caption="Rechnungen zum Auftrag" empty="Noch keine Rechnung." head={["Rechnung", "Datum", "Status", "Total CHF"]} rows={invoices.map((i) => ({ id: i.id, cells: [
          <button key="b" type="button" className="contact-link finance-open" onClick={() => onOpen("Rechnungen", i.id)}><strong>{i.number ?? "Entwurf"}</strong><small>{kindLabels[i.kind]}</small></button>,
          swissDate(i.issuedOn), <Status key="s" kind="invoice" value={i.balance.state} />, `${i.kind === "CREDIT" ? "-" : ""}${money(i.total)}`,
        ] }))} />
        <h3>Leistungen</h3>
        <LinesView lines={order.lines} />
        <TotalsView totals={preview(order.lines.map(lineForm), order.discount)} discount={order.discount} />
      </>}
    </section>
  );
}
