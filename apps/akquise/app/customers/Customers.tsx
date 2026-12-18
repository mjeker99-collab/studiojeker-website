"use client";
import CustomerImport from "./CustomerImport";
import CustomerAssistant from "./CustomerAssistant";
import { useEffect, useRef, useState, type FormEvent } from "react";
import {
  customerKnowledgeSchema,
  emptyKnowledge,
  knowledgeFields,
  type CustomerKnowledge,
} from "@/lib/customer-knowledge";

type Customer = {
  id: string;
  name: string;
  website: string;
  contactName: string;
  contactEmail: string;
  notes: string;
  knowledge: CustomerKnowledge;
  status: "ACTIVE" | "INACTIVE";
  revision: number;
  _count: { campaigns: number; series: number };
};
type Form = Pick<
  Customer,
  | "name"
  | "website"
  | "contactName"
  | "contactEmail"
  | "notes"
  | "status"
  | "knowledge"
>;
const blank: Form = {
  name: "",
  website: "",
  contactName: "",
  contactEmail: "",
  notes: "",
  status: "ACTIVE",
  knowledge: { ...emptyKnowledge },
};

export default function Customers() {
  const [showImport, setShowImport] = useState(false);
  const [importBusy, setImportBusy] = useState(false);
  const assistantRef = useRef<HTMLDivElement>(null);
  const focusAssistant = useRef(false);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [editing, setEditing] = useState<Customer | null>(null);
  const [form, setForm] = useState<Form | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [assistantBusy, setAssistantBusy] = useState(false);
  const [formSession, setFormSession] = useState(0);
  useEffect(() => {
    if (focusAssistant.current) {
      assistantRef.current?.scrollIntoView({
        block: "start",
      });
      assistantRef.current?.focus();
      focusAssistant.current = false;
    }
  }, [formSession]);
  function openCustomer(customer: Customer | null, gpt = false) {
    setShowImport(false);
    setFormSession((v) => v + 1);
    setEditing(customer);
    setForm(
      customer
        ? {
            name: customer.name,
            website: customer.website,
            contactName: customer.contactName,
            contactEmail: customer.contactEmail,
            notes: customer.notes,
            status: customer.status,
            knowledge: customerKnowledgeSchema.parse(customer.knowledge ?? {}),
          }
        : { ...blank, knowledge: { ...emptyKnowledge } },
    );
    focusAssistant.current = gpt;
  }
  async function refresh() {
    const response = await fetch("/api/customers/state", { cache: "no-store" });
    const value = await response.json();
    if (!response.ok)
      throw new Error(value.error || "Kunden konnten nicht geladen werden.");
    setCustomers(value);
  }
  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/customers/state", {
      cache: "no-store",
      signal: controller.signal,
    })
      .then(async (response) => {
        const value = await response.json();
        if (!response.ok)
          throw new Error(
            value.error || "Kunden konnten nicht geladen werden.",
          );
        setCustomers(value);
      })
      .catch((e) => {
        if (e.name !== "AbortError") setError(e.message);
      });
    return () => controller.abort();
  }, []);
  async function save(event: FormEvent) {
    event.preventDefault();
    if (!form || assistantBusy) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const response = await fetch(
        `/api/customers${editing ? "/" + editing.id : ""}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(
            editing ? { revision: editing.revision, data: form } : form,
          ),
        },
      );
      const result = await response.json();
      if (!response.ok)
        throw new Error(result.error || "Speichern fehlgeschlagen.");
      await refresh();
      setEditing(null);
      setForm(null);
      setNotice("Kunde gespeichert.");
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="panel padded">
      <div className="section-head">
        <h2>Interne Kundenprofile</h2>
        <div className="actions">
          <button
            disabled={busy || assistantBusy || importBusy || !!form}
            onClick={() => setShowImport(true)}
          >
            Aus Masterliste importieren
          </button>
          <button
            className="secondary"
            disabled={busy || assistantBusy || importBusy}
            onClick={() => {
              if (form) {
                assistantRef.current?.scrollIntoView({ block: "start" });
                assistantRef.current?.focus();
              } else openCustomer(null, true);
            }}
          >
            Claude-Assistent
          </button>
          <button
            className="secondary"
            disabled={busy || assistantBusy || importBusy || !!form}
            onClick={() => openCustomer(null)}
          >
            Kunde erfassen ＋
          </button>
        </div>
      </div>
      <p>
        Diese Profile dienen der internen Planung. Kunden erhalten keinen Login
        und keinen Zugriff auf StudioONE.
      </p>
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      {notice && (
        <p role="status" className="notice">
          {notice}
        </p>
      )}
      {showImport && (
        <CustomerImport
          onBusy={setImportBusy}
          onClose={() => setShowImport(false)}
          onImported={async (message) => {
            setNotice(message);
            await refresh();
            setShowImport(false);
          }}
        />
      )}
      {form && (
        <form onSubmit={save} className="hub-editor">
          <h3>{editing ? "Kunde bearbeiten" : "Neuer Kunde"}</h3>
          <label>
            Firma / Kundenname
            <input
              disabled={busy || assistantBusy || importBusy}
              required
              maxLength={250}
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
            />
          </label>
          <label>
            Website (HTTPS)
            <input
              disabled={busy || assistantBusy || importBusy}
              type="url"
              onBlur={() => {
                if (
                  form.website.trim() &&
                  !/^https?:\/\//i.test(form.website.trim())
                )
                  setForm({
                    ...form,
                    website: `https://${form.website.trim()}`,
                  });
              }}
              value={form.website}
              onChange={(e) => setForm({ ...form, website: e.target.value })}
            />
          </label>
          <div ref={assistantRef} tabIndex={-1}>
            <CustomerAssistant
              key={formSession}
              name={form.name}
              website={form.website}
              knowledge={form.knowledge}
              disabled={busy}
              onBusy={setAssistantBusy}
              onChange={(knowledge) =>
                setForm((current) =>
                  current ? { ...current, knowledge } : current,
                )
              }
            />
          </div>
          <label>
            Ansprechperson
            <input
              maxLength={200}
              value={form.contactName}
              onChange={(e) =>
                setForm({ ...form, contactName: e.target.value })
              }
            />
          </label>
          <label>
            Kontakt-E-Mail
            <input
              type="email"
              value={form.contactEmail}
              onChange={(e) =>
                setForm({ ...form, contactEmail: e.target.value })
              }
            />
          </label>
          <label>
            Interne Notizen
            <textarea
              maxLength={5000}
              value={form.notes}
              onChange={(e) => setForm({ ...form, notes: e.target.value })}
            />
          </label>
          <label>
            Status
            <select
              value={form.status}
              onChange={(e) =>
                setForm({ ...form, status: e.target.value as Form["status"] })
              }
            >
              <option value="ACTIVE">Aktiv</option>
              <option value="INACTIVE">Inaktiv</option>
            </select>
          </label>
          <fieldset
            disabled={busy || assistantBusy || importBusy}
            style={{ minWidth: 0 }}
          >
            <legend>Unternehmenswissen für die KI</legend>
            <p>
              Diese Angaben werden im Konzeptgespräch nach deiner
              Übermittlungsbestätigung verwendet. Fehlende Angaben bleiben
              offen. Gestaltungsregeln beschreiben Vorgaben; sie ersetzen keine
              Logo- oder Schriftdateien.
            </p>

            {knowledgeFields.map(([key, label]) => (
              <label key={key}>
                {label}
                <textarea
                  aria-label={label}
                  rows={3}
                  maxLength={2000}
                  value={form.knowledge[key]}
                  onChange={(e) =>
                    setForm({
                      ...form,
                      knowledge: { ...form.knowledge, [key]: e.target.value },
                    })
                  }
                />
              </label>
            ))}
          </fieldset>
          <button disabled={busy || assistantBusy || importBusy}>
            Speichern
          </button>{" "}
          <button
            type="button"
            disabled={busy || assistantBusy || importBusy}
            className="secondary"
            onClick={() => {
              setEditing(null);
              setForm(null);
            }}
          >
            Schliessen
          </button>
        </form>
      )}
      <div className="hub-cards">
        {customers.map((c) => (
          <article className="panel padded" key={c.id}>
            <p className="eyebrow">
              {c.status === "ACTIVE" ? "AKTIV" : "INAKTIV"}
            </p>
            <h3>{c.name}</h3>
            {c.website && (
              <p>
                <a href={c.website} target="_blank" rel="noopener noreferrer">
                  Website ↗
                </a>
              </p>
            )}
            {c.contactName && <p>Ansprechperson: {c.contactName}</p>}
            {c.contactEmail && <p>E-Mail: {c.contactEmail}</p>}
            {c.notes && <p>{c.notes}</p>}
            <p>
              {c._count.campaigns} Kampagnen · {c._count.series} Content-Serien
            </p>
            <div className="actions">
              <button
                className="secondary"
                disabled={busy || assistantBusy || importBusy || !!form}
                onClick={() => openCustomer(c, true)}
              >
                Mit Claude bearbeiten
              </button>
              <button
                className="secondary"
                disabled={busy || assistantBusy || importBusy || !!form}
                onClick={() => openCustomer(c)}
              >
                Bearbeiten
              </button>
            </div>
          </article>
        ))}
      </div>
      {!customers.length && <p>Noch keine Kundenprofile erfasst.</p>}
    </section>
  );
}
