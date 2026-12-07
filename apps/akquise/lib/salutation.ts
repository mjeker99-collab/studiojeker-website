// Anrede für Akquise-Mails: immer «Guten Tag Herr/Frau Nachname», nie mit
// Vornamen. Ist Herr/Frau weder im Kontakt erfasst noch eindeutig aus dem
// Vornamen ableitbar, lautet die Anrede neutral «Guten Tag».

export type Salutation = "HERR" | "FRAU" | "";

// Bewusst konservativ: nur gängige, im Schweizer Geschäftsalltag eindeutige
// Vornamen. Mehrdeutige Namen (Andrea, Simone, Dominique, Kim, Luca, …)
// fehlen absichtlich und führen zu «Guten Tag».
const FEMALE = new Set(
  `alexandra alice alina amanda angela angelika anita anja anna annabelle ariane anne anneliese annette antonia astrid barbara beatrice beatrix bettina bianca brigitte carina carla carmen carole caroline catherine cecile chantal charlotte chiara christa christina christine claudia corinne cornelia daniela debora denise diana doris dorothea edith elena eleonora elisabeth elise eliane elsa emilia emma erika esther eva evelyne fabienne franziska gabriela gabrielle gisela greta hanna hannah heidi helen helena helene ilona irene iris isabel isabella isabelle jacqueline jana janine jasmin jasmine jeannette jennifer jessica johanna josephine judith julia juliane julie jasmina karin karina katharina kathrin katja katrin klara kristina laetitia lara laura lea lena leonie lisa livia lorena loreen lucia luisa madeleine maja manuela mara margrit margrith maria marianne marina marion marlene martina mathilde maya melanie michaela michelle miriam monika monique myriam nadia nadine natalie nathalie nicole nina nora olivia patricia paula petra pia priska rahel rebecca regina regula renate rita rosa rosmarie ruth sabina sabine sandra sara sarah selina silvia sonja sophie stefanie stephanie susanne susanna sybille tamara tanja theresa therese ursula valentina valerie vanessa vera verena veronika viktoria yvonne zoe`.split(
    " ",
  ),
);
const MALE = new Set(
  `adrian alain albert alexander alfred andreas andrin anton armin arnold axel beat benedikt benjamin bernhard bruno carlo christian christoph claudio cornelius cyrill daniel david dieter dominic dominik edgar elias emil erich ernst erwin fabian felix ferdinand florian franco frank franz fritz georg gerhard gianandrea giovanni gregor guido hans hansjörg hanspeter harrison heiner heinz helmut herbert hugo ian ivan jakob jan jens joachim johann johannes jonas josef joseph jürg jörg julian kaspar karl klaus kurt lars leo leon lorenz lukas lucas maciej manfred manuel marc marcel marco mario markus martin matthias mathias max michael michel moritz nicolas niklas noah norbert olivier oliver oskar pascal patrick paul peter philipp pierre raphael remy reto rené rémy richard robert rodrigo roger roland rolf roman ruedi rudolf samuel sandro sebastian shpetim silvan silvio simon stefan stephan sven thomas thierry tim tobias ueli urs walter werner willi wolfgang`.split(
    " ",
  ),
);

export function suggestSalutation(firstName: string): Salutation {
  const first = firstName
    .trim()
    .toLowerCase()
    .split(/[\s-]+/)[0];
  if (!first) return "";
  if (FEMALE.has(first)) return "FRAU";
  if (MALE.has(first)) return "HERR";
  return "";
}

export function effectiveSalutation(contact: {
  salutation?: string | null;
  firstName: string;
}): Salutation {
  if (contact.salutation === "HERR" || contact.salutation === "FRAU")
    return contact.salutation;
  return suggestSalutation(contact.firstName);
}

export function greetingFor(contact: {
  salutation?: string | null;
  firstName: string;
  lastName: string;
}) {
  const lastName = contact.lastName.trim();
  const salutation = effectiveSalutation(contact);
  if (!lastName || !salutation) return "Guten Tag";
  return `Guten Tag ${salutation === "HERR" ? "Herr" : "Frau"} ${lastName}`;
}

const GREETING_LINE =
  /^(Guten Tag|Grüezi|Sehr geehrte[rs]?|Liebe[rs]?|Hallo)\b[^\n]*/;

// Ersetzt eine bestehende Anredezeile durch die korrekte Anrede.
// Ohne erkennbare Anredezeile bleibt der Text unverändert.
export function withGreeting(body: string, greeting: string) {
  const match = body.match(GREETING_LINE);
  if (!match || match[0].length > 120) return body;
  const rest = body.slice(match[0].length);
  return `${greeting}${/^[,!]/.test(rest) ? rest.slice(1) : rest}`;
}

// Prüft, ob die erste Zeile den Vornamen enthält.
export function greetingHasFirstName(body: string, firstName: string) {
  const first = firstName.trim();
  if (first.length < 2) return false;
  const line = body.split("\n", 1)[0] ?? "";
  const escaped = first.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`(^|[\\s,])${escaped}([\\s,!]|$)`, "i").test(line);
}
