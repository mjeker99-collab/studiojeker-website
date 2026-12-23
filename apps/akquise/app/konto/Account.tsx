"use client";
import { useCallback, useEffect, useState } from "react";
import { knowledgeFields, type CustomerKnowledge } from "@/lib/customer-knowledge";
import type { CompanyProfile } from "@/lib/tenancy/profile";
import { account, fields, PasswordField, useAction } from "./ui";

type Role = "PLATFORM_ADMIN" | "ORG_ADMIN" | "MEMBER";
type Member = { id: string; name: string; email?: string; role: Role; active: boolean; mfa?: boolean };
type State = {
  company: { id: string; name: string; revision: number; profile: CompanyProfile; knowledge: CustomerKnowledge };
  plan: { id: string; name: string; users: number };
  me: { id: string; name: string; email: string; role: Role; mfa: boolean; recoveryCodes: number };
  admin: boolean;
  platform: boolean;
  seats: { used: number; invited: number };
  users: Member[];
  invites: { id: string; email: string; role: Role; expiresAt: string }[];
  sessions: { key: string; createdAt: string; userAgent: string | null; current: boolean }[];
  integrations: { provider: string; label: string }[];
  sandbox: boolean;
};
type Plan = { id: string; name: string; users: number };
type Company = { id: string; name: string; status: string; plan: string; users: number; limit: number };
const roles: Record<Role, string> = {
  PLATFORM_ADMIN: "Plattform-Administration",
  ORG_ADMIN: "Firmen-Administration",
  MEMBER: "Mitarbeit",
};
const areas = ["Firmenprofil", "Team", "Verbindungen", "Sicherheit", "Kundenfirmen"] as const;
type Area = (typeof areas)[number];
const date = (value: string) =>
  new Date(value).toLocaleString("de-CH", { dateStyle: "medium", timeStyle: "short", timeZone: "Europe/Zurich" });

export default function Account({ plans }: { plans: Plan[] }) {
  const [state, setState] = useState<State | null>(null);
  const [failed, setFailed] = useState("");
  const [area, setArea] = useState<Area>("Firmenprofil");
  const reload = useCallback(async () => {
    try {
      setState(await account<State>("me"));
      setFailed("");
    } catch (error) {
      if ((error as { status?: number }).status === 401) return window.location.assign("/anmelden");
      setFailed((error as Error).message);
    }
  }, []);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- lädt den Stand vom Server
    void reload();
  }, [reload]);
  if (!state)
    return (
      <main className="konto">
        <h1>Firma und Konto</h1>
        {failed ? (
          <>
            <p role="alert" className="error">
              {failed}
            </p>
            <button onClick={() => void reload()}>Erneut laden</button>
          </>
        ) : (
          <p role="status">Wird geladen …</p>
        )}
      </main>
    );
  const visible = areas.filter(
    (a) => (a !== "Kundenfirmen" || state.platform) && (a !== "Verbindungen" || state.admin),
  );
  return (
    <main className="konto">
      <header>
        <div>
          <h1>{state.company.name}</h1>
          <p className="muted">
            {state.me.name} · {roles[state.me.role]}
          </p>
        </div>
        {/* eslint-disable-next-line @next/next/no-html-link-for-pages -- lädt Firmenangaben neu */}
        <a href="/">Zum Arbeitsbereich</a>
      </header>
      <nav className="konto-tabs" aria-label="Firma und Konto">
        {visible.map((a) => (
          <button
            key={a}
            className={a === area ? "" : "secondary"}
            aria-current={a === area ? "page" : undefined}
            onClick={() => setArea(a)}
          >
            {a}
          </button>
        ))}
      </nav>
      {area === "Firmenprofil" && <Profile key={state.company.revision} state={state} reload={reload} />}
      {area === "Team" && <Team state={state} reload={reload} />}
      {area === "Verbindungen" && <Connections state={state} reload={reload} />}
      {area === "Sicherheit" && <Security state={state} reload={reload} />}
      {area === "Kundenfirmen" && <Companies plans={plans} />}
    </main>
  );
}
type Props = { state: State; reload: () => Promise<void> };

