/**
 * German privacy policy — verbatim from https://www.studiojeker.ch/datenschutz/
 * Source captured from WordPress REST API (`slug=datenschutz`).
 * Do not rewrite, shorten, or invent copy.
 * Exception: the Turnstile paragraph in section 1 was added with the contact
 * form captcha and needs Martin's approval before release.
 */

export type LegalContentBlock =
  | { type: "heading"; text: string }
  | { type: "paragraph"; text: string };

export const datenschutzDeSourceUrl =
  "https://www.studiojeker.ch/datenschutz/" as const;

export const datenschutzDeBlocks: LegalContentBlock[] = [
  {
    type: "heading",
    text: "1. Erhebung, Verarbeitung und Nutzung personenbezogener Daten",
  },
  {
    type: "paragraph",
    text: "Bei einem Besuch dieser Website erheben wir keine personenbezogenen Daten von Ihnen. Personenbezogene Daten werden nur erhoben, wenn Sie uns diese selbst über unser Kontaktformular mitteilen. Diese Daten werden ausschliesslich zur Beantwortung Ihres Anliegens genutzt und danach wieder gelöscht.",
  },
  {
    type: "paragraph",
    text: "Zum Schutz vor Spam nutzen unsere Kontaktformulare den Dienst «Turnstile» der Cloudflare, Inc., 101 Townsend Street, San Francisco, CA 94107, USA. Sobald Sie sich einem Formular nähern, prüft Turnstile, ob die Eingabe durch einen Menschen erfolgt. Dabei werden technische Daten wie die IP-Adresse und Angaben zu Browser und Gerät an Cloudflare übermittelt und können in den USA verarbeitet werden. Die Inhalte Ihrer Nachricht erhält Cloudflare von uns nicht. Zusätzlich zählen wir versendete und abgewiesene Anfragen pro Tag anonym, ohne Personendaten zu speichern.",
  },
  {
    type: "heading",
    text: "2. Verwendung von eigenen Cookies",
  },
  {
    type: "paragraph",
    text: "Beim Aufruf bestimmter Seiten wird ein so genanntes «Session-Cookie» gesetzt. Hierbei handelt es sich um eine kleine Textdatei, die nach Ende der Browser-Sitzung automatisch wieder von Ihrem Computer gelöscht wird. Diese Datei dient ausschliesslich dazu, bestimmte Applikationen nutzen zu können. Sie können bei den meisten Webbrowsern die Einstellungen so ändern, dass Ihr Browser neue Cookies nicht akzeptiert oder Sie können erhaltenen Cookies löschen lassen. Wie dies konkret für Ihren Browser funktioniert, kann in der Regel über dessen Hilfe-Funktion in Erfahrung gebracht werden.",
  },
  {
    type: "heading",
    text: "3. Server-Log-Dateien",
  },
  {
    type: "paragraph",
    text: "Wie bei jeder Verbindung mit einem Webserver protokolliert und speichert der Server unseres Webhosting-Anbieters Metanet AG, Schweiz, bestimmte technische Daten. Zu diesen Daten gehören die IP-Adresse und das Betriebssystem Ihres Geräts, die Daten, die Zugriffszeit, die Art des Browsers sowie die Browser-Anfrage inklusive der Herkunft der Anfrage (Referrer). Dies ist aus technischen Gründen erforderlich, um Ihnen unsere Website zur Verfügung zu stellen. Der Webhosting-Anbieter schützt diese Daten mit technischen und organisatorischen Massnahmen vor unerlaubten Zugriffen und gibt sie nicht an Dritte weiter. Soweit wir dabei personenbezogene Daten verarbeiten, tun wir dies aufgrund unseres Interesses, Ihnen die bestmögliche Nutzererfahrung zu bieten und die Sicherheit und Stabilität unserer Systeme zu gewährleisten.",
  },
  {
    type: "heading",
    text: "4. Google Analytics",
  },
  {
    type: "paragraph",
    text: "Diese Website nutzt Google Analytics, einen Webanalysedienst der Google Inc., 1600 Amphitheatre Parkway, Mountain View, CA 94043, USA. Google Analytics verwendet sog. «Cookies», d.h. Textdateien, die auf Ihrem Computer gespeichert werden und die eine Analyse der Benutzung der Website durch Sie ermöglichen.",
  },
  {
    type: "paragraph",
    text: "Google nutzt diese Informationen, um im Auftrag des Betreibers dieser Website Ihre Nutzung der Website auszuwerten, um Reports über die Websiteaktivitäten zusammenzustellen und um weitere mit der Websitenutzung und der Internetnutzung verbundene Dienstleistungen gegenüber dem Websitebetreiber zu erbringen. Die im Rahmen von Google Analytics von Ihrem Browser übermittelte IP-Adresse wird nicht mit anderen Daten von Google zusammengeführt.",
  },
  {
    type: "paragraph",
    text: "Durch eine entsprechende Einstellung in Ihrem Browser können Sie die Speicherung der Cookies verhindern oder wieder löschen.",
  },
  {
    type: "heading",
    text: "5. Newsletter",
  },
  {
    type: "paragraph",
    text: "Wenn Sie sich für unseren Newsletter mit Ihrer E-Mail-Adresse angemeldet haben, speichern und nutzen wir Ihre E-Mail-Adresse für die Übersendung unseres Newsletters mit Informationen und Werbung über uns, bis Sie sich von unserem Newsletter abgemeldet haben.",
  },
  {
    type: "paragraph",
    text: "Für unseren Newsletter-Service nutzen wir den Newsletter-Dienst «Mailchimp» der Rocket Sience Group LLC, 675 Ponce de Leon Ave NE, Suite 5000 Atlanta, GA 30308.",
  },
  {
    type: "paragraph",
    text: "Wenn Sie Ihre E-Mail-Adresse für den Erhalt des Newsletters eintragen, wird diese zunächst bei MailChimp für den Zweck gespeichert, dem Inhaber eine E-Mail zuzusenden, in der er/sie die Anmeldung zu dem Newsletterversand bestätigen kann («Double-Opt-In»). Nach einer solchen Bestätigung wird die E-Mail-Adresse dauerhaft beim MailChimp gespeichert, bis sie sich von dem Newsletterempfang abgemeldet haben oder sie von uns gelöscht wird. MailChimp speichert das Datum der Anmeldung sowie die IP-Adresse, unter der die Anmeldung erfolgt ist. Eine weiterführende Nutzung ihrer IP-Adresse erfolgt nicht.",
  },
  {
    type: "paragraph",
    text: "Wir weisen darauf hin, dass die Daten, die über MailChimp erhoben und genutzt werden, auf Rechnern in den USA gespeichert und verarbeitet werden. Mit Ihrer Einwilligung in den Empfang unseres Newsletters erklären Sie sich hiermit einverstanden. Darüber hinaus haben wir einen Datenverarbeitungsvertrag mit MailChimp auf Basis der sog. EU-Standardvertragsklauseln geschlossen. Eine sonstige Weitergabe Ihrer E-Mail-Adresse an Dritte erfolgt nicht.",
  },
  {
    type: "paragraph",
    text: "Sie können sich jederzeit von unserem Newsletter abmelden. In jeder E-Mail mit unserem Newsletter ist ein Abmeldelink enthalten. Sie können auch jederzeit Ihre Einwilligung in die Nutzung ihrer E-Mail-Adresse für die Zukunft uns gegenüber widerrufen. Nutzen Sie hierzu bitte die unten angegeben Kontaktmöglichkeiten.",
  },
  {
    type: "heading",
    text: "6. Ihre Rechte",
  },
  {
    type: "paragraph",
    text: "Ihnen stehen grundsätzlich die Rechte auf Auskunft, Berichtigung, Löschung, Einschränkung, Datenübertragbarkeit, Widerruf und Widerspruch zu. Wenn Sie glauben, dass die Verarbeitung Ihrer Daten gegen das Datenschutzrecht verstösst oder Ihre datenschutzrechtlichen Ansprüche sonst in einer Weise verletzt worden sind, können Sie sich bei der Aufsichtsbehörde beschweren.",
  },
  {
    type: "paragraph",
    text: "Sie erreichen uns unter folgenden Kontaktdaten: Studiojeker GmbH, Industriestrasse 9, 4513 Langendorf, +41 (0)32 6234542",
  },
];
