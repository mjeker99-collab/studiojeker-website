/** Schritte des geführten Einstiegs. Phase C ersetzt den Tab-Speicher durch echte Konten. */
export type SignupField = {
  name: string;
  label: string;
  example: string;
  required?: boolean;
  type?: "text" | "email" | "textarea";
  options?: string[];
};
export type SignupStep = {
  title: string;
  text: string;
  next: string;
  fields: SignupField[];
};
export const signupSteps: SignupStep[] = [
  {
    title: "Welches Abo passt zu dir?",
    text: "Du kannst später wechseln.",
    next: "Weiter zum Konto",
    fields: [],
  },
  {
    title: "Wer richtet StudioONE ein?",
    text: "Mit dieser Adresse meldest du dich später an. Ein Passwort brauchst du im Test nicht.",
    next: "Weiter zur Zahlung",
    fields: [
      {
        name: "name",
        label: "Dein Name",
        example: "Petra Muster",
        required: true,
      },
      {
        name: "email",
        label: "E-Mail-Adresse",
        example: "petra@example.com",
        type: "email",
        required: true,
      },
    ],
  },
  {
    title: "Zahlung",
    text: "Im Test wird nichts bezahlt. Gib keine Kartendaten ein.",
    next: "Ohne Zahlung weiter",
    fields: [],
  },
  {
    title: "Wie heisst dein Arbeitsbereich?",
    text: "Hier liegen später alle Aufgaben, Medien und Kontakte deines Betriebs.",
    next: "Weiter zum Unternehmen",
    fields: [
      {
        name: "workspace",
        label: "Name des Arbeitsbereichs",
        example: "Muster Schreinerei",
        required: true,
      },
    ],
  },
  {
    title: "Was macht dein Unternehmen?",
    text: "Mit deiner Zustimmung liest StudioONE später deine Website und schlägt das Profil selbst vor.",
    next: "Weiter zum Auftritt",
    fields: [
      {
        name: "offer",
        label: "Dein Angebot in ein bis zwei Sätzen",
        example: "Möbel und Innenausbau aus Massivholz",
        type: "textarea",
        required: true,
      },
      {
        name: "website",
        label: "Website (freiwillig)",
        example: "www.example.com",
      },
    ],
  },
  {
    title: "Wie sieht dein Auftritt aus?",
    text: "Logo und Bilder lädst du später in die Medienbibliothek.",
    next: "Weiter zur Zielgruppe",
    fields: [
      {
        name: "colors",
        label: "Deine Firmenfarben (freiwillig)",
        example: "Dunkelgrün und Creme",
      },
    ],
  },
  {
    title: "Wen willst du erreichen, und wie sprichst du?",
    text: "StudioONE schreibt danach in deinem Ton.",
    next: "Weiter zu den Kanälen",
    fields: [
      {
        name: "audience",
        label: "Deine wichtigste Zielgruppe",
        example: "Private Bauherrschaften in der Region",
        required: true,
      },
      {
        name: "tone",
        label: "Dein Ton",
        example: "",
        options: [
          "Persönlich und locker",
          "Sachlich und klar",
          "Gehoben und zurückhaltend",
        ],
      },
    ],
  },
  {
    title: "Welche Kanäle nutzt du?",
    text: "Im Test wird kein Konto verbunden. Du kannst mehrere wählen oder keinen.",
    next: "Weiter zur ersten Aufgabe",
    fields: [],
  },
  {
    title: "Bereit für die erste Aufgabe",
    text: "Prüfe deine Angaben. Danach öffnet sich der Kundenbereich als Vorschau.",
    next: "Kundenbereich öffnen",
    fields: [],
  },
];
export const channelOptions = [
  "Newsletter",
  "Website",
  "Instagram",
  "Facebook",
  "LinkedIn",
];
export type Signup = {
  step: number;
  plan: string;
  values: Record<string, string>;
  channels: string[];
  done: boolean;
};
export const emptySignup: Signup = {
  step: 0,
  plan: "",
  values: {},
  channels: [],
  done: false,
};
/** Meldung zum Feld oder leer, wenn die Eingabe genügt. */
export function fieldError(field: SignupField, value = "") {
  const text = value.trim();
  if (field.required && !text) return "Bitte ausfüllen.";
  if (
    field.type === "email" &&
    text &&
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(text)
  )
    return "Bitte eine vollständige E-Mail-Adresse eingeben.";
  return "";
}
