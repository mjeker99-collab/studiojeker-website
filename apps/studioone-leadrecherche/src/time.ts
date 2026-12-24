// Kalendertag und Uhrzeit immer in Europe/Zurich.
export const ZONE = "Europe/Zurich";

export function zurichDay(date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: ZONE, year: "numeric", month: "2-digit", day: "2-digit" }).format(date);
}

export function zurichTime(date = new Date()): string {
  return new Intl.DateTimeFormat("de-CH", { timeZone: ZONE, hour: "2-digit", minute: "2-digit" }).format(date);
}

export function zurichHour(date = new Date()): number {
  return Number(new Intl.DateTimeFormat("en-GB", { timeZone: ZONE, hour: "2-digit", hour12: false }).format(date));
}

export function swissDate(day: string): string {
  const [y, m, d] = day.split("-");
  return `${d}.${m}.${y}`;
}
