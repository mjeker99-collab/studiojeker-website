"use client";
import { useState } from "react";
import { addDays, offerLabels, swissDate, type OfferState } from "@/lib/finance/labels";
import { parseMoney, plain, money, calculate } from "@/lib/finance/money";
import { Back, call, canEdit, customerName, CustomerSelect, Field, Filters, LineEditor, lineData, lineForm, LinesView, List, matches, Messages, PdfLink, pdfUrl, SaveStatus, Search, Status, TotalsView, useAction, useDraft, type LineForm, type State, type ViewProps } from "./shared";

type Offer = State["offers"][number];
export default function Offers(props: ViewProps) {
  const { state, target, onOpen } = props;
  const [filter, setFilter] = useState<"ALL" | OfferState>("ALL");
  const [query, setQuery] = useState("");
  const offer = state.offers.find((o) => o.id === target);
  if (target === "new" || offer?.status === "DRAFT") return <Editor key={`${offer?.id ?? "new"}:${offer?.version ?? 1}`} {...props} offer={offer} />;
  if (offer) return <Detail {...props} offer={offer} />;
  const rows = state.offers.filter((o) => (filter === "ALL" || o.state === filter) && matches(query, o.number, o.title, customerName(state, o.customerId)));
  return (
    <section className="panel finance-panel">
      <div className="finance-head">
        <Search value={query} onChange={setQuery} label="Offerte suchen" />
        {canEdit(state) && <button type="button" onClick={() => onOpen("Offerten", "new")}>Neue Offerte</button>}
      </div>
      <Filters label="Status" value={filter} onChange={setFilter} options={[["ALL", "Alle", state.offers.length], ...(Object.keys(offerLabels) as OfferState[]).map((k) => [k, offerLabels[k], state.offers.filter((o) => o.state === k).length] as [OfferState, string, number])]} />
      <List caption="Offerten" empty={state.offers.length ? "Keine Offerte für diese Auswahl." : "Noch keine Offerten. Starte mit «Neue Offerte»."} head={["Offerte", "Kunde", "Gültig bis", "Status", "Total CHF"]}
        rows={rows.map((o) => ({ id: o.id, cells: [
          <button key="b" type="button" className="contact-link finance-open" onClick={() => onOpen("Offerten", o.id)}><strong>{o.number}</strong><small>{o.title || "Ohne Bezeichnung"}</small></button>,
          customerName(state, o.customerId), swissDate(o.validUntil), <Status key="s" kind="offer" value={o.state} />, money(o.total),
        ] }))} />
    </section>
  );
}
type Form = { customerId: string; title: string; intro: string; notes: string; paymentTerms: string; issuedOn: string; validUntil: string; discount: string; lines: LineForm[] };
function Editor({ state, offer, reload, onOpen }: ViewProps & { offer?: Offer }) {
  const initial: Form = offer
    ? { customerId: offer.customerId, title: offer.title, intro: offer.intro, notes: offer.notes, paymentTerms: offer.paymentTerms, issuedOn: offer.issuedOn, validUntil: offer.validUntil, discount: plain(offer.discount), lines: offer.lines.map(lineForm) }
    : { customerId: "", title: "", intro: "", notes: state.settings.offerNote, paymentTerms: state.settings.paymentTerms, issuedOn: state.today, validUntil: addDays(state.today, state.settings.offerDays), discount: "0", lines: [] };
  const draft = useDraft(initial, { id: offer?.id, revision: offer?.revision }, "offers", (v) => ({ ...v, discount: parseMoney(v.discount) || "0", lines: v.lines.map(lineData) }), (v) => !!v.customerId);
  const { busy, error, run } = useAction(reload);
  const [opened, setOpened] = useState(false);
  const v = draft.value;
  const saved = async () => { if (!(await draft.flush())) throw new Error(draft.error || "Bitte zuerst Kunde und Angaben prüfen."); };
  const disabled = !canEdit(state);
  return (
    <section className="panel finance-panel">
      <div className="finance-head">
        <Back onClick={() => run(async () => { if (v.customerId) await draft.flush(); }).then(() => onOpen("Offerten"))}>Alle Offerten</Back>
        <SaveStatus status={draft.status} error={draft.error} hint="Kunde wählen, dann speichert sich der Entwurf von selbst" />
      </div>
      <h2>{offer ? `Offerte ${offer.number}` : "Neue Offerte"}{offer && offer.version > 1 ? `, Fassung ${offer.version}` : ""}</h2>
      <Messages error={error} />
      <fieldset className="finance-form" disabled={disabled || busy}>
        <CustomerSelect state={state} value={v.customerId} reload={reload} onChange={(customerId) => draft.change({ customerId })} />
        <Field label="Projektbezeichnung"><input value={v.title} maxLength={250} onChange={(e) => draft.change({ title: e.target.value })} /></Field>
        <div className="finance-grid">
          <Field label="Offertdatum"><input type="date" value={v.issuedOn} onChange={(e) => e.target.value && draft.change({ issuedOn: e.target.value })} /></Field>
          <Field label="Gültig bis"><input type="date" value={v.validUntil} min={v.issuedOn} onChange={(e) => e.target.value && draft.change({ validUntil: e.target.value })} /></Field>
        </div>
        <Field label="Einleitung (optional)"><textarea rows={3} maxLength={4000} value={v.intro} onChange={(e) => draft.change({ intro: e.target.value })} /></Field>
        <LineEditor state={state} lines={v.lines} discount={v.discount} onLines={(lines) => draft.change({ lines })} onDiscount={(discount) => draft.change({ discount })} />
        <div className="finance-grid">
          <Field label="Zahlungsbedingungen"><textarea rows={2} maxLength={1000} value={v.paymentTerms} onChange={(e) => draft.change({ paymentTerms: e.target.value })} /></Field>
          <Field label="Bemerkungen (optional)"><textarea rows={2} maxLength={4000} value={v.notes} onChange={(e) => draft.change({ notes: e.target.value })} /></Field>
        </div>
      </fieldset>
      {!disabled && (
        <div className="finance-bar">
          {draft.id && !offer?.sentAt && (offer?.version ?? 1) === 1 && (
            <button type="button" className="danger" disabled={busy} onClick={() => window.confirm("Diesen Entwurf löschen?") && run(async () => { await saved(); await call(`offers/${draft.currentId()}/delete`, { revision: draft.revision() }); }).then((ok) => ok && onOpen("Offerten"))}>Entwurf löschen</button>
          )}
          <button type="button" className="secondary" disabled={busy || !v.customerId} onClick={() => run(async () => { await saved(); setOpened(true); })}>PDF-Vorschau erstellen</button>
          {opened && draft.id && draft.status === "saved" && <PdfLink href={pdfUrl("offer", draft.id)}>Vorschau öffnen</PdfLink>}
          <button type="button" disabled={busy || !v.customerId} onClick={() => window.confirm("Offerte fertigstellen und als versendet markieren? StudioONE verschickt keine E-Mail: Du sendest das PDF selbst.") && run(async () => {
            await saved();
            await call(`offers/${draft.currentId()}/send`, { revision: draft.revision() });
          }).then((ok) => ok && onOpen("Offerten", draft.currentId()))}>Fertigstellen</button>
        </div>
      )}
    </section>
  );
}
function Detail({ state, offer, reload, onOpen }: ViewProps & { offer: Offer }) {
  const { busy, error, notice, run } = useAction(reload);
  const act = (action: string, success = "") => run(() => call(`offers/${offer.id}/${action}`, { revision: offer.revision }), success);
  const totals = calculate(offer.lines.map(lineForm), offer.discount);
  return (
    <section className="panel finance-panel">
      <div className="finance-head"><Back onClick={() => onOpen("Offerten")}>Alle Offerten</Back><Status kind="offer" value={offer.state} /></div>
      <h2>Offerte {offer.number}{offer.version > 1 ? `, Fassung ${offer.version}` : ""}</h2>
      <p className="finance-lead">{offer.title} · {customerName(state, offer.customerId)} · gültig bis {swissDate(offer.validUntil)}</p>
      <Messages error={error} notice={notice} />
      <div className="finance-actions">
        {canEdit(state) && offer.state === "SENT" && <button type="button" disabled={busy} onClick={() => act("accept", "Offerte angenommen. Als Nächstes in einen Auftrag umwandeln.")}>Als angenommen markieren</button>}
        {canEdit(state) && offer.state === "ACCEPTED" && !offer.order && <button type="button" disabled={busy} onClick={() => {
          let orderId = "";
          void run(async () => { orderId = (await call<{ orderId: string }>(`offers/${offer.id}/convert`, { revision: offer.revision })).orderId; }).then((ok) => ok && onOpen("Aufträge", orderId));
        }}>In Auftrag umwandeln</button>}
        {offer.order && <button type="button" onClick={() => onOpen("Aufträge", offer.order!.id)}>Auftrag {offer.order.number} öffnen</button>}
        <PdfLink href={pdfUrl("offer", offer.id)} />
        {canEdit(state) && offer.state === "SENT" && <button type="button" className="secondary" disabled={busy} onClick={() => act("reject", "Als abgelehnt markiert.")}>Als abgelehnt markieren</button>}
        {canEdit(state) && !offer.order && <button type="button" className="secondary" disabled={busy} onClick={() => window.confirm("Offerte überarbeiten? Die bisherige Fassung bleibt abgelegt.") && act("revise")}>Überarbeiten</button>}
      </div>
      <LinesView lines={offer.lines} />
      <TotalsView totals={totals} discount={offer.discount} />
      {offer.version > 1 && <p className="finance-hint">Frühere Fassungen: {Array.from({ length: offer.version - 1 }, (_, i) => <a key={i} href={pdfUrl("offer", offer.id, i + 1)} target="_blank" rel="noopener">Fassung {i + 1} </a>)}</p>}
    </section>
  );
}
