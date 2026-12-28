"use client";
import { useState } from "react";
import { reminderLabels, swissDate } from "@/lib/finance/labels";
import { add, compare, money } from "@/lib/finance/money";
import { PaymentForm } from "./Invoices";
import { call, canManage, chf, customerName, Filters, List, Messages, PdfLink, pdfUrl, Status, useAction, type ViewProps } from "./shared";

export default function OpenItems({ state, reload, onOpen }: ViewProps) {
  const [filter, setFilter] = useState<"ALL" | "OVERDUE" | "REMIND">("ALL");
  const [paying, setPaying] = useState("");
  const { busy, error, notice, run } = useAction(reload);
  const open = state.invoices.filter((i) => compare(i.balance.open, "0") > 0).sort((a, b) => a.dueOn.localeCompare(b.dueOn));
  const overdue = open.filter((i) => i.balance.state === "OVERDUE");
  const remind = open.filter((i) => i.reminder?.suggested);
  const rows = { ALL: open, OVERDUE: overdue, REMIND: remind }[filter];
  const sum = (list: typeof open) => chf(add("0", ...list.map((i) => i.balance.open)));
  const invoice = open.find((i) => i.id === paying);
  const manage = canManage(state);
  return (
    <section className="panel finance-panel">
      <dl className="finance-facts">
        <div><dt>Offen</dt><dd>{sum(open)}</dd></div>
        <div><dt>Davon überfällig</dt><dd>{sum(overdue)}</dd></div>
        <div><dt>Zahlungserinnerung empfohlen</dt><dd>{remind.length}</dd></div>
      </dl>
      <Messages error={error} notice={notice} />
      {invoice && <PaymentForm key={invoice.id} invoice={invoice} today={state.today} reload={reload} onClose={() => setPaying("")} />}
      <Filters label="Auswahl" value={filter} onChange={setFilter} options={[["ALL", "Alle offenen", open.length], ["OVERDUE", "Überfällig", overdue.length], ["REMIND", "Mahnvorschläge", remind.length]]} />
      <List caption="Offene Posten" empty={open.length ? "Nichts in dieser Auswahl." : "Alles bezahlt. Keine offenen Rechnungen."} head={["Rechnung", "Kunde", "Fällig am", "Status", "Offen CHF", ...(manage ? ["Nächster Schritt"] : [])]}
        rows={rows.map((i) => ({ id: i.id, cells: [
          <button key="b" type="button" className="contact-link finance-open" onClick={() => onOpen("Rechnungen", i.id)}><strong>{i.number}</strong><small>{i.title}</small></button>,
          customerName(state, i.customerId),
          <span key="d">{swissDate(i.dueOn)}{i.balance.overdueDays > 0 && <small className="finance-description">{i.balance.overdueDays} Tage überfällig</small>}</span>,
          <span key="s"><Status kind="invoice" value={i.balance.state} />{i.reminders.length > 0 && <small className="finance-description">{reminderLabels[i.reminders.at(-1)!.level]} vom {swissDate(i.reminders.at(-1)!.issuedOn)}</small>}</span>,
          <span key="o">{money(i.balance.open)}{Number(i.balance.paid) > 0 && <small className="finance-description">von {money(i.total)}</small>}</span>,
          ...(manage ? [<span key="a" className="finance-row-actions">
            <button type="button" className="secondary" aria-label={`Zahlung zu ${i.number} erfassen`} onClick={() => { setPaying(i.id); window.scrollTo({ top: 0 }); }}>Zahlung erfassen</button>
            {i.reminder && <button type="button" className="secondary" disabled={busy} aria-label={`${reminderLabels[i.reminder.level]} zu ${i.number} vorbereiten`} onClick={() => window.confirm(`${reminderLabels[i.reminder!.level]} zu ${i.number} vorbereiten? Es wird nichts verschickt.`) && run(() => call(`invoices/${i.id}/reminder`, { revision: i.revision }), "Das Mahnschreiben ist bereit. Du kannst es jetzt öffnen und selbst versenden.")}>{reminderLabels[i.reminder.level]}</button>}
            {i.reminders.length > 0 && <PdfLink href={pdfUrl("reminder", i.reminders.at(-1)!.id)}>Schreiben öffnen</PdfLink>}
          </span>] : []),
        ] }))} />
      {manage && <div className="finance-actions">
        {[["open", "Offene Posten als CSV"], ["invoices", "Rechnungen als CSV"], ["payments", "Zahlungen als CSV"]].map(([kind, text]) => (
          <a key={kind} className="finance-link-button" href={`/api/finance/export/${kind}`} download>{text}</a>
        ))}
      </div>}
    </section>
  );
}
