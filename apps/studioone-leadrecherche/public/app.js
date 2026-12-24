// Lead Research Engine: eine Hauptaktion, automatische Aktualisierung, einfache Bedienung.
"use strict";
const $ = (id) => document.getElementById(id);
const el = (tag, props = {}, ...children) => { const node = Object.assign(document.createElement(tag), props); node.append(...children); return node; };

async function api(path, options = {}) {
  const res = await fetch(path, { credentials: "same-origin", headers: { "Content-Type": "application/json" }, ...options });
  if (res.status === 401) { showLogin(); throw new Error("Anmeldung nötig"); }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `Fehler ${res.status}`);
  return data;
}

function showLogin() { $("login").hidden = false; $("app").hidden = true; }
function text(id, value) { $(id).textContent = String(value); }
const chf = (n) => `CHF ${Number(n || 0).toFixed(2)}`;

$("login-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  $("login-error").textContent = "";
  const res = await fetch("/api/login", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ password: $("password").value }) });
  if (!res.ok) { $("login-error").textContent = "Der Zugangscode stimmt nicht."; return; }
  $("login").hidden = true;
  refresh(true);
});

const STATUS = {
  RUNNING: "Die Recherche läuft. Sie können diese Seite schliessen, StudioONE arbeitet auf dem Server weiter.",
  PAUSED: "Die Recherche ist pausiert. Alle bisherigen Ergebnisse bleiben gespeichert.",
  COMPLETED: "Die heutige Recherche ist abgeschlossen.",
};

function render(s) {
  $("app").hidden = false;
  const run = s.run;
  const primary = $("primary");
  primary.disabled = false;
  if (!run) { primary.textContent = "Recherche starten"; text("status-line", "Heute wurde noch nicht recherchiert. Ein Klick genügt, StudioONE erledigt den Rest."); }
  else if (run.status === "RUNNING") { primary.textContent = "Recherche läuft …"; primary.disabled = true; text("status-line", STATUS.RUNNING); }
  else if (run.status === "PAUSED") { primary.textContent = "Recherche fortsetzen"; text("status-line", `${STATUS.PAUSED}${s.pausedReason ? ` Grund: ${s.pausedReason}` : ""}`); }
  else { primary.textContent = s.shortfall > 0 ? "Weitere Leads suchen" : "Abgeschlossen"; primary.disabled = s.shortfall === 0; text("status-line", `${STATUS.COMPLETED} ${s.shortfall > 0 ? `Es fehlen ${s.shortfall} Leads zum Tagesziel.` : "Tagesziel erreicht."}`); }
  $("pause").hidden = !(run && run.status === "RUNNING");
  text("verified", s.verifiedNew); text("target", s.target);
  const pct = Math.min(100, Math.round((s.verifiedNew / Math.max(1, s.target)) * 100));
  $("bar").setAttribute("aria-valuenow", String(pct)); $("bar-fill").style.width = `${pct}%`;
  text("pool", `${s.pool.inScope.toLocaleString("de-CH")} (${s.pool.open.toLocaleString("de-CH")} offen)`);
  text("processed", s.processedToday); text("contacts", s.identifiedContacts); text("duplicates", s.duplicates);
  text("excluded", s.excludedCustomers); text("reviews-count", s.reviewOpen); text("gaps", s.legacyGaps);
  text("drafts", s.drafts); text("sheets", s.sheetsConfirmed); text("cost", chf(s.costChf));
  $("badge-dedupe").className = `badge ${s.masterSynced ? "ok" : "warn"}`;
  $("badge-dedupe").textContent = s.masterSynced ? "Dublettenprüfung mit Masterliste aktiv" : "Masterliste noch nicht abgeglichen";
  const sheetsOk = s.verifiedNew > 0 && s.sheetsConfirmed === s.verifiedNew;
  $("badge-sheets").className = `badge ${sheetsOk ? "ok" : "warn"}`;
  $("badge-sheets").textContent = sheetsOk ? "Google-Sheets-Rücklesekontrolle abgeschlossen" : "Google-Sheets-Rücklesekontrolle offen";

  const advice = $("advice"); advice.replaceChildren();
  for (const a of s.advice) advice.append(el("li", {}, el("strong", { textContent: a.problem }), el("br"), `So geht es weiter: ${a.action}`, el("br"), `Zuständig: ${a.owner}`));
  $("advice-panel").hidden = !s.advice.length;

  const regions = $("regions"); regions.replaceChildren();
  for (const r of s.byRegion) regions.append(el("tr", {}, el("td", { textContent: r.label }), el("td", { textContent: String(r.delivered) }), el("td", { textContent: String(r.processed) })));
  const tbody = $("industries"); tbody.replaceChildren();
  for (const b of s.byIndustry) tbody.append(el("tr", {}, el("td", { textContent: b.label }), el("td", { textContent: String(b.delivered) }), el("td", { textContent: String(b.quota) })));
  const report = $("report"); report.replaceChildren();
  for (const [k, v] of Object.entries(s.report)) report.append(el("dt", { textContent: k }), el("dd", { textContent: String(v) }));
  $("xlsx").href = `/api/export/${s.day}.xlsx`; $("report-link").href = `/api/report/${s.day}.txt`;
}

