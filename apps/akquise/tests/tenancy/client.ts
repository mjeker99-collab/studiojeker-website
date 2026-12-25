import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";

export const BASE = process.env.TENANCY_BASE_URL ?? "http://localhost:3100";
export const ORIGIN = process.env.TENANCY_ORIGIN ?? BASE;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type Json = any;
// Own address per run: registrations are limited per address and hour.
const address = `test-${randomUUID()}`;
export class Person {
  cookie = "";
  async call(method: string, path: string, body?: unknown, headers: Record<string, string> = {}) {
    const response = await fetch(`${BASE}/api/${path}`, {
      method,
      redirect: "manual",
      headers: {
        "x-forwarded-for": address,
        ...(this.cookie ? { cookie: this.cookie } : {}),
        ...(method === "GET" ? {} : { origin: ORIGIN, "content-type": "application/json" }),
        ...headers,
      },
      body: body === undefined ? undefined : typeof body === "string" ? body : JSON.stringify(body),
    });
    const cookie = response.headers.get("set-cookie");
    if (cookie) this.cookie = cookie.split(";")[0];
    const text = await response.text();
    let json: Json = {};
    try {
      json = JSON.parse(text);
    } catch {}
    return { status: response.status, text, json };
  }
  get = (path: string) => this.call("GET", path);
  post = (path: string, body: unknown = {}) => this.call("POST", path, body);
  async ok(path: string, body: unknown = {}) {
    const r = await this.post(path, body);
    assert.ok(r.status < 300, `${path}: ${r.status} ${r.text.slice(0, 300)}`);
    return r.json;
  }
}
export async function as(name: string) {
  const person = new Person();
  const { people } = (await person.get("account/demo")).json;
  const id = people.find((p: { name: string }) => p.name === name).id;
  await person.ok("account/demo", { id });
  return person;
}
/** Bestätigungslink einlösen; die Testumgebung zeigt ihn an, statt ihn zu verschicken. */
export async function confirm(person: Person) {
  const { testLink } = await person.ok("account/confirm/resend");
  const token = new URL(testLink).searchParams.get("token");
  await new Person().ok("account/confirm", { token });
  assert.equal((await new Person().post("account/confirm", { token })).status, 410);
}