const profileLabels: [keyof CompanyProfile, string, string][] = [
  ["senderName", "Absendername", "name"],
  ["senderEmail", "Absender-E-Mail", "email"],
  ["phone", "Telefon", "tel"],
  ["website", "Website", "url"],
  ["street", "Strasse und Nummer", "street-address"],
  ["place", "PLZ und Ort", "off"],
  ["claim", "Leitsatz", "off"],
];
function Profile({ state, reload }: Props) {
  const { busy, run, result } = useAction();
  const { company, admin } = state;
  return (
    <form
      onSubmit={(e) => {
        const input = fields(e);
        const pick = (keys: readonly string[]) => Object.fromEntries(keys.map((k) => [k, input[k] ?? ""]));
        void run(async () => {
          await account("company", {
            revision: company.revision,
            name: input.companyName,
            profile: pick(profileLabels.map(([k]) => k)),
            knowledge: pick(knowledgeFields.map(([k]) => k)),
          });
          await reload();
        });
      }}
    >
      <section className="panel">
        <h2>Was der KI-Assistent über deine Firma weiss</h2>
        <p className="muted">
          Gilt für alle Arbeitsbereiche. Nur deine Firma verwendet diese Angaben. Leere Felder bleiben offen, der
          Assistent erfindet nichts dazu.
        </p>
        {!admin && <p>Ändern kann das Profil die Firmen-Administration.</p>}
        <div className="konto-grid">
          {knowledgeFields.map(([key, label]) => (
            <label key={key}>
              {label}
              <textarea name={key} defaultValue={company.knowledge[key]} maxLength={2000} readOnly={!admin} />
            </label>
          ))}
        </div>
        <p className="muted">
          Logo, Farben und Bilder legst du im Arbeitsbereich unter Bibliothek ab, das Logo dort im Markenprofil.
        </p>
      </section>
      <section className="panel">
        <h2>Firma und Absender</h2>
        <p className="muted">Diese Angaben stehen in der Signatur deiner Mails.</p>
        <div className="konto-grid">
          <label>
            Firmenname
            <input name="companyName" defaultValue={company.name} minLength={2} maxLength={120} required readOnly={!admin} />
          </label>
          {profileLabels.map(([key, label, auto]) => (
            <label key={key}>
              {label}
              <input
                name={key}
                type={key === "senderEmail" ? "email" : "text"}
                autoComplete={auto}
                defaultValue={company.profile[key]}
                maxLength={key === "phone" ? 40 : 120}
                readOnly={!admin}
              />
            </label>
          ))}
        </div>
      </section>
      {result}
      {admin && <button disabled={busy}>{busy ? "Wird gespeichert …" : "Firmenprofil speichern"}</button>}
    </form>
  );
}
function Team({ state, reload }: Props) {
  const { busy, run, result } = useAction();
  const [link, setLink] = useState("");
  const { seats, plan, admin } = state;
  const free = plan.users - seats.used - seats.invited;
  const update = (body: object, text: string) =>
    void run(async () => {
      await account("team/user", body);
      await reload();
      return text;
    });
  return (
    <>
      <section className="panel">
        <h2>Team</h2>
        <p>
          Abo {plan.name}: {seats.used} von {plan.users} {plan.users === 1 ? "Platz" : "Plätzen"} belegt
          {seats.invited ? `, ${seats.invited} eingeladen` : ""}.
        </p>
        <ul className="konto-rows">
          {state.users.map((u) => (
            <li key={u.id}>
              <div>
                <strong>{u.name}</strong>
                {u.email && <div>{u.email}</div>}
                <small>
                  {roles[u.role]}
                  {!u.active && " · deaktiviert"}
                  {u.mfa && " · Zwei-Faktor aktiv"}
                </small>
              </div>
              {admin && u.id !== state.me.id && u.role !== "PLATFORM_ADMIN" && (
                <div className="actions">
                  <button
                    className="secondary"
                    disabled={busy}
                    onClick={() =>
                      update(
                        { id: u.id, role: u.role === "MEMBER" ? "ORG_ADMIN" : "MEMBER" },
                        `${u.name} hat neue Rechte und meldet sich neu an.`,
                      )
                    }
                  >
                    {u.role === "MEMBER" ? "Zur Administration machen" : "Zur Mitarbeit machen"}
                  </button>
                  <button
                    className="secondary"
                    disabled={busy}
                    onClick={() =>
                      update(
                        { id: u.id, active: !u.active },
                        u.active ? `${u.name} ist deaktiviert und abgemeldet.` : `${u.name} ist wieder aktiv.`,
                      )
                    }
                  >
                    {u.active ? "Deaktivieren" : "Aktivieren"}
                  </button>
                </div>
              )}
            </li>
          ))}
          {state.invites.map((i) => (
            <li key={i.id}>
              <div>
                <strong>{i.email}</strong>
                <small>
                  Eingeladen als {roles[i.role]} · gültig bis {date(i.expiresAt)}
                </small>
              </div>
              <div className="actions">
                <button
                  className="secondary"
                  disabled={busy}
                  onClick={() =>
                    void run(async () => {
                      await account("team/revoke", { id: i.id });
                      setLink("");
                      await reload();
                      return "Einladung zurückgezogen.";
                    })
                  }
                >
                  Zurückziehen
                </button>
              </div>
            </li>
          ))}
        </ul>
        {result}
      </section>
      {admin && (
        <section className="panel">
          <h2>Person einladen</h2>
          {free > 0 ? (
            <form
              onSubmit={(e) => {
                const form = e.currentTarget;
                const input = fields(e);
                void run(async () => {
                  setLink((await account<{ link: string }>("team/invite", input)).link);
                  form.reset();
                  await reload();
                  return "Einladung erstellt. Gib den Link selbst weiter, StudioONE versendet noch keine Mail.";
                });
              }}
            >
              <div className="konto-grid">
                <label>
                  E-Mail
                  <input name="email" type="email" autoComplete="off" maxLength={254} required />
                </label>
                <label>
                  Rolle
                  <select name="role" defaultValue="MEMBER">
                    <option value="MEMBER">{roles.MEMBER}</option>
                    <option value="ORG_ADMIN">{roles.ORG_ADMIN}</option>
                  </select>
                </label>
              </div>
              <button disabled={busy}>Einladung erstellen</button>
            </form>
          ) : (
            <p>Alle Plätze sind vergeben. Deaktiviere ein Konto oder ziehe eine Einladung zurück.</p>
          )}
          {link && (
            <>
              <h3>Einladungslink</h3>
              <p className="konto-code">{link}</p>
              <p className="muted">Der Link erscheint nur jetzt und gilt 7 Tage.</p>
            </>
          )}
        </section>
      )}
    </>
  );
}
function Connections({ state, reload }: Props) {
  const { busy, run, result } = useAction();
  const mailchimp = state.integrations.find((i) => i.provider === "MAILCHIMP");
  return (
    <section className="panel">
      <h2>Verbindungen deiner Firma</h2>
      <p className="muted">
        Jede Firma verbindet eigene Konten. Zugangsdaten werden verschlüsselt gespeichert und nicht mehr angezeigt.
      </p>
      <h3>Mailchimp</h3>
      {mailchimp ? (
        <>
          <p>Hinterlegt. {mailchimp.label}</p>
          <button
            className="secondary"
            disabled={busy}
            onClick={() =>
              void run(async () => {
                await account("integration/remove", { provider: "MAILCHIMP" });
                await reload();
                return "Verbindung entfernt.";
              })
            }
          >
            Verbindung entfernen
          </button>
        </>
      ) : state.sandbox ? (
        <p>Die Testumgebung nimmt keine echten Zugangsdaten an.</p>
      ) : (
        <form
          onSubmit={(e) => {
            const form = e.currentTarget;
            const { apiKey } = fields(e);
            void run(async () => {
              await account("integration", { provider: "MAILCHIMP", apiKey });
              form.reset();
              await reload();
              return "Schlüssel gespeichert. Der Versand bleibt gesperrt.";
            });
          }}
        >
          <label>
            API-Schlüssel
            <input name="apiKey" type="password" autoComplete="off" required />
          </label>
          <button disabled={busy}>Schlüssel speichern</button>
        </form>
      )}
      {result}
      <h3>Eigener Mailversand</h3>
      <p>In Vorbereitung. Bis dahin bereitest du Mails vor, versendet wird nichts.</p>
      <h3>Facebook, Instagram und LinkedIn</h3>
      <p>
        {state.sandbox
          ? "In der Testumgebung gesperrt."
          : "Verbindest du im Arbeitsbereich unter Social Media."}
      </p>
    </section>
  );
}
function Security({ state, reload }: Props) {
  const pass = useAction();
  const mfa = useAction();
  const sessions = useAction();
  const [setup, setSetup] = useState<{ secret: string; uri: string } | null>(null);
  const [codes, setCodes] = useState<string[]>([]);
  return (
    <>
      <section className="panel">
        <h2>Zwei-Faktor-Anmeldung</h2>
        {codes.length > 0 && (
          <>
            <p>Bewahre diese Wiederherstellungscodes sicher auf. Jeder gilt einmal. Sie erscheinen nur jetzt.</p>
            <p className="konto-code">{codes.join("  ")}</p>
          </>
        )}
        {state.me.mfa ? (
          <>
            <p>Aktiv. {state.me.recoveryCodes} Wiederherstellungscodes übrig.</p>
            <form
              onSubmit={(e) => {
                const input = fields(e);
                void mfa.run(async () => {
                  await account("mfa/disable", input);
                  setCodes([]);
                  await reload();
                  return "Zwei-Faktor-Anmeldung ist ausgeschaltet.";
                });
              }}
            >
              <PasswordField name="current" label="Aktuelles Passwort" current />
              <button className="secondary" disabled={mfa.busy}>
                Zwei-Faktor ausschalten
              </button>
            </form>
          </>
        ) : setup ? (
          <form
            onSubmit={(e) => {
              const input = fields(e);
              void mfa.run(async () => {
                setCodes((await account<{ recoveryCodes: string[] }>("mfa/enable", input)).recoveryCodes);
                setSetup(null);
                await reload();
                return "Zwei-Faktor-Anmeldung ist aktiv.";
              });
            }}
          >
            <p>
              Trage diesen Schlüssel in deiner Authenticator-App ein oder{" "}
              <a href={setup.uri}>öffne die App auf diesem Gerät</a>.
            </p>
            <p className="konto-code">{setup.secret}</p>
            <label>
              Sechsstelliger Code aus der App
              <input name="code" inputMode="numeric" autoComplete="one-time-code" minLength={6} maxLength={6} required />
            </label>
            <button disabled={mfa.busy}>Zwei-Faktor einschalten</button>
          </form>
        ) : (
          <form
            onSubmit={(e) => {
              const input = fields(e);
              void mfa.run(async () => setSetup(await account("mfa/start", input)));
            }}
          >
            <p>Schützt dein Konto zusätzlich mit einem Code aus einer Authenticator-App.</p>
            <PasswordField name="current" label="Aktuelles Passwort" current />
            <button disabled={mfa.busy}>Einrichtung starten</button>
          </form>
        )}
        {mfa.result}
      </section>
      <section className="panel">
        <h2>Passwort ändern</h2>
        <form
          onSubmit={(e) => {
            const form = e.currentTarget;
            const input = fields(e);
            void pass.run(async () => {
              await account("password/change", input);
              form.reset();
              await reload();
              return "Passwort geändert. Andere Sitzungen sind beendet.";
            });
          }}
        >
          <PasswordField name="current" label="Aktuelles Passwort" current />
          <PasswordField label="Neues Passwort" />
          <button disabled={pass.busy}>Passwort ändern</button>
        </form>
        {pass.result}
      </section>
      <section className="panel">
        <h2>Offene Sitzungen</h2>
        <ul className="konto-rows">
          {state.sessions.map((s) => (
            <li key={s.key}>
              <div>
                {s.current ? <strong>Dieses Gerät</strong> : "Anderes Gerät"}
                <small>
                  seit {date(s.createdAt)}
                  {s.userAgent ? ` · ${s.userAgent.slice(0, 80)}` : ""}
                </small>
              </div>
            </li>
          ))}
        </ul>
        {state.sessions.length > 1 && (
          <button
            className="secondary"
            disabled={sessions.busy}
            onClick={() =>
              void sessions.run(async () => {
                await account("sessions/end-others", {});
                await reload();
                return "Andere Sitzungen sind beendet.";
              })
            }
          >
            Andere Sitzungen beenden
          </button>
        )}
        {sessions.result}
      </section>
    </>
  );
}
function Companies({ plans }: { plans: Plan[] }) {
  const { busy, run, result, setError } = useAction();
  const [list, setList] = useState<Company[] | null>(null);
  const load = useCallback(
    async () => setList((await account<{ companies: Company[] }>("platform")).companies),
    [],
  );
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- lädt den Stand vom Server
    load().catch((e) => setError(e.message));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- einmal beim Öffnen
  }, []);
  const change = (body: object, text: string) =>
    void run(async () => {
      await account("platform/company", body);
      await load();
      return text;
    });
  return (
    <section className="panel">
      <h2>Kundenfirmen</h2>
      <p className="muted">Du siehst Firmen, Abos und Benutzerzahlen. Inhalte der Kunden sind hier nicht einsehbar.</p>
      {result}
      <ul className="konto-rows">
        {list?.map((c) => (
          <li key={c.id}>
            <div>
              <strong>{c.name}</strong>
              <small>
                {c.users} von {c.limit} Benutzern{c.status === "SUSPENDED" && " · gesperrt"}
              </small>
            </div>
            <div className="actions">
              <select
                aria-label={`Abo von ${c.name}`}
                value={c.plan}
                disabled={busy}
                onChange={(e) => change({ id: c.id, plan: e.target.value }, `Abo von ${c.name} geändert.`)}
              >
                {plans.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
              {c.id !== "studiojeker" && (
                <button
                  className="secondary"
                  disabled={busy}
                  onClick={() =>
                    change(
                      { id: c.id, status: c.status === "SUSPENDED" ? "ACTIVE" : "SUSPENDED" },
                      c.status === "SUSPENDED" ? `${c.name} ist wieder aktiv.` : `${c.name} ist gesperrt. Die Daten bleiben erhalten.`,
                    )
                  }
                >
                  {c.status === "SUSPENDED" ? "Entsperren" : "Sperren"}
                </button>
              )}
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
