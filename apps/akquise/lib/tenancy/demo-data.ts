import type { UserRole } from "@prisma/client";
import { emptyKnowledge, type CustomerKnowledge } from "../customer-knowledge";
import type { CompanyProfile } from "./profile";

/** Vollständig erfundene Testfirmen. «.example» ist für Beispiele reserviert und nicht zustellbar. */
export type DemoCompany = {
  id: string;
  name: string;
  plan: string;
  profile: CompanyProfile;
  knowledge: CustomerKnowledge;
  people: { name: string; email: string; role: UserRole }[];
  contacts: { firstName: string; lastName: string; organisation: string; industry: string; region: string; hook: string; service: string }[];
  campaign: { title: string; goal: string; audience: string };
  series: { title: string; topic: string };
  note: string;
  color: string;
};
export const demoCompanies: DemoCompany[] = [
  {
    id: "test_alpenholz",
    name: "Alpenholz Schreinerei (Test)",
    plan: "business",
    profile: {
      senderName: "Anna Beispiel",
      senderEmail: "anna@alpenholz.example",
      phone: "",
      street: "Musterweg 1",
      place: "9999 Beispielwil",
      website: "alpenholz.example",
      claim: "Holz, das bleibt.",
    },
    knowledge: {
      ...emptyKnowledge,
      company: "Erfundene Schreinerei mit acht Angestellten.",
      offers: "Möbel und Innenausbau aus Massivholz",
      audiences: "Private Bauherrschaften und Architekturbüros",
      positioning: "Planung, Produktion und Montage aus einer Hand",
      voice: "Persönlich, bodenständig, per Du",
      constraints: "Keine Preise ohne Rücksprache nennen",
    },
    people: [
      { name: "Anna Beispiel", email: "anna@alpenholz.example", role: "ORG_ADMIN" },
      { name: "Beat Muster", email: "beat@alpenholz.example", role: "MEMBER" },
    ],
    contacts: [
      { firstName: "Clara", lastName: "Musterfrau", organisation: "Büro Grundriss (Test)", industry: "Architektur", region: "Beispielwil", hook: "Das Büro plant laut Testdaten den Umbau eines Schulhauses.", service: "Einbauten aus Massivholz" },
      { firstName: "David", lastName: "Testmann", organisation: "Hotel Beispielblick (Test)", industry: "Hotellerie", region: "Beispielwil", hook: "Das Hotel erneuert laut Testdaten seine Zimmer.", service: "Möbel für Hotelzimmer" },
    ],
    campaign: { title: "Tag der offenen Werkstatt", goal: "Neue Kontakte in der Region", audience: "Private Bauherrschaften" },
    series: { title: "Werkstattgeschichten", topic: "Wie aus einem Eichenbrett ein Tisch wird" },
    note: "Interne Notiz Alpenholz: Eiche ist ab März wieder lieferbar.",
    color: "#7a4f2a",
  },
  {
    id: "test_velowerk",
    name: "Velowerk Seefeld (Test)",
    plan: "start",
    profile: {
      senderName: "Eva Probe",
      senderEmail: "eva@velowerk.example",
      phone: "",
      street: "Probestrasse 5",
      place: "9998 Testlingen",
      website: "velowerk.example",
      claim: "Rollt wieder.",
    },
    knowledge: {
      ...emptyKnowledge,
      company: "Erfundene Velowerkstatt mit zwei Angestellten.",
      offers: "Reparatur, Service und Verkauf von E-Bikes",
      audiences: "Pendlerinnen, Pendler und Familien",
      positioning: "Reparatur innert 24 Stunden",
      voice: "Frisch, kurz, mit einem Augenzwinkern",
    },
    people: [{ name: "Eva Probe", email: "eva@velowerk.example", role: "ORG_ADMIN" }],
    contacts: [
      { firstName: "Clara", lastName: "Musterfrau", organisation: "Büro Grundriss (Test)", industry: "Architektur", region: "Testlingen", hook: "Das Büro sucht laut Testdaten Dienstvelos für das Team.", service: "Flottenservice für E-Bikes" },
      { firstName: "Finn", lastName: "Exempel", organisation: "Gemeinde Testlingen (Test)", industry: "Verwaltung", region: "Testlingen", hook: "Die Gemeinde plant laut Testdaten eine Velowoche.", service: "Mobiler Reparaturstand" },
    ],
    campaign: { title: "Frühlingsservice", goal: "Werkstatt im März auslasten", audience: "Pendlerinnen und Pendler" },
    series: { title: "Werkstatt-Tipps", topic: "So hält der Akku länger" },
    note: "Interne Notiz Velowerk: Akkus der Serie B zurückrufen.",
    color: "#0b6e86",
  },
];
/** Plattform-Administration der Testumgebung. Bewusst nicht in der Firma Studiojeker. */
export const demoOperator = {
  id: "test_plattform",
  name: "Plattformbetrieb (Test)",
  people: [{ name: "Paula Plattform", email: "paula@studioone.example", role: "PLATFORM_ADMIN" as UserRole }],
};
export const demoOrganizationIds = [...demoCompanies.map((c) => c.id), demoOperator.id];
