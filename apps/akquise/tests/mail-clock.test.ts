import { test } from "node:test";
import assert from "node:assert/strict";
import {
  mailDayStart,
  insideMailWindow,
  localMailTime,
  zurichInstant,
  futureZurichInstant,
  nextZurichMidnight,
} from "../lib/mail-clock";
test("Schweizer Kalendertag, Sommerzeit und Winterzeit", () => {
  assert.equal(
    mailDayStart(new Date("2026-10-20T14:00:00Z")).toISOString(),
    "2026-10-19T22:00:00.000Z",
  );
  assert.equal(
    mailDayStart(new Date("2026-12-20T14:00:00Z")).toISOString(),
    "2026-12-19T23:00:00.000Z",
  );
  assert.equal(
    mailDayStart(new Date("2026-10-25T14:00:00Z")).toISOString(),
    "2026-10-24T22:00:00.000Z",
  );
  assert.equal(
    mailDayStart(new Date("2026-03-29T14:00:00Z")).toISOString(),
    "2026-03-28T23:00:00.000Z",
  );
  assert.equal(
    localMailTime(new Date("2026-10-20T23:00:00Z")).date,
    "2026-10-21",
  );
});
test("Versandfenster inklusive Start, exklusive Ende, Wochenende wählbar", () => {
  const s = { weekdaysOnly: true, startHour: 9, endHour: 17 };
  assert.equal(insideMailWindow(s, new Date("2026-10-20T07:00:00Z")), true);
  assert.equal(insideMailWindow(s, new Date("2026-10-20T06:59:00Z")), false);
  assert.equal(insideMailWindow(s, new Date("2026-10-20T15:00:00Z")), false);
  assert.equal(insideMailWindow(s, new Date("2026-10-24T08:00:00Z")), false);
  assert.equal(
    insideMailWindow(
      { ...s, weekdaysOnly: false },
      new Date("2026-10-24T08:00:00Z"),
    ),
    true,
  );
});

test("Nächster Slot berücksichtigt Tageslimit, Wochenende, Intervall und Zeitumstellung", async () => {
  const { nextMailSlot } = await import("../lib/mail-clock");
  const s = {
    weekdaysOnly: true,
    startHour: 8,
    endHour: 17,
    intervalMinutes: 5,
  };
  assert.equal(
    nextMailSlot(s, true, new Date("2026-10-23T08:00:00Z"))?.toISOString(),
    "2026-10-26T07:00:00.000Z",
  );
  assert.equal(
    nextMailSlot(s, false, new Date("2026-10-26T06:45:00Z"))?.toISOString(),
    "2026-10-26T07:00:00.000Z",
  );
  const spaced = nextMailSlot(
    { ...s, lastClaimAt: "2026-10-26T09:00:00Z" },
    false,
    new Date("2026-10-26T09:01:00Z"),
  )!.getTime();
  // Mindestabstand 5 Minuten, zufällig bis 9 Minuten.
  assert.ok(spaced >= Date.parse("2026-10-26T09:05:00Z"));
  assert.ok(spaced <= Date.parse("2026-10-26T09:09:00Z"));
});

test("Gewähltes Datum bleibt über Sommer-, Winter- und Umstellungszeit erhalten", () => {
  assert.equal(
    zurichInstant("2026-07-01", "14:30").toISOString(),
    "2026-07-01T12:30:00.000Z",
  );
  assert.equal(
    zurichInstant("2026-12-01", "14:30").toISOString(),
    "2026-12-01T13:30:00.000Z",
  );
  assert.equal(
    zurichInstant("2026-10-25", "02:30").toISOString(),
    "2026-10-25T00:30:00.000Z",
  );
  assert.throws(
    () => zurichInstant("2026-03-29", "02:30"),
    /gibt es in der Schweiz/,
  );
  assert.throws(
    () =>
      futureZurichInstant(
        "2020-01-01",
        "10:00",
        new Date("2026-11-26T08:00:00Z"),
      ),
    /Vergangenheit/,
  );
  assert.equal(
    nextZurichMidnight(new Date("2026-10-24T22:30:00Z")).toISOString(),
    "2026-10-25T23:00:00.000Z",
  );
});

test("Gestaffelter Versand: Mindestabstand 3 Minuten, zufällig, für alle Instanzen gleich", async () => {
  const { mailGapMs, mailGapRange, mailGapElapsed } =
    await import("../lib/mail-clock");
  assert.deepEqual(mailGapRange(1), { min: 3, max: 5 });
  assert.deepEqual(mailGapRange(6), { min: 6, max: 10 });
  const gaps = new Set<number>();
  let claim = new Date("2026-12-01T08:00:00Z").getTime();
  for (let i = 0; i < 50; i++) {
    const gap = mailGapMs(1, new Date(claim));
    assert.ok(gap >= 3 * 60000 && gap <= 5 * 60000, `gap ${gap}`);
    assert.equal(gap, mailGapMs(1, new Date(claim)));
    gaps.add(Math.round(gap / 10000));
    claim += gap + 137;
  }
  assert.ok(gaps.size > 5, "Abstände sollen variieren");
  const last = new Date("2026-12-01T08:00:00Z");
  assert.equal(
    mailGapElapsed(
      { intervalMinutes: 1, lastClaimAt: last },
      new Date(last.getTime() + 60000),
    ),
    false,
  );
  assert.equal(
    mailGapElapsed(
      { intervalMinutes: 1, lastClaimAt: last },
      new Date(last.getTime() + 5 * 60000),
    ),
    true,
  );
});

test("Vorschau verteilt 50 Mails über Geschäftszeiten und Tageslimit", async () => {
  const { estimateMailFinish, localMailTime } =
    await import("../lib/mail-clock");
  const s = {
    weekdaysOnly: true,
    startHour: 8,
    endHour: 17,
    intervalMinutes: 1,
  };
  // Di 01.12.2026 12:30 Zürich, 50 Mails, Mittel 4 Minuten -> ca. 15:46 gleicher Tag.
  const same = estimateMailFinish(
    50,
    s,
    100,
    0,
    new Date("2026-12-01T11:30:00Z"),
  )!;
  assert.equal(same.days, 1);
  assert.equal(localMailTime(same.finish).date, "2026-12-01");
  // Start 16:00: Rest am Mittwoch ab 08:00, nie in der Nacht.
  const late = estimateMailFinish(
    50,
    s,
    100,
    0,
    new Date("2026-12-01T15:00:00Z"),
  )!;
  assert.equal(late.days, 2);
  const local = localMailTime(late.finish);
  assert.equal(local.date, "2026-12-02");
  assert.ok(local.minute >= 8 * 60 && local.minute < 17 * 60);
  // Tageslimit 25: zweiter Teil am Folgetag.
  const capped = estimateMailFinish(
    50,
    s,
    25,
    0,
    new Date("2026-12-01T08:00:00Z"),
  )!;
  assert.equal(localMailTime(capped.finish).date, "2026-12-02");
});
