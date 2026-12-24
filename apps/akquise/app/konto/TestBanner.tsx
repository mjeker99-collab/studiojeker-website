"use client";
export type TestNotice = { since: string | null } | null | undefined;
/** Steht auf jeder Seite der Testumgebung. In Produktion liefert der Server null. */
export default function TestBanner({ test }: { test: TestNotice }) {
  if (!test) return null;
  const since =
    test.since &&
    new Date(test.since).toLocaleString("de-CH", { day: "numeric", month: "long", hour: "2-digit", minute: "2-digit", timeZone: "Europe/Zurich" });
  return (
    <aside className="test-banner" aria-label="Hinweis zur Testumgebung">
      <strong>Testumgebung.</strong> KI und Mailversand sind simuliert, alle Firmen sind erfunden.{" "}
      {since ? `Diese Testdaten bestehen seit ${since} Uhr. ` : ""}
      Nach einer Pause startet der Test neu, deine Eingaben sind dann gelöscht. Das ist so vorgesehen.
    </aside>
  );
}
