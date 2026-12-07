// Leadrecherche-Oberfläche: eine Hauptaktion, automatische Aktualisierung.
"use strict";
const $ = (id) => document.getElementById(id);


async function api(path, options = {}) {
  const res = await fetch(path, { credentials: "same-origin", headers: { "Content-Type": "application/json" }, ...options });
  if (res.status === 401) { showLogin(); throw new Error("Anmeldung nötig"); }
  if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || `Fehler ${res.status}`);
  return res.json();
}

function showLogin() { $("login").hidden = false; $("app").hidden = true; }

$("login-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  $("login-error").textContent = "";
  const res = await fetch("/api/login", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ password: $("password").value }) });
  if (!res.ok) { $("login-error").textContent = "Der Zugangscode stimmt nicht."; return; }
  $("login").hidden = true;
  refresh();
});

function text(id, value) { $(id).textContent = String(value); }

const STATUS = {
  RUNNING: "Die Recherche läuft. Sie können diese Seite schliessen, StudioONE arbeitet weiter.",
  PAUSED: "Die Recherche ist pausiert. Bisherige Ergebnisse bleiben gespeichert.",
  COMPLETED: "Die heutige Recherche ist abgeschlossen.",
};

function render(s) {

  $("app").hidden = false;
  const run = s.run;
  const primary = $("primary");
  primary.disabled = false;
  if (!run) { primary.textContent = "Recherche starten"; text("status-line", "Heute wurde noch nicht recherchiert. Ein Klick genügt; StudioONE erledigt den Rest."); }
  else if (run.status === "RUNNING") { primary.textContent = "Recherche läuft …"; primary.disabled = true; text("status-line", STATUS.RUNNING); }
  else if (run.status === "PAUSED") { primary.textContent = "Recherche fortsetzen"; text("status-line", STATUS.PAUSED); }
  else { primary.textContent = s.shortfall > 0 ? "Weitere Leads suchen" : "Abgeschlossen"; primary.disabled = s.shortfall === 0; text("status-line", `${STATUS.COMPLETED} ${s.shortfall > 0 ? `Es fehlen ${s.shortfall} Leads zum Tagesziel.` : "Tagesziel erreicht."}`); }
  $("pause").hidden = !(run && run.status === "RUNNING");
  text("verified", s.verifiedNew); text("target", s.target);
  const pct = Math.min(100, Math.round((s.verifiedNew / Math.max(1, s.target)) * 100));
  $("bar").setAttribute("aria-valuenow", String(pct)); $("bar-fill").style.width = `${pct}%`;
  text("pool", `${s.pool.inScope.toLocaleString("de-CH")} (${s.pool.open.toLocaleString("de-CH")} offen)`);
  text("processed", s.processedToday); text("duplicates", s.duplicates + s.excludedCustomers);
  text("open", s.openVerifications); text("drafts", s.drafts); text("sheets", s.sheetsConfirmed);
  const advice = $("advice"); advice.replaceChildren();
  for (const a of s.advice) { const li = document.createElement("li"); li.innerHTML = ""; const p = document.createElement("strong"); p.textContent = a.problem; li.append(p, document.createElement("br"), `So geht es weiter: ${a.action} `, document.createElement("br"), `Zuständig: ${a.owner}`); advice.append(li); }
  $("advice-panel").hidden = !s.advice.length;
  const tbody = $("industries"); tbody.replaceChildren();
  for (const b of s.byIndustry) { const tr = document.createElement("tr"); for (const v of [b.label, b.delivered, b.quota]) { const td = document.createElement("td"); td.textContent = String(v); tr.append(td); } tbody.append(tr); }
  const report = $("report"); report.replaceChildren();
  for (const [k, v] of Object.entries(s.report)) { const dt = document.createElement("dt"); dt.textContent = k; const dd = document.createElement("dd"); dd.textContent = String(v); report.append(dt, dd); }
  const events = $("events"); events.replaceChildren();
  for (const e of s.recentErrors) { const li = document.createElement("li"); li.textContent = `${new Date(e.at).toLocaleTimeString("de-CH", { timeZone: "Europe/Zurich" })}: ${e.message}`; events.append(li); }
  $("xlsx").href = `/api/export/${s.day}.xlsx`; $("report-link").href = `/api/report/${s.day}.txt`;
}

function renderLeads(leads) {
  const list = $("leads"); list.replaceChildren();
  $("no-leads").hidden = leads.length > 0;
  for (const lead of leads) {
    const li = document.createElement("li");
    const details = document.createElement("details");
    const summary = document.createElement("summary");
    summary.textContent = `${lead.organisation} – ${lead.person}, ${lead.role}`;
    const meta = document.createElement("p"); meta.className = "meta";
    meta.textContent = `${lead.email} · ${lead.place} · ${lead.industry} · ${lead.sheets}`;
    const source = document.createElement("a"); source.href = lead.sourceUrl; source.rel = "noopener noreferrer"; source.target = "_blank"; source.textContent = "Quelle öffnen";
    const subject = document.createElement("p"); subject.innerHTML = "<strong>Betreff:</strong> "; subject.append(lead.subject);
    const pre = document.createElement("pre"); pre.textContent = lead.body;
    details.append(summary, meta, source, subject, pre); li.append(details); list.append(li);
  }
}

async function refresh() {
  try {
    const s = await api("/api/status");
    render(s);
    renderLeads((await api(`/api/leads/${s.day}`)).leads);
  } catch (error) { if (String(error.message) !== "Anmeldung nötig") text("status-line", `Status konnte nicht geladen werden: ${error.message}. Seite neu laden.`); }
}

$("primary").addEventListener("click", async () => {
  $("primary").disabled = true;
  try { await api("/api/run/start", { method: "POST", body: "{}" }); } catch (error) { text("status-line", `Start nicht möglich: ${error.message}`); }
  refresh();
});
$("pause").addEventListener("click", async () => { await api("/api/run/pause", { method: "POST", body: "{}" }).catch(() => {}); refresh(); });

refresh();
setInterval(() => { if (!document.hidden) refresh(); }, 5000);