function renderLeads(leads) {
  const list = $("leads"); list.replaceChildren();
  $("no-leads").hidden = leads.length > 0;
  for (const lead of leads) {
    const details = el("details");
    const summary = el("summary", { textContent: `${lead.organisation} – ${lead.person}, ${lead.role}` });
    const meta = el("p", { className: "meta", textContent: `${lead.email} · ${lead.place} · ${lead.region} · ${lead.industry} · ${lead.sheets}` });
    const source = el("a", { href: lead.sourceUrl, rel: "noopener noreferrer", target: "_blank", textContent: "Quelle öffnen" });
    const subject = el("p", {}, el("strong", { textContent: "Betreff: " }), lead.subject);
    const pre = el("pre", { textContent: lead.body });
    details.append(summary, meta, source, subject, pre);
    if (lead.editable) {
      const edit = el("button", { type: "button", className: "secondary", textContent: "Entwurf bearbeiten" });
      edit.addEventListener("click", () => openEditor(details, lead, [subject, pre, edit]));
      details.append(edit);
    }
    list.append(el("li", {}, details));
  }
}

function openEditor(container, lead, hide) {
  hide.forEach((n) => { n.hidden = true; });
  const subjectInput = el("input", { type: "text", value: lead.subject, maxLength: 140 });
  const bodyInput = el("textarea", { value: lead.body, rows: 18 });
  const msg = el("p", { role: "status" });
  const save = el("button", { type: "button", textContent: "Speichern" });
  const cancel = el("button", { type: "button", className: "secondary", textContent: "Abbrechen" });
  const form = el("div", { className: "editor" }, el("label", {}, "Betreff", subjectInput), el("label", {}, "Mailentwurf", bodyInput), el("div", { className: "row" }, save, cancel), msg);
  container.append(form);
  cancel.addEventListener("click", () => { form.remove(); hide.forEach((n) => { n.hidden = false; }); });
  save.addEventListener("click", async () => {
    save.disabled = true;
    try { await api(`/api/leads/${lead.id}`, { method: "PUT", body: JSON.stringify({ subject: subjectInput.value, body: bodyInput.value }) }); msg.textContent = "Gespeichert."; editing = false; refresh(); }
    catch (error) { msg.textContent = error.message; }
    save.disabled = false;
  });
  editing = true;
}

function renderReviews(cases) {
  const list = $("reviews"); list.replaceChildren();
  $("reviews-panel").hidden = !cases.length;
  for (const c of cases) {
    const yes = el("button", { type: "button", className: "secondary", textContent: "Neue Firma" });
    const no = el("button", { type: "button", className: "secondary", textContent: "Dublette" });
    const decide = async (decision) => { yes.disabled = no.disabled = true; await api(`/api/reviews/${c.id}`, { method: "POST", body: JSON.stringify({ decision }) }).catch(() => {}); refresh(); };
    yes.addEventListener("click", () => decide("NEW")); no.addEventListener("click", () => decide("DUPLICATE"));
    const link = el("a", { href: c.sourceUrl, rel: "noopener noreferrer", target: "_blank", textContent: "Zefix-Eintrag" });
    list.append(el("li", {}, el("strong", { textContent: `${c.candidate} (${c.place})` }), el("br"), `ähnlich wie «${c.matched}» aus ${c.matchedFrom}, Ähnlichkeit ${Math.round(c.score * 100)} %. `, link, el("div", { className: "row" }, yes, no)));
  }
}

function renderEvents(events) {
  const list = $("events"); list.replaceChildren();
  for (const e of events) list.append(el("li", { className: e.level.toLowerCase(), textContent: `${new Date(e.at).toLocaleTimeString("de-CH", { timeZone: "Europe/Zurich" })} · ${e.level === "ERROR" ? "Fehler" : e.level === "WARN" ? "Hinweis" : "Info"}: ${e.message}` }));
  if (!events.length) list.append(el("li", { textContent: "Keine Einträge heute." }));
}

