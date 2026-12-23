/** Vorbereitete Beispiele der öffentlichen Demo. Firma, Personen und Adressen sind erfunden. */
export const demoCompany = "Muster Schreinerei (fiktiv)";
export type DemoTask = {
  id: string;
  title: string;
  request: string;
  prepared: string[];
  channel: string;
  subject: string;
  text: string;
  result: string;
};
export const demoTasks: DemoTask[] = [
  {
    id: "social",
    title: "Einen Beitrag veröffentlichen",
    request:
      "Kündige unseren Tag der offenen Werkstatt am Samstag, 13. März, auf Instagram und LinkedIn an.",
    prepared: [
      "Firmenprofil gelesen: Massivholzmöbel, persönlicher Ton",
      "Text für Instagram und LinkedIn geschrieben",
      "Bildidee aus der Medienbibliothek vorgeschlagen",
      "Termin vorgeschlagen: Dienstag, 9. März, 09:00 Uhr",
    ],
    channel: "Beitrag für Instagram und LinkedIn",
    subject: "Schau uns bei der Arbeit zu.",
    text: "Am Samstag, 13. März, öffnen wir von 10 bis 16 Uhr die Werkstatt. Du siehst, wie aus einem Eichenbrett ein Tisch wird, und kannst selbst zum Hobel greifen. Kaffee steht bereit.",
    result:
      "Der Beitrag wäre jetzt für Dienstag, 9. März, 09:00 Uhr eingeplant.",
  },
  {
    id: "newsletter",
    title: "Einen Newsletter vorbereiten",
    request:
      "Schreibe unseren Kundinnen und Kunden, dass wir ab April auch Gartenmöbel nach Mass bauen.",
    prepared: [
      "Firmenprofil und letzte Ausgabe berücksichtigt",
      "Betreff und Text geschrieben",
      "Empfängerliste vorgeschlagen: 48 fiktive Kontakte",
      "Links und fehlende Angaben geprüft",
    ],
    channel: "Newsletter an 48 fiktive Kontakte",
    subject: "Ab April: Gartenmöbel nach Mass",
    text: "Guten Tag\n\nAb April bauen wir Tische und Bänke für draussen, aus Lärche und genau in der Grösse, die auf deinen Sitzplatz passt. Bring ein Foto und die Masse mit, wir zeichnen den ersten Entwurf gemeinsam.\n\nFreundliche Grüsse\nDein Team der Muster Schreinerei",
    result: "Der Newsletter wäre jetzt an 48 fiktive Kontakte unterwegs.",
  },
  {
    id: "akquise",
    title: "Neue Kunden anschreiben",
    request:
      "Stelle uns drei Architekturbüros in der Region als Partner für den Innenausbau vor.",
    prepared: [
      "Drei fiktive Büros mit passenden Projekten ausgewählt",
      "Persönliche Anrede und Anknüpfungspunkt ergänzt",
      "Drei Mails vorbereitet",
      "Versand gestaffelt, damit nicht alle gleichzeitig hinausgehen",
    ],
    channel: "Mail 1 von 3 an Büro Beispiel Architektur (fiktiv)",
    subject: "Innenausbau für Ihr Schulhausprojekt",
    text: "Guten Tag Frau Beispiel\n\nSie planen den Umbau eines Schulhauses. Wir fertigen Einbauten aus Massivholz und übernehmen Aufmass, Produktion und Montage aus einer Hand. Darf ich Ihnen zwei vergleichbare Arbeiten zeigen?\n\nFreundliche Grüsse\nMuster Schreinerei",
    result: "Die drei Mails wären jetzt gestaffelt eingeplant.",
  },
];
