import assert from "node:assert/strict";
import test from "node:test";
import {
  greetingFor,
  greetingHasFirstName,
  suggestSalutation,
  withGreeting,
} from "../lib/salutation";

test("Anrede ohne Vornamen: Herr/Frau Nachname oder neutral", () => {
  assert.equal(
    greetingFor({ firstName: "Anna", lastName: "Muster" }),
    "Guten Tag Frau Muster",
  );
  assert.equal(
    greetingFor({ firstName: "Peter", lastName: "Müller" }),
    "Guten Tag Herr Müller",
  );
  assert.equal(
    greetingFor({ firstName: "Hans-Peter", lastName: "Kunz" }),
    "Guten Tag Herr Kunz",
  );
  // Mehrdeutig oder unbekannt: kein Raten.
  assert.equal(
    greetingFor({ firstName: "Andrea", lastName: "Meier" }),
    "Guten Tag",
  );
  assert.equal(
    greetingFor({ firstName: "Dominique", lastName: "Roth" }),
    "Guten Tag",
  );
  // Erfasste Anrede hat Vorrang vor dem Vorschlag.
  assert.equal(
    greetingFor({ salutation: "FRAU", firstName: "Andrea", lastName: "Meier" }),
    "Guten Tag Frau Meier",
  );
  assert.equal(
    greetingFor({ salutation: "HERR", firstName: "Anna", lastName: "Meier" }),
    "Guten Tag Herr Meier",
  );
  assert.equal(suggestSalutation(""), "");
  assert.equal(suggestSalutation("Rémy"), "HERR");
  assert.equal(suggestSalutation("Olivier"), "HERR");
  assert.equal(suggestSalutation("Maya"), "FRAU");
  assert.equal(suggestSalutation("Joke"), "");
});

test("Erste Zeile wird ersetzt, der übrige Text bleibt", () => {
  const body =
    "Guten Tag Anna Muster\n\nIhr Projekt.\n\nBeste Grüsse\nNora Jeker";
  assert.equal(
    withGreeting(body, "Guten Tag Frau Muster"),
    "Guten Tag Frau Muster\n\nIhr Projekt.\n\nBeste Grüsse\nNora Jeker",
  );
  assert.equal(
    withGreeting("Liebe Anna,\n\nText", "Guten Tag Frau Muster"),
    "Guten Tag Frau Muster\n\nText",
  );
  assert.equal(
    withGreeting("Ihr Projekt.\n\nText", "Guten Tag"),
    "Ihr Projekt.\n\nText",
  );
});

test("Vorname in der Anrede wird erkannt", () => {
  assert.equal(
    greetingHasFirstName("Guten Tag Anna Muster\n\nText", "Anna"),
    true,
  );
  assert.equal(greetingHasFirstName("Liebe Anna,\n\nText", "Anna"), true);
  assert.equal(
    greetingHasFirstName("Guten Tag Frau Muster\n\nAnna sagt", "Anna"),
    false,
  );
  assert.equal(
    greetingHasFirstName("Guten Tag Frau Annaheim\n\nText", "Anna"),
    false,
  );
  assert.equal(greetingHasFirstName("Guten Tag\n\nText", "Test"), false);
});