function renderStats(periods, sync) {
  const tbody = $("stats"); tbody.replaceChildren();
  for (const p of periods) tbody.append(el("tr", {}, ...[`${p.days} Tage`, p.verified, p.perDay, `${p.targetHitDays} von ${p.runDays}`, p.sheetsConfirmed, p.costChf.toFixed(2)].map((v) => el("td", { textContent: String(v) }))));
  const last = sync.batches[0];
  text("sync-line", sync.readConfigured
    ? `Verbunden. Schreibziel: ${sync.writeTarget}${sync.writeAllowed ? "" : " (Schreiben ausgeschaltet)"}. ${last ? `Letzter Block: ${last.rows} Zeilen, ${last.status === "CONFIRMED" ? "rückgelesen und bestätigt" : last.status === "FAILED" ? `fehlgeschlagen (${last.message})` : last.message}.` : "Noch nichts geschrieben."}`
    : `Nicht verbunden: ${sync.problem}. Leads werden in der Excel-Tagesdatei gesichert.`);
}

let settingsLoaded = false;
let editing = false;
async function loadSettingsForm() {
  const { settings, options } = await api("/api/settings");
  const form = $("settings-form");
  for (const name of ["dailyTarget", "costLimitDayChf", "costLimitMonthChf", "maxContactsPerCompany", "dailyHour"]) form.elements[name].value = settings[name];
  const checks = (target, items, chosen, name) => { const box = $(target); box.replaceChildren(); for (const it of items) box.append(el("label", { className: "check" }, el("input", { type: "checkbox", name, value: it.key, checked: chosen.includes(it.key) }), ` ${it.label}`)); };
  checks("set-regions", options.regions, settings.regions, "regions");
  checks("set-industries", options.industries, settings.industries, "industries");
  const promo = settings.promotions[0];
  form.elements.promoText.value = promo ? promo.text : ""; form.elements.promoFrom.value = promo ? promo.validFrom : ""; form.elements.promoUntil.value = promo ? promo.validUntil : "";
  settingsLoaded = true;
}

$("settings-panel").addEventListener("toggle", () => { if ($("settings-panel").open && !settingsLoaded) loadSettingsForm().catch((e) => text("settings-msg", e.message)); });
$("settings-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  const f = event.target.elements;
  const picked = (name) => [...document.querySelectorAll(`input[name="${name}"]:checked`)].map((i) => i.value);
  const promoText = f.promoText.value.trim();
  const payload = {
    dailyTarget: Number(f.dailyTarget.value), costLimitDayChf: Number(f.costLimitDayChf.value), costLimitMonthChf: Number(f.costLimitMonthChf.value),
    maxContactsPerCompany: Number(f.maxContactsPerCompany.value), dailyHour: Number(f.dailyHour.value),
    regions: picked("regions"), industries: picked("industries"),
    promotions: promoText ? [{ text: promoText, validFrom: f.promoFrom.value, validUntil: f.promoUntil.value }] : [],
  };
  try { await api("/api/settings", { method: "PUT", body: JSON.stringify(payload) }); text("settings-msg", "Gespeichert. Gilt ab dem nächsten Planungsschritt."); refresh(); }
  catch (error) { text("settings-msg", error.message); }
});

$("import-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  const file = $("import-file").files[0];
  if (!file) return;
  text("import-msg", "Datei wird eingelesen …");
  try {
    const res = await fetch(`/api/import/legacy?name=${encodeURIComponent(file.name)}`, { method: "POST", credentials: "same-origin", headers: { "Content-Type": "application/octet-stream" }, body: file });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || `Fehler ${res.status}`);
    text("import-msg", data.duplicateFile ? "Diese Datei wurde schon importiert. Nichts geändert." : `${data.records} Datensätze aus ${data.sheets} Blättern übernommen, ${data.keys} neue Registereinträge, ${data.gaps} historische Nachträge.`);
    refresh();
  } catch (error) { text("import-msg", `Import nicht möglich: ${error.message}`); }
});

async function refresh(full = false) {
  try {
    const s = await api("/api/status");
    render(s);
    if (!editing) renderLeads((await api(`/api/leads/${s.day}`)).leads);
    renderReviews((await api("/api/reviews")).cases);
    if (full || $("ops-panel").open) {
      const [events, stats, sync] = await Promise.all([api(`/api/events?day=${s.day}`), api("/api/stats"), api("/api/sync")]);
      renderEvents(events.events); renderStats(stats.periods, sync);
    }
  } catch (error) { if (String(error.message) !== "Anmeldung nötig") text("status-line", `Status konnte nicht geladen werden: ${error.message}. Seite neu laden.`); }
}

$("primary").addEventListener("click", async () => {
  $("primary").disabled = true;
  try { await api("/api/run/start", { method: "POST", body: "{}" }); } catch (error) { text("status-line", `Start nicht möglich: ${error.message}`); }
  refresh();
});
$("pause").addEventListener("click", async () => { await api("/api/run/pause", { method: "POST", body: "{}" }).catch(() => {}); refresh(); });
$("ops-panel").addEventListener("toggle", () => { if ($("ops-panel").open) refresh(true); });

refresh(true);
setInterval(() => { if (!document.hidden) refresh(); }, 5000);
