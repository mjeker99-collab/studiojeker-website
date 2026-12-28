"use client";
import { useRef, useState } from "react";
import { addDays, intervalLabels, kindLabels, reminderLabels, swissDate } from "@/lib/finance/labels";
import { compare, money, parseMoney, plain } from "@/lib/finance/money";
import { Back, call, canEdit, canManage, chf, customerName, CustomerSelect, Field, Filters, LineEditor, lineData, lineForm, LinesView, List, matches, Messages, PdfLink, pdfUrl, SaveStatus, Search, Status, useAction, useDraft, type LineForm, type State, type ViewProps } from "./shared";

export type Invoice = State["invoices"][number];
type Filter = "ALL" | "DRAFT" | "OPEN" | "OVERDUE" | "PAID" | "RECURRING";
export default function Invoices(props: ViewProps) {
  const { state, target, onOpen } = props;
  const [filter, setFilter] = useState<Filter>("ALL");
  const [query, setQuery] = useState("");
  const { busy, error, notice, run } = useAction(props.reload);
  if (target?.startsWith("abo")) return <Recurring {...props} plan={state.recurring.find((r) => `abo:${r.id}` === target)} />;
  const invoice = state.invoices.find((i) => i.id === target);
  if (target === "new" || invoice?.status === "DRAFT") return <Editor {...props} invoice={invoice} />;
  if (invoice) return <Detail {...props} invoice={invoice} />;
  const inFilter = (i: Invoice, f: Filter) => f === "ALL" || i.balance.state === f || (f === "OPEN" && ["PARTIAL", "OVERDUE"].includes(i.balance.state));
  const count = (f: Filter) => state.invoices.filter((i) => inFilter(i, f)).length;
  const due = state.recurring.filter((r) => r.active && r.nextOn <= state.today && (!r.endsOn || r.nextOn <= r.endsOn)).length;
  return (
    <section className="panel finance-panel">
      <div className="finance-head">
        <Search value={query} onChange={setQuery} label={filter === "RECURRING" ? "Abonnement suchen" : "Rechnung suchen"} />
        {canEdit(state) && (filter === "RECURRING" ? <button type="button" onClick={() => onOpen("Rechnungen", "abo")}>Neues Abonnement</button> : <button type="button" onClick={() => onOpen("Rechnungen", "new")}>Neue Rechnung</button>)}
      </div>
      <Filters label="Status" value={filter} onChange={setFilter} options={[["ALL", "Alle", count("ALL")], ["DRAFT", "Entwürfe", count("DRAFT")], ["OPEN", "Offen", count("OPEN")], ["OVERDUE", "Überfällig", count("OVERDUE")], ["PAID", "Bezahlt", count("PAID")], ["RECURRING", "Abonnemente", state.recurring.length]]} />
      <Messages error={error} notice={notice} />
      {due > 0 && canEdit(state) && (
        <p className="finance-hint is-box">{due === 1 ? "1 Abonnement ist" : `${due} Abonnemente sind`} zur Verrechnung fällig.{" "}
          <button type="button" className="secondary" disabled={busy} onClick={() => run(() => call("recurring/due", {}), "Die Entwürfe sind erstellt. Bitte prüfen und einzeln abschliessen.")}>Entwürfe erstellen</button></p>
      )}
      {filter === "RECURRING" ? (
        <List caption="Abonnemente" empty="Noch keine Abonnemente." head={["Abonnement", "Kunde", "Rhythmus", "Nächste Rechnung", "Betrag CHF exkl. MWST"]}
          rows={state.recurring.filter((r) => matches(query, r.title, customerName(state, r.customerId))).map((r) => ({ id: r.id, cells: [
            <button key="b" type="button" className="contact-link finance-open" onClick={() => onOpen("Rechnungen", `abo:${r.id}`)}><strong>{r.title}</strong></button>,
            customerName(state, r.customerId), intervalLabels[r.months], !r.active || (r.endsOn && r.nextOn > r.endsOn) ? "Beendet" : swissDate(r.nextOn), money(r.net),
          ] }))} />
      ) : (
        <List caption="Rechnungen" empty={state.invoices.length ? "Keine Rechnung für diese Auswahl." : "Noch keine Rechnungen."} head={["Rechnung", "Kunde", "Fällig am", "Status", "Total CHF"]}
          rows={state.invoices.filter((i) => inFilter(i, filter) && matches(query, i.number, i.title, customerName(state, i.customerId), kindLabels[i.kind])).map((i) => ({ id: i.id, cells: [
            <button key="b" type="button" className="contact-link finance-open" onClick={() => onOpen("Rechnungen", i.id)}><strong>{i.number ?? "Entwurf"}</strong><small>{kindLabels[i.kind]} · {i.title || "Ohne Bezeichnung"}</small></button>,
            customerName(state, i.customerId), i.kind === "CREDIT" ? "–" : swissDate(i.dueOn), <Status key="s" kind="invoice" value={i.balance.state} />, `${i.kind === "CREDIT" ? "-" : ""}${money(i.total)}`,
          ] }))} />
      )}
    </section>
  );
}
type Form = { customerId: string; title: string; intro: string; notes: string; paymentTerms: string; servicePeriod: string; issuedOn: string; dueOn: string; discount: string; lines: LineForm[] };
function Editor({ state, invoice, reload, onOpen }: ViewProps & { invoice?: Invoice }) {
  const fixed = !!invoice && (invoice.kind === "CREDIT" || !!invoice.order);
  const credit = invoice?.kind === "CREDIT";
  const initial: Form = invoice
    ? { customerId: invoice.customerId, title: invoice.title, intro: invoice.intro, notes: invoice.notes, paymentTerms: invoice.paymentTerms, servicePeriod: invoice.servicePeriod, issuedOn: invoice.issuedOn, dueOn: invoice.dueOn, discount: plain(invoice.discount), lines: invoice.lines.map(lineForm) }
    : { customerId: "", title: "", intro: "", notes: state.settings.invoiceNote, paymentTerms: state.settings.paymentTerms, servicePeriod: "", issuedOn: state.today, dueOn: addDays(state.today, state.settings.paymentDays), discount: "0", lines: [] };
  const draft = useDraft(initial, { id: invoice?.id, revision: invoice?.revision }, "invoices", (v) => ({ ...v, discount: parseMoney(v.discount) || "0", lines: fixed ? [] : v.lines.map(lineData) }), (v) => !!v.customerId);
  const { busy, error, run } = useAction(reload);
  const [opened, setOpened] = useState(false);
  const v = draft.value;
  const saved = async () => { if (!(await draft.flush())) throw new Error(draft.error || "Bitte zuerst Kunde und Angaben prüfen."); };
  const back = () => onOpen(invoice?.order ? "Aufträge" : "Rechnungen", invoice?.order?.id);
  const name = credit ? "Gutschrift" : "Rechnung";
  return (
    <section className="panel finance-panel">
      <div className="finance-head">
        <Back onClick={() => run(async () => { if (v.customerId && canEdit(state)) await draft.flush(); }).then(back)}>{invoice?.order ? `Auftrag ${invoice.order.number}` : "Alle Rechnungen"}</Back>
        <SaveStatus status={draft.status} error={draft.error} hint="Kunde wählen, dann speichert sich der Entwurf von selbst" />
      </div>
      <h2>{invoice ? `${kindLabels[invoice.kind]}, Entwurf` : "Neue Rechnung"}</h2>
      {credit && <p className="finance-lead">Zu Rechnung {invoice.credited?.number}. Grund: {invoice.reason}</p>}
      <Messages error={error} />
      <fieldset className="finance-form" disabled={busy || !canEdit(state)}>
        <CustomerSelect state={state} value={v.customerId} reload={reload} disabled={fixed} onChange={(customerId) => {
          const days = state.customers.find((c) => c.id === customerId)?.billing?.paymentDays ?? state.settings.paymentDays;
          draft.change({ customerId, ...(invoice ? {} : { dueOn: addDays(v.issuedOn, days) }) });
        }} />
        <Field label="Projektbezeichnung"><input value={v.title} maxLength={250} onChange={(e) => draft.change({ title: e.target.value })} /></Field>
        <div className="finance-grid">
          <Field label={credit ? "Datum" : "Rechnungsdatum"}><input type="date" value={v.issuedOn} max={state.today} onChange={(e) => e.target.value && draft.change({ issuedOn: e.target.value, ...(v.dueOn < e.target.value ? { dueOn: e.target.value } : {}) })} /></Field>
          {!credit && <Field label="Zahlbar bis"><input type="date" value={v.dueOn} min={v.issuedOn} onChange={(e) => e.target.value && draft.change({ dueOn: e.target.value })} /></Field>}
          {!credit && <Field label="Zeitraum der Leistung (optional)" hint="Leer lassen, wenn er dem Rechnungsdatum entspricht"><input value={v.servicePeriod} maxLength={120} onChange={(e) => draft.change({ servicePeriod: e.target.value })} /></Field>}
        </div>
        {fixed ? <>
          <h3>Positionen</h3>
          <LinesView lines={invoice.lines} />
          <Groups invoice={invoice} />
          <p className="finance-hint">Die Beträge stammen {credit ? "aus der ursprünglichen Rechnung" : "aus dem Auftrag"}. Zum Ändern diesen Entwurf löschen und neu erstellen.</p>
        </> : <LineEditor state={state} lines={v.lines} discount={v.discount} onLines={(lines) => draft.change({ lines })} onDiscount={(discount) => draft.change({ discount })} />}
        <div className="finance-grid">
          {!credit && <Field label="Zahlungsbedingungen"><textarea rows={2} maxLength={1000} value={v.paymentTerms} onChange={(e) => draft.change({ paymentTerms: e.target.value })} /></Field>}
          <Field label="Bemerkungen (optional)"><textarea rows={2} maxLength={4000} value={v.notes} onChange={(e) => draft.change({ notes: e.target.value })} /></Field>
        </div>
      </fieldset>
      {canEdit(state) && (
        <div className="finance-bar">
          {draft.id && <button type="button" className="danger" disabled={busy} onClick={() => window.confirm("Diesen Entwurf löschen?") && run(async () => { await saved(); await call(`invoices/${draft.currentId()}/delete`, { revision: draft.revision() }); }).then((ok) => ok && back())}>Entwurf löschen</button>}
          <button type="button" className="secondary" disabled={busy || !v.customerId} onClick={() => run(async () => { await saved(); setOpened(true); })}>PDF-Vorschau erstellen</button>
          {opened && draft.id && draft.status === "saved" && <PdfLink href={pdfUrl("invoice", draft.id)}>Vorschau öffnen</PdfLink>}
          {canManage(state) ? <button type="button" disabled={busy || !v.customerId} onClick={() => window.confirm(`${name} abschliessen? Danach sind Inhalt und Nummer fest. Es wird keine E-Mail verschickt.`) && run(async () => {
            await saved();
            await call(`invoices/${draft.currentId()}/finalize`, { revision: draft.revision() });
          }).then((ok) => ok && onOpen("Rechnungen", draft.currentId()))}>{name} abschliessen</button> : <p className="finance-hint">Abschliessen darf, wer Finanzverantwortung hat.</p>}
        </div>
      )}
    </section>
  );
}
function Groups({ invoice }: { invoice: Invoice }) {
  const groups = invoice.vatGroups as unknown as { rate: string; net: string; vat: string }[];
  return (
    <dl className="finance-totals" aria-label="Zusammenfassung">
      <div><dt>Total exkl. MWST{Number(invoice.discount) ? ` (nach ${plain(invoice.discount)} % Rabatt)` : ""}</dt><dd>{money(invoice.net)}</dd></div>
      {groups.map((g) => <div key={g.rate}><dt>MWST {plain(g.rate)} % auf {money(g.net)}</dt><dd>{money(g.vat)}</dd></div>)}
      <div className="is-total"><dt>Total CHF inkl. MWST</dt><dd>{money(invoice.total)}</dd></div>
    </dl>
  );
}
export function PaymentForm({ invoice, today, reload, onClose }: { invoice: Invoice; today: string; reload: () => Promise<void>; onClose: () => void }) {
  const [form, setForm] = useState({ paidOn: today, amount: invoice.balance.open, note: "" });
  const key = useRef("");
  const { busy, error, run } = useAction(reload);
  return (
    <form className="finance-box" onSubmit={(e) => {
      e.preventDefault();
      // Bleibt bei einem erneuten Versuch gleich: Die Zahlung wird nie doppelt erfasst.
      key.current ||= crypto.randomUUID();
      void run(() => call(`invoices/${invoice.id}/payment`, { ...form, amount: parseMoney(form.amount), requestKey: key.current })).then((ok) => ok && onClose());
    }}>
      <h3>Zahlung zu {invoice.number}</h3>
      <Messages error={error} />
      <fieldset className="finance-grid" disabled={busy}>
        <Field label="Eingegangen am"><input type="date" required max={today} value={form.paidOn} onChange={(e) => setForm({ ...form, paidOn: e.target.value })} /></Field>
        <Field label="Betrag CHF" hint={`Offen: ${chf(invoice.balance.open)}`}><input inputMode="decimal" required value={form.amount} onChange={(e) => { key.current = ""; setForm({ ...form, amount: e.target.value }); }} /></Field>
        <Field label="Bemerkung (optional)"><input maxLength={500} value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} /></Field>
      </fieldset>
      <div className="finance-actions"><button disabled={busy}>Zahlung speichern</button><button type="button" className="secondary" onClick={onClose}>Abbrechen</button></div>
    </form>
  );
}
function Detail({ state, invoice, reload, onOpen }: ViewProps & { invoice: Invoice }) {
  const [panel, setPanel] = useState<"" | "payment" | "credit">("");
  const [credit, setCredit] = useState({ amount: "", reason: "" });
  const { busy, error, notice, run } = useAction(reload);
  const act = (action: string, body: object = {}, success = "") => run(() => call(`invoices/${invoice.id}/${action}`, { revision: invoice.revision, ...body }), success);
  const { balance } = invoice;
  const open = compare(balance.open, "0") > 0;
  const manage = canManage(state);
  const isCredit = invoice.kind === "CREDIT";
  return (
    <section className="panel finance-panel">
      <div className="finance-head"><Back onClick={() => onOpen("Rechnungen")}>Alle Rechnungen</Back><Status kind="invoice" value={balance.state} /></div>
      <h2>{kindLabels[invoice.kind]} {invoice.number}</h2>
      <p className="finance-lead">{invoice.title} · {customerName(state, invoice.customerId)}{invoice.credited ? ` · zu Rechnung ${invoice.credited.number}` : ""}</p>
      <Messages error={error} notice={notice} />
      {!isCredit && <dl className="finance-facts">
        <div><dt>Rechnungsbetrag</dt><dd>{chf(invoice.total)}</dd></div>
        <div><dt>Bezahlt</dt><dd>{chf(balance.paid)}</dd></div>
        {Number(balance.credited) > 0 && <div><dt>Gutgeschrieben</dt><dd>{chf(balance.credited)}</dd></div>}
        <div><dt>{compare(balance.open, "0") < 0 ? "Guthaben Kunde" : "Offen"}</dt><dd>{chf(balance.open.replace("-", ""))}</dd></div>
        <div><dt>Zahlbar bis</dt><dd>{swissDate(invoice.dueOn)}{balance.overdueDays ? ` (${balance.overdueDays} Tage überfällig)` : ""}</dd></div>
        <div><dt>Versendet</dt><dd>{invoice.sentAt ? swissDate(new Date(invoice.sentAt).toLocaleDateString("sv-SE", { timeZone: "Europe/Zurich" })) : "Noch nicht vermerkt"}</dd></div>
      </dl>}
      {panel === "payment" ? <PaymentForm invoice={invoice} today={state.today} reload={reload} onClose={() => setPanel("")} />
      : panel === "credit" ? (
        <form className="finance-box" onSubmit={(e) => {
          e.preventDefault();
          let id = "";
          void run(async () => { id = (await call<{ invoiceId: string }>(`invoices/${invoice.id}/credit`, { revision: invoice.revision, reason: credit.reason, ...(credit.amount.trim() ? { amount: parseMoney(credit.amount) } : {}) })).invoiceId; }).then((ok) => ok && onOpen("Rechnungen", id));
        }}>
          <h3>Rechnung korrigieren</h3>
          <p>Die Rechnung bleibt unverändert. Eine Gutschrift hebt sie ganz oder teilweise auf. Zuerst entsteht ein Entwurf.</p>
          <fieldset className="finance-grid" disabled={busy}>
            <Field label="Betrag CHF exkl. MWST" hint="Leer lassen, um die ganze Rechnung zu stornieren"><input inputMode="decimal" value={credit.amount} onChange={(e) => setCredit({ ...credit, amount: e.target.value })} /></Field>
            <Field label="Grund"><input required minLength={3} maxLength={500} value={credit.reason} onChange={(e) => setCredit({ ...credit, reason: e.target.value })} /></Field>
          </fieldset>
          <div className="finance-actions"><button disabled={busy}>Gutschrift vorbereiten</button><button type="button" className="secondary" onClick={() => setPanel("")}>Abbrechen</button></div>
        </form>
      ) : (
        <div className="finance-actions">
          {manage && open && <button type="button" disabled={busy} onClick={() => setPanel("payment")}>Zahlung erfassen</button>}
          <PdfLink href={pdfUrl("invoice", invoice.id)} />
          {canEdit(state) && !invoice.sentAt && <button type="button" className="secondary" disabled={busy} onClick={() => act("sent", {}, "Als versendet vermerkt.")}>Als versendet vermerken</button>}
          {manage && invoice.reminder && <button type="button" className="secondary" disabled={busy} onClick={() => window.confirm(`${reminderLabels[invoice.reminder!.level]} vorbereiten? Es wird nichts verschickt.`) && act("reminder", {}, "Das Mahnschreiben ist bereit. Du findest es unten.")}>{reminderLabels[invoice.reminder.level]} vorbereiten</button>}
          {manage && !isCredit && balance.state !== "VOID" && <button type="button" className="danger" disabled={busy} onClick={() => setPanel("credit")}>Korrigieren oder stornieren</button>}
          {invoice.order && <button type="button" className="secondary" onClick={() => onOpen("Aufträge", invoice.order!.id)}>Auftrag {invoice.order.number}</button>}
        </div>
      )}
      <LinesView lines={invoice.lines} />
      <Groups invoice={invoice} />
      {invoice.payments.length > 0 && <>
        <h3>Zahlungen</h3>
        <List caption="Zahlungen" empty="" head={["Datum", "Betrag CHF", "Bemerkung", "Stand"]} rows={invoice.payments.map((p) => ({ id: p.id, cells: [
          swissDate(p.paidOn), money(p.amount), p.note || "–",
          p.voidedAt ? `Ungültig: ${p.voidReason}` : manage ? <button key="v" type="button" className="secondary" disabled={busy} onClick={() => {
            const reason = window.prompt("Warum ist diese Zahlung falsch erfasst? Sie bleibt mit dem Grund sichtbar.");
            if (reason) void run(() => call(`invoices/${invoice.id}/void-payment`, { paymentId: p.id, reason }), "Zahlung als ungültig markiert.");
          }}>Falsch erfasst</button> : "Erfasst",
        ] }))} />
      </>}
      {invoice.credits.length > 0 && <>
        <h3>Gutschriften</h3>
        <List caption="Gutschriften" empty="" head={["Gutschrift", "Total CHF"]} rows={invoice.credits.map((c) => ({ id: c.id, cells: [<button key="c" type="button" className="contact-link finance-open" onClick={() => onOpen("Rechnungen", c.id)}><strong>{c.number ?? "Entwurf"}</strong></button>, money(c.total)] }))} />
      </>}
      {invoice.reminders.length > 0 && <>
        <h3>Mahnungen</h3>
        <List caption="Mahnungen" empty="" head={["Schreiben", "Datum", "Zahlbar bis", "Offen CHF", "Dokument"]} rows={invoice.reminders.map((r) => ({ id: r.id, cells: [reminderLabels[r.level], swissDate(r.issuedOn), swissDate(r.payUntil), money(r.openAmount), <PdfLink key="p" href={pdfUrl("reminder", r.id)} />] }))} />
      </>}
    </section>
  );
}
function Recurring({ state, plan, reload, onOpen }: ViewProps & { plan?: State["recurring"][number] }) {
  const [form, setForm] = useState({ customerId: plan?.customerId ?? "", title: plan?.title ?? "", notes: plan?.notes ?? "", months: plan?.months ?? 1, startsOn: plan?.startsOn ?? state.today, endsOn: plan?.endsOn ?? "", active: plan?.active ?? true, discount: plain(plan?.discount ?? "0"), lines: (plan?.lines.map(lineForm) ?? []) as LineForm[] });
  const { busy, error, run } = useAction(reload);
  const set = (patch: Partial<typeof form>) => setForm({ ...form, ...patch });
  return (
    <form className="panel finance-panel" onSubmit={(e) => {
      e.preventDefault();
      void run(() => call(plan ? `recurring/${plan.id}` : "recurring", { ...(plan ? { revision: plan.revision } : {}), data: { ...form, endsOn: form.endsOn || null, discount: parseMoney(form.discount) || "0", lines: form.lines.map(lineData) } })).then((ok) => ok && onOpen("Rechnungen"));
    }}>
      <div className="finance-head"><Back onClick={() => onOpen("Rechnungen")}>Alle Rechnungen</Back></div>
      <h2>{plan ? "Abonnement" : "Neues Abonnement"}</h2>
      <p className="finance-lead">StudioONE bereitet zum Termin einen Entwurf vor. Geprüft und abgeschlossen wird er von dir.</p>
      <Messages error={error} />
      <fieldset className="finance-form" disabled={busy || !canEdit(state)}>
        <CustomerSelect state={state} value={form.customerId} reload={reload} onChange={(customerId) => set({ customerId })} />
        <Field label="Bezeichnung"><input required value={form.title} maxLength={250} onChange={(e) => set({ title: e.target.value })} /></Field>
        <div className="finance-grid">
          <Field label="Rhythmus"><select value={form.months} onChange={(e) => set({ months: Number(e.target.value) })}>{Object.entries(intervalLabels).map(([k, t]) => <option key={k} value={k}>{t}</option>)}</select></Field>
          <Field label="Erste Rechnung"><input type="date" required value={form.startsOn} onChange={(e) => set({ startsOn: e.target.value })} /></Field>
          <Field label="Ende (optional)"><input type="date" value={form.endsOn} min={form.startsOn} onChange={(e) => set({ endsOn: e.target.value })} /></Field>
        </div>
        <label className="check"><input type="checkbox" checked={form.active} onChange={(e) => set({ active: e.target.checked })} /> Aktiv</label>
        <LineEditor state={state} lines={form.lines} discount={form.discount} onLines={(lines) => set({ lines })} onDiscount={(discount) => set({ discount })} />
      </fieldset>
      {canEdit(state) && <div className="finance-bar"><button disabled={busy || !form.customerId || !form.lines.length}>Abonnement speichern</button></div>}
    </form>
  );
}
