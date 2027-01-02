/**
 * Exakte Dezimalrechnung für Belege. Beträge sind Zeichenketten wie "1250.50";
 * gerechnet wird mit ganzen Zahlen (BigInt), nie mit Gleitkomma. Dieses Modul
 * wird im Browser (Vorschau) und auf dem Server (verbindlich) verwendet.
 */
export type LineInput = {
  kind?: "ITEM" | "ADJUSTMENT";
  quantity: string;
  price: string;
  discount: string;
  vatRate: string;
};
export type VatGroup = { rate: string; net: string; vat: string };
export type Totals = {
  lines: string[];
  subtotal: string;
  discountAmount: string;
  net: string;
  vat: string;
  total: string;
  groups: VatGroup[];
};

const pattern = /^-?\d{1,12}(\.\d+)?$/;
/** "12.5" mit 2 Stellen wird 1250n. Zu viele Stellen sind ein Fehler, nie eine stille Rundung. */
export function units(value: string, decimals: number): bigint {
  const text = value.trim();
  if (!pattern.test(text)) throw new Error("Ungültige Zahl.");
  const negative = text.startsWith("-");
  const [whole, fraction = ""] = text.replace("-", "").split(".");
  const kept = fraction.replace(/0+$/, "");
  if (kept.length > decimals)
    throw new Error(`Höchstens ${decimals} Nachkommastellen.`);
  const result = BigInt(whole + kept.padEnd(decimals, "0"));
  return negative ? -result : result;
}
export function decimal(value: bigint, decimals = 2): string {
  const negative = value < 0n;
  const digits = (negative ? -value : value)
    .toString()
    .padStart(decimals + 1, "0");
  const text = decimals
    ? `${digits.slice(0, -decimals)}.${digits.slice(-decimals)}`
    : digits;
  return negative ? `-${text}` : text;
}
/** Kaufmännisch runden, symmetrisch für negative Werte. */
export function divide(value: bigint, by: bigint): bigint {
  const negative = value < 0n;
  const absolute = negative ? -value : value;
  const result = (absolute + by / 2n) / by;
  return negative ? -result : result;
}
export const cents = (value: string) => units(value, 2);
export const add = (...values: string[]) =>
  decimal(values.reduce((sum, v) => sum + cents(v), 0n));
export const subtract = (a: string, ...rest: string[]) =>
  decimal(rest.reduce((left, v) => left - cents(v), cents(a)));
export const compare = (a: string, b: string) => {
  const diff = cents(a) - cents(b);
  return diff < 0n ? -1 : diff > 0n ? 1 : 0;
};
export const rateKey = (rate: string) => decimal(units(rate, 2), 2);
export const vatOf = (net: bigint, rate: string) =>
  divide(net * units(rate, 2), 10000n);

/** Positionsbetrag exkl. MWST nach Positionsrabatt, auf den Rappen gerundet. */
export function lineNet(line: LineInput): bigint {
  const gross = units(line.quantity, 3) * cents(line.price); // 5 Nachkommastellen
  const percent = 10000n - units(line.discount || "0", 2);
  return divide(gross * percent, 10000000n);
}
/**
 * Beleg berechnen. Der Gesamtrabatt wirkt auf Leistungen, nicht auf Abzüge
 * (z. B. bereits verrechnete Akonti). Die MWST wird je Satz auf der Summe berechnet.
 */
export function calculate(lines: LineInput[], discount = "0"): Totals {
  const nets = lines.map(lineNet);
  const percent = units(discount || "0", 2);
  const groups = new Map<string, { items: bigint; fixed: bigint }>();
  lines.forEach((line, i) => {
    const key = rateKey(line.vatRate);
    const group = groups.get(key) ?? { items: 0n, fixed: 0n };
    if (line.kind === "ADJUSTMENT") group.fixed += nets[i];
    else group.items += nets[i];
    groups.set(key, group);
  });
  let net = 0n,
    vat = 0n,
    reduction = 0n;
  const result = [...groups]
    .sort(([a], [b]) => (units(a, 2) < units(b, 2) ? 1 : -1))
    .map(([rate, group]) => {
      const cut = divide(group.items * percent, 10000n);
      const groupNet = group.items - cut + group.fixed;
      const groupVat = vatOf(groupNet, rate);
      reduction += cut;
      net += groupNet;
      vat += groupVat;
      return { rate, net: decimal(groupNet), vat: decimal(groupVat) };
    });
  return {
    lines: nets.map((n) => decimal(n)),
    subtotal: decimal(nets.reduce((a, b) => a + b, 0n)),
    discountAmount: decimal(reduction),
    net: decimal(net),
    vat: decimal(vat),
    total: decimal(net + vat),
    groups: result,
  };
}
/**
 * Einen Betrag im Verhältnis der Gewichte aufteilen, ohne Rappen zu verlieren.
 * Reste gehen an die grössten Bruchteile.
 */
export function allocate(amount: bigint, weights: bigint[]): bigint[] {
  const sum = weights.reduce((a, b) => a + b, 0n);
  if (sum <= 0n) throw new Error("Kein Betrag zum Aufteilen.");
  const parts = weights.map((w) => (amount * w) / sum);
  let rest = amount - parts.reduce((a, b) => a + b, 0n);
  const order = weights
    .map((w, i) => ({ i, part: (amount * w) % sum }))
    .sort((a, b) => (a.part === b.part ? a.i - b.i : a.part < b.part ? 1 : -1));
  for (const { i } of order) {
    if (rest <= 0n) break;
    parts[i] += 1n;
    rest -= 1n;
  }
  return parts;
}
/** Schweizer Schreibweise: 1’250.50 */
export function money(value: string) {
  const text = decimal(cents(value));
  const negative = text.startsWith("-");
  const [whole, fraction] = text.replace("-", "").split(".");
  return `${negative ? "-" : ""}${whole.replace(/\B(?=(\d{3})+$)/g, "’")}.${fraction}`;
}
/** Ohne überflüssige Nullen: "3.000" wird "3", "8.10" wird "8.1". */
export const plain = (value: string) =>
  value.includes(".") ? value.replace(/\.?0+$/, "") : value;
/** Eingaben wie «1'250,50» oder «1 250.5» annehmen. */
export function parseMoney(value: string) {
  return value
    .trim()
    .replace(/['’\s]/g, "")
    .replace(",", ".");
}
