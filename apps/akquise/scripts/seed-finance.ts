// Erfundene Beispieldaten für «Aufträge & Finanzen». Nur lokal, in Tests und in der isolierten Testumgebung.
import { randomUUID } from "node:crypto";
import { db } from "../lib/db";
import { isolatedTestEnvironment } from "../lib/config.mjs";
import { addDays, addMonths, today } from "../lib/finance/labels";
import { billOrder, invoiceAction, saveInvoice, saveRecurring } from "../lib/finance/invoices";
import { saveBilling, saveItem, saveSettings } from "../lib/finance/master";
import { offerAction, saveOffer } from "../lib/finance/sales";

if (process.env.NODE_ENV === "production" ? !isolatedTestEnvironment() : process.env.ALLOW_SYNTHETIC_SEED !== "true")
  throw new Error("Nur lokal mit ALLOW_SYNTHETIC_SEED=true oder in der isolierten Testumgebung.");
const host = new URL(process.env.DATABASE_URL!).hostname;
if (!["localhost", "127.0.0.1"].includes(host)) throw new Error("Nur mit lokaler Wegwerf-Datenbank.");

export async function seedFinance(manager: string) {
  const now = today();
  await saveSettings(manager, { revision: 1, data: {
    companyName: "Studiojeker Testfirma", street: "Beispielstrasse", houseNumber: "10", zip: "4500", city: "Solothurn", country: "CH", vatNumber: "CHE-123.456.789 MWST",
    // Veröffentlichte SIX-Musternummer, kein echtes Konto.
    iban: "CH44 3199 9123 0008 8901 2", bankName: "Testbank", email: "test@example.test", phone: "", website: "", paymentDays: 30, offerDays: 30, vatRates: ["8.1", "2.6", "3.8", "0"],
    paymentTerms: "Zahlbar innert 30 Tagen netto.", offerNote: "Wir freuen uns auf die Zusammenarbeit.", invoiceNote: "Besten Dank für Ihren Auftrag.",
  } });
  const items: [string, string, string, string, string][] = [
    ["DM-01", "Kampagnenbetreuung", "Stunde", "145.00", "Digitalmarketing"], ["SM-01", "Social-Media-Paket mit acht Beiträgen", "Monat", "980.00", "Social Media"],
    ["FO-01", "Fototag vor Ort", "Tag", "1450.00", "Fotografie"], ["FO-02", "Businessporträt", "Stück", "180.00", "Fotografie"], ["VP-01", "Drehtag mit Kamera und Licht", "Tag", "2200.00", "Videoproduktion"],
    ["VP-02", "Videoschnitt", "Stunde", "140.00", "Videoproduktion"], ["WE-01", "Webentwicklung", "Stunde", "155.00", "Webentwicklung"], ["AI-01", "3D-Visualisierung", "Stück", "890.00", "Architektur und Immobilien"],
    ["KI-01", "KI-Bildserie", "Serie", "650.00", "KI-Content"], ["AB-01", "Sichtbarkeit im Abo", "Monat", "790.00", "Abonnemente"], ["AS-01", "Projektleitung", "Stunde", "150.00", "Arbeitsstunden"], ["FL-01", "Druckkosten", "Pauschal", "420.00", "Fremdleistungen"],
  ];
  for (const [number, name, unit, price, category] of items) await saveItem(manager, { data: { number, name, description: "", unit, price, vatRate: "8.1", category } });
  const customers: Record<string, string> = {};
  for (const [index, [name, street, houseNumber, zip, city]] of ([
    ["Beispiel Architektur AG", "Musterweg", "4", "4500", "Solothurn"], ["Demo Immobilien GmbH", "Testplatz", "12", "3011", "Bern"], ["Muster Maschinen AG", "Industriestrasse", "88", "4600", "Olten"],
    ["Beispiel Schreinerei", "Holzgasse", "3a", "2540", "Grenchen"], ["Muster Stiftung", "Rue de l'Exemple", "7", "2502", "Biel/Bienne"],
  ] as const).entries()) {
    const customer = await db.customer.create({ data: { name, notes: "ERFUNDENE TESTDATEN. Keine reale Organisation." } });
    customers[name.split(" ")[1]] = customer.id;
    await saveBilling(manager, customer.id, { revision: 0, data: {
      customerNumber: `K-${1001 + index}`, billingName: "", addition: "", street, houseNumber, zip, city, country: "CH", deliveryDiffers: false, deliveryName: "", deliveryStreet: "", deliveryHouse: "",
      deliveryZip: "", deliveryCity: "", deliveryCountry: "CH", invoiceEmail: "", vatNumber: "", paymentDays: null,
    } });
  }
  await db.customer.create({ data: { name: "Test Genossenschaft", notes: "ERFUNDENE TESTDATEN. Rechnungsadresse fehlt absichtlich." } });
  const catalog = new Map((await db.financeItem.findMany()).map((i) => [i.number, i]));
  const line = (number: string, quantity: string, discount = "0", description = "") => {
    const i = catalog.get(number)!;
    return { itemNumber: i.number, name: i.name, description, quantity, unit: i.unit, price: i.price.toFixed(2), discount, vatRate: "8.1" };
  };
  const revision = async (id: string) => (await db.financeInvoice.findUniqueOrThrow({ where: { id } })).revision;
  const finalize = async (id: string) => { await invoiceAction(manager, id, "finalize", { revision: await revision(id) }); await invoiceAction(manager, id, "sent", { revision: await revision(id) }); };
  const pay = (id: string, amount: string, paidOn: string) => invoiceAction(manager, id, "payment", { paidOn, amount, note: "", requestKey: randomUUID() });
  const invoice = async (customer: string, title: string, issuedOn: string, lines: ReturnType<typeof line>[]) => {
    const { id } = (await saveInvoice(manager, { data: { customerId: customers[customer], title, intro: "", notes: "Besten Dank für Ihren Auftrag.", paymentTerms: "Zahlbar innert 30 Tagen netto.", servicePeriod: "", issuedOn, dueOn: addDays(issuedOn, 30), discount: "0", lines } })) as { id: string };
    await finalize(id);
    return id;
  };
  // Vergangene Monate, damit die Übersicht einen Verlauf zeigt.
  const history: [string, string, [string, string][]][] = [
    ["Architektur", "Visualisierung Wohnüberbauung", [["AI-01", "4"], ["AS-01", "3"]]], ["Immobilien", "Verkaufsunterlagen", [["FO-01", "1"], ["FL-01", "1"]]], ["Maschinen", "Produktfilm", [["VP-01", "2"], ["VP-02", "16"]]],
    ["Schreinerei", "Neue Website", [["WE-01", "24"]]], ["Stiftung", "Jahresbericht Porträts", [["FO-02", "12"]]], ["Architektur", "Fotoserie Neubau", [["FO-01", "2"]]], ["Maschinen", "Messekampagne", [["DM-01", "18"], ["KI-01", "2"]]], ["Immobilien", "Rundgang Musterwohnung", [["VP-01", "1"], ["VP-02", "9"]]],
  ];
  for (const [i, [customer, title, lines]] of history.entries()) {
    const issued = addDays(addMonths(now, i - 10), 3);
    const id = await invoice(customer, title, issued, lines.map(([n, q]) => line(n, q)));
    const { total } = await db.financeInvoice.findUniqueOrThrow({ where: { id } });
    await pay(id, total.toFixed(2), addDays(issued, 21 + i));
  }
  const late = await invoice("Schreinerei", "Pflege der Website", addDays(now, -55), [line("WE-01", "6")]);
  await pay(late, "300.00", addDays(now, -15));
  await invoice("Stiftung", "Porträts Vorstand", addDays(now, -42), [line("FO-02", "7")]);
  await invoice("Immobilien", "Drohnenaufnahmen", addDays(now, -12), [line("FO-01", "1")]);

  const offer = async (customer: string, title: string, lines: ReturnType<typeof line>[], upto: "draft" | "sent" | "accepted" | "rejected", issuedOn = now, discount = "0") => {
    const { id } = (await saveOffer(manager, { data: { customerId: customers[customer], title, intro: "Besten Dank für Ihre Anfrage. Gerne offerieren wir Ihnen:", notes: "Wir freuen uns auf die Zusammenarbeit.", paymentTerms: "Zahlbar innert 30 Tagen netto.", issuedOn, validUntil: addDays(now, 30), discount, lines } })) as { id: string };
    if (upto !== "draft") await offerAction(manager, id, "send", { revision: 1 });
    if (upto === "accepted" || upto === "rejected") await offerAction(manager, id, upto === "accepted" ? "accept" : "reject", { revision: 2 });
    return id;
  };
  await offer("Architektur", "Imagefilm Architekturbüro", [line("VP-01", "2", "0", "Zwei Drehtage, davon einer auf der Baustelle"), line("VP-02", "20"), line("AS-01", "4")], "sent", now, "5");
  await offer("Stiftung", "Social-Media-Start", [line("SM-01", "3")], "draft");
  await offer("Immobilien", "Musterwohnung in 3D", [line("AI-01", "6", "10")], "rejected", addDays(now, -20));
  await offer("Schreinerei", "Porträts Team", [line("FO-02", "9")], "accepted", addDays(now, -5));
  const film = await offer("Maschinen", "Produktlinie 2027: Film und Bilder", [line("VP-01", "3"), line("VP-02", "24"), line("KI-01", "2"), line("FL-01", "1")], "accepted", addDays(now, -25));
  const { orderId } = (await offerAction(manager, film, "convert", { revision: 3 })) as { orderId: string };
  const project = await db.campaign.create({ data: { title: "Beispiel: Produktlinie 2027", goal: "Bekannter werden", audience: "Industrie", startsAt: new Date(), endsAt: new Date(Date.now() + 90 * 86400000), ownerId: manager, customerId: customers.Maschinen } });
  await db.financeOrder.update({ where: { id: orderId }, data: { projectKind: "CAMPAIGN", projectId: project.id, responsibleId: manager, dueOn: new Date(`${addDays(now, 45)}T00:00:00Z`) } });
  const deposit = await billOrder(manager, orderId, { revision: (await db.financeOrder.findUniqueOrThrow({ where: { id: orderId } })).revision, mode: "DEPOSIT", percent: "30" });
  await finalize(deposit.invoiceId);
  await saveRecurring(manager, { data: { customerId: customers.Architektur, title: "Sichtbarkeit im Abo", notes: "", months: 1, startsOn: `${now.slice(0, 7)}-01`, endsOn: null, active: true, discount: "0", lines: [line("AB-01", "1")] } });
}
