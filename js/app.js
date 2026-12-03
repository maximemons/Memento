/**
 * Memento — application.
 *
 * Quatre échelles, de la plus large à la plus proche :
 *   vie      → 80 ans × 52 semaines depuis la naissance
 *   annees   → 80 cases, une par année de vie
 *   semaines → l'année en cours, semaine ISO par semaine (vue par défaut)
 *   mois     → les 12 mois de l'année en cours
 */

import { Store } from "./store.js";
import { attachZoom } from "./gestures.js";
import * as T from "./time-core.js";

const $ = (s, root = document) => root.querySelector(s);
const store = new Store();

const LEVELS = ["vie", "annees", "semaines", "mois"]; // gauche = dézoomé, droite = zoomé
const LEVEL_NAMES = { vie: "Vie", annees: "Années", semaines: "Semaines", mois: "Mois" };
const NEEDS_BIRTH = new Set(["vie", "annees"]);

const esc = (s) =>
  String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

/* ==========================================================================
   État
   ========================================================================== */

let level = LEVELS.includes(location.hash.slice(1)) ? location.hash.slice(1) : store.prefs().zoom;
if (!LEVELS.includes(level)) level = "semaines";
let model = null; // vue en cours (cases, textes)
let openCell = null; // case affichée dans le détail

const birth = () => T.parseISODate(store.prefs().birthDate);

/* ==========================================================================
   Construction des vues
   ========================================================================== */

/** État d'une case [start, end] (numéros de jour) par rapport à aujourd'hui. */
function cellState(start, end, t, frac) {
  if (end < t) return { state: "past", fill: 1 };
  if (start > t) return { state: "future", fill: 0 };
  return { state: "now", fill: (t - start + frac) / (end - start + 1) };
}

function yearProgress(now) {
  const y = now.getFullYear();
  const doy = T.dayNum(now) - T.dayNum(new Date(y, 0, 1));
  const diy = T.daysInYear(y);
  return { value: (doy + T.dayFraction(now)) / diy, left: diy - doy - 1, y };
}

function lifeSpan(b) {
  const start = T.dayNum(b);
  const end = T.dayNum(T.addYears(b, T.LIFE_YEARS)) - 1;
  return { start, end };
}

function buildMois(now) {
  const t = T.dayNum(now), frac = T.dayFraction(now);
  const y = now.getFullYear(), m = now.getMonth(), d = now.getDate();
  const dim = T.daysInMonth(y, m);
  const yp = yearProgress(now);
  const cells = [];
  for (let i = 0; i < 12; i++) {
    const start = T.dayNum(new Date(y, i, 1));
    const end = start + T.daysInMonth(y, i) - 1;
    cells.push({
      start, end, ...cellState(start, end, t, frac),
      label: T.monthShort(i), sub: `${T.daysInMonth(y, i)} j`,
      kicker: `Mois ${i + 1} sur 12`, title: `${T.monthName(i)} ${y}`,
    });
  }
  return {
    kicker: `${y} · les mois`,
    headline: T.monthName(m), sub: `mois ${m + 1} sur 12`,
    progress: { value: yp.value, label: `${T.pct(yp.value)} de ${y} écoulé · ${T.plural(yp.left, "jour restant", "jours restants")}` },
    stats: [
      [`${d}`, `jour du mois, sur ${dim}`],
      [T.n(dim - d), "jours restants ce mois"],
      [T.n(11 - m), "mois entiers restants"],
    ],
    cols: 3, cells,
  };
}

function buildSemaines(now) {
  const t = T.dayNum(now), frac = T.dayFraction(now);
  const { year, week } = T.isoWeek(now);
  const total = T.isoWeeksInYear(year);
  const yp = yearProgress(now);
  const cells = [];
  const rowLabels = {};
  for (let w = 1; w <= total; w++) {
    const start = T.isoWeekStart(year, w);
    const end = start + 6;
    const a = T.fromDayNum(start), b = T.fromDayNum(end);
    cells.push({
      start, end, ...cellState(start, end, t, frac),
      label: String(w), kicker: `Semaine ${w} sur ${total} · ${year}`,
      title: `Du ${T.shortDate(a)} au ${T.longDate(b)}`,
    });
    if ((w - 1) % 13 === 0) rowLabels[w - 1] = w <= 52 ? `T${(w - 1) / 13 + 1}` : "";
  }
  return {
    kicker: `${year} · les semaines`,
    headline: `Semaine ${week}`, sub: `sur ${total}`,
    progress: { value: yp.value, label: `${T.pct(yp.value)} de ${yp.y} écoulé · ${T.plural(yp.left, "jour restant", "jours restants")}` },
    stats: [
      [T.n(week - 1), "semaines écoulées"],
      [T.n(total - week), "semaines restantes"],
      [T.n(yp.left), "jours restants dans l’année"],
    ],
    cols: 13, rowLabels, cells,
  };
}

function lifeHeader(now, b) {
  const t = T.dayNum(now);
  const age = T.ageAt(b, now);
  const span = lifeSpan(b);
  const value = Math.min(1, (t - span.start + T.dayFraction(now)) / (span.end - span.start + 1));
  const nextBday = T.dayNum(T.addYears(b, age + 1)) - t;
  return { t, age, span, value, nextBday };
}

function buildAnnees(now, b) {
  const h = lifeHeader(now, b), frac = T.dayFraction(now);
  const cells = [];
  const rowLabels = {};
  for (let k = 0; k < T.LIFE_YEARS; k++) {
    const sd = T.addYears(b, k), ed = T.addYears(b, k + 1);
    const start = T.dayNum(sd), end = T.dayNum(ed) - 1;
    cells.push({
      start, end, ...cellState(start, end, h.t, frac),
      label: String(k), age: k,
      kicker: `Année de tes ${k} ${k > 1 ? "ans" : "an"}`,
      title: `Du ${T.shortDate(sd)} ${sd.getFullYear()} au ${T.longDate(T.fromDayNum(end))}`,
    });
    if (k % 10 === 0) rowLabels[k] = String(k);
  }
  const over = h.age >= T.LIFE_YEARS;
  return {
    kicker: "La vie · les années",
    headline: `${h.age} ans`, sub: over ? "au-delà des 80" : `année ${h.age + 1} sur 80`,
    progress: { value: h.value, label: `${T.pct(h.value)} des 80 ans · prochain anniversaire dans ${T.plural(h.nextBday, "jour", "jours")}` },
    stats: [
      [T.n(h.age), "années vécues"],
      [T.n(Math.max(0, T.LIFE_YEARS - h.age - 1)), "années pleines jusqu’à 80"],
      [T.n(h.nextBday), "jours avant ton anniversaire"],
    ],
    cols: 10, rowLabels, cells,
  };
}

function buildVie(now, b) {
  const h = lifeHeader(now, b), frac = T.dayFraction(now);
  const cells = [];
  const rowLabels = {};
  let lived = 0;
  let current = null;
  for (let k = 0; k < T.LIFE_YEARS; k++) {
    const bk = T.dayNum(T.addYears(b, k));
    const bk1 = T.dayNum(T.addYears(b, k + 1));
    for (let w = 0; w < T.LIFE_WEEKS_PER_YEAR; w++) {
      const start = bk + w * 7;
      const end = w === T.LIFE_WEEKS_PER_YEAR - 1 ? bk1 - 1 : start + 6;
      const st = cellState(start, end, h.t, frac);
      if (st.state === "past") lived++;
      if (st.state === "now") current = { k, w };
      cells.push({
        start, end, ...st, age: k,
        kicker: `Semaine ${w + 1} de tes ${k} ${k > 1 ? "ans" : "an"}`,
        title: `Du ${T.shortDate(T.fromDayNum(start))} au ${T.longDate(T.fromDayNum(end))}`,
      });
    }
    if (k % 10 === 0) rowLabels[k * T.LIFE_WEEKS_PER_YEAR] = String(k);
  }
  const total = T.LIFE_YEARS * T.LIFE_WEEKS_PER_YEAR;
  return {
    kicker: "La vie · 80 ans en semaines",
    headline: `${T.n(lived)} semaines`, sub: `vécues sur ${T.n(total)}`,
    progress: { value: h.value, label: `${T.pct(h.value)} des 80 ans · ${T.n(h.t - h.span.start)} jours vécus` },
    stats: [
      [T.n(Math.max(0, total - lived - (current ? 1 : 0))), "semaines jusqu’à 80 ans"],
      [current ? `${current.w + 1}` : "—", current ? `semaine de tes ${current.k} ans` : "au-delà des 80 ans"],
      [T.n(h.age), "ans"],
    ],
    cols: T.LIFE_WEEKS_PER_YEAR, rowLabels, cells,
  };
}

function buildModel(lvl, now) {
  const b = birth();
  let m;
  if (NEEDS_BIRTH.has(lvl) && !b) m = { needsBirth: true, cells: [] };
  else if (lvl === "mois") m = buildMois(now);
  else if (lvl === "semaines") m = buildSemaines(now);
  else if (lvl === "annees") m = buildAnnees(now, b);
  else m = buildVie(now, b);

  // Jalons rattachés à leur case
  const ms = store.getMilestones()
    .map((x) => ({ ...x, dn: T.dayNum(T.parseISODate(x.date) || new Date(NaN)) }))
    .filter((x) => Number.isFinite(x.dn));
  if (m.cells.length && ms.length) {
    const first = m.cells[0].start, last = m.cells[m.cells.length - 1].end;
    for (const x of ms) {
      if (x.dn < first || x.dn > last) continue;
      // recherche dichotomique : les cases sont triées et contiguës
      let lo = 0, hi = m.cells.length - 1;
      while (lo < hi) {
        const mid = (lo + hi + 1) >> 1;
        if (m.cells[mid].start <= x.dn) lo = mid; else hi = mid - 1;
      }
      (m.cells[lo].ms ||= []).push(x);
    }
  }
  return m;
}

/* ==========================================================================
   Rendu
   ========================================================================== */

const grid = $("#grid");
const gridWrap = $("#gridWrap");

function render(anim = "") {
  const now = new Date();
  model = buildModel(level, now);

  $("#main").className = `lvl-${level}`;
  renderZoombar();

  const empty = model.needsBirth;
  $("#empty").hidden = !empty;
  gridWrap.hidden = empty;
  document.querySelector(".summary").hidden = empty;
  document.querySelector(".legend").hidden = empty;

  if (empty) {
    grid.innerHTML = "";
    return;
  }

  $("#kicker").textContent = model.kicker;
  $("#headline").textContent = model.headline;
  $("#headlineSub").textContent = model.sub;
  $("#progressBar").style.width = `${(model.progress.value * 100).toFixed(2)}%`;
  $("#progressLabel").textContent = model.progress.label;
  $("#stats").innerHTML = model.stats
    .map(([v, l]) => `<div><dt>${esc(l)}</dt><dd>${esc(v)}</dd></div>`)
    .join("");

  // Grille
  const tag = level === "vie" ? "i" : "button";
  const hasLabels = !!model.rowLabels;
  const html = [];
  model.cells.forEach((c, i) => {
    if (hasLabels && i % model.cols === 0) html.push(`<span class="rl">${esc(model.rowLabels[i] ?? "")}</span>`);
    const cls = `c ${c.state}${c.ms ? " ms" : ""}`;
    const style = c.state === "now" ? ` style="--f:${c.fill.toFixed(3)}"` : "";
    const aria = tag === "button" ? ` type="button" aria-label="${esc(c.kicker)}${c.state === "now" ? " (en cours)" : ""}"` : "";
    let inner = "";
    if (level === "mois") inner = `<em>${esc(c.sub)}</em><span>${esc(c.label)}</span>`;
    else if (c.label != null) inner = `<span>${esc(c.label)}</span>`;
    html.push(`<${tag} class="${cls}" data-i="${i}"${aria}${style}>${inner}</${tag}>`);
  });
  grid.innerHTML = html.join("");
  grid.classList.toggle("has-labels", hasLabels);

  if (anim) {
    grid.classList.remove("anim-in", "anim-out");
    void grid.offsetWidth;
    grid.classList.add(anim);
  }
}

function renderZoombar() {
  const i = LEVELS.indexOf(level);
  $("#zoomLabel").textContent = LEVEL_NAMES[level];
  $("#zoomOut").disabled = i === 0;
  $("#zoomIn").disabled = i === LEVELS.length - 1;
  $("#zoomDots").innerHTML = LEVELS.map(
    (l) => `<button type="button" role="tab" data-level="${l}" aria-selected="${l === level}" aria-label="${LEVEL_NAMES[l]}"></button>`
  ).join("");
}

/* ==========================================================================
   Échelle (zoom)
   ========================================================================== */

function setLevel(next) {
  if (!LEVELS.includes(next) || next === level) return;
  const anim = LEVELS.indexOf(next) > LEVELS.indexOf(level) ? "anim-in" : "anim-out";
  level = next;
  store.setPrefs({ zoom: level, hintSeen: true });
  $("#hint").hidden = true;
  history.replaceState(null, "", `#${level}`);
  render(anim);
}
const zoomIn = () => setLevel(LEVELS[Math.min(LEVELS.length - 1, LEVELS.indexOf(level) + 1)]);
const zoomOut = () => setLevel(LEVELS[Math.max(0, LEVELS.indexOf(level) - 1)]);

$("#zoomIn").addEventListener("click", zoomIn);
$("#zoomOut").addEventListener("click", zoomOut);
$("#zoomDots").addEventListener("click", (e) => {
  const b = e.target.closest("[data-level]");
  if (b) setLevel(b.dataset.level);
});

attachZoom($("#stage"), {
  onZoomIn: zoomIn,
  onZoomOut: zoomOut,
  onPreview: (s) => {
    gridWrap.classList.add("pinching");
    gridWrap.style.transform = `scale(${s})`;
  },
  onRelease: () => {
    gridWrap.classList.remove("pinching");
    gridWrap.style.transform = "";
  },
});

window.addEventListener("hashchange", () => {
  const h = location.hash.slice(1);
  if (LEVELS.includes(h)) setLevel(h);
});

/* ==========================================================================
   Détail d'une case & jalons
   ========================================================================== */

const cellDialog = $("#cellDialog");

grid.addEventListener("click", (e) => {
  const el = e.target.closest("[data-i]");
  if (!el || !model) return;
  openCell = +el.dataset.i;
  fillCellDialog(true);
  cellDialog.showModal();
});

function describeState(c, now) {
  const t = T.dayNum(now);
  if (c.state === "now") {
    const left = c.end - t;
    return `<b>En cours</b> · ${T.pct(c.fill)} écoulé${left > 0 ? ` · encore ${T.humanSpan(left)}` : " · dernier jour"}`;
  }
  if (c.state === "past") return `<b>Écoulé</b> · il y a ${T.humanSpan(t - c.end)}`;
  return `<b>À venir</b> · dans ${T.humanSpan(c.start - t)}`;
}

function msItem(m) {
  const d = T.parseISODate(m.date);
  return `<li><span class="ms-text"><b>${esc(m.label)}</b><small>${esc(d ? T.longDate(d) : m.date)}</small></span>
    <button class="ms-del" type="button" data-del="${esc(m.id)}" aria-label="Supprimer le jalon ${esc(m.label)}">
      <svg aria-hidden="true"><use href="#i-trash"/></svg></button></li>`;
}

function fillCellDialog(resetForm = false) {
  const c = model.cells[openCell];
  if (!c) return;
  const now = new Date();
  $("#cellKicker").textContent = c.kicker;
  $("#cellTitle").textContent = c.title;
  $("#cellState").innerHTML = describeState(c, now);
  $("#cellMilestones").innerHTML = (c.ms || []).map(msItem).join("");

  const dateInput = $("#msDate");
  dateInput.min = T.toISODate(T.fromDayNum(c.start));
  dateInput.max = T.toISODate(T.fromDayNum(c.end));
  if (resetForm) {
    const t = T.dayNum(now);
    dateInput.value = T.toISODate(T.fromDayNum(c.state === "now" ? t : c.start));
    $("#msLabel").value = "";
  }
}

$("#msForm").addEventListener("submit", (e) => {
  e.preventDefault();
  try {
    store.addMilestone({ date: $("#msDate").value, label: $("#msLabel").value });
    $("#msLabel").value = "";
    render();
    fillCellDialog();
    toast("Jalon ajouté");
  } catch (err) {
    toast(err.message);
  }
});

document.addEventListener("click", (e) => {
  const del = e.target.closest("[data-del]");
  if (!del) return;
  store.deleteMilestone(del.dataset.del);
  render();
  if (cellDialog.open) fillCellDialog();
  if (settingsDialog.open) fillSettings();
  toast("Jalon supprimé");
});

/* ==========================================================================
   Réglages
   ========================================================================== */

const settingsDialog = $("#settingsDialog");
const today = () => T.toISODate(new Date());

function fillSettings() {
  const p = store.prefs();
  $("#birthInput").value = p.birthDate || "";
  $("#birthInput").max = today();
  $("#allMilestones").innerHTML = store.getMilestones().map(msItem).join("");
}

function validBirth(v) {
  const d = T.parseISODate(v);
  if (!d) return null;
  if (d.getFullYear() < 1900 || T.dayNum(d) > T.dayNum(new Date())) return null;
  return v;
}

$("#settingsBtn").addEventListener("click", () => {
  fillSettings();
  settingsDialog.showModal();
});
const openBirth = () => {
  fillSettings();
  settingsDialog.showModal();
  setTimeout(() => $("#birthInput").focus(), 50);
};
$("#emptyBirth").addEventListener("click", openBirth);

$("#birthInput").addEventListener("change", (e) => {
  const v = e.target.value;
  if (!v) {
    store.setPrefs({ birthDate: null });
    render();
    toast("Date de naissance retirée");
    return;
  }
  if (!validBirth(v)) {
    toast("Date de naissance invalide");
    e.target.value = store.prefs().birthDate || "";
    return;
  }
  store.setPrefs({ birthDate: v });
  render();
  toast("Date de naissance enregistrée");
});

$("#exportBtn").addEventListener("click", () => {
  const blob = new Blob([JSON.stringify(store.exportData(), null, 2)], { type: "application/json" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `memento-${today()}.json`;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
});

$("#importInput").addEventListener("change", async (e) => {
  const file = e.target.files[0];
  e.target.value = "";
  if (!file) return;
  try {
    const count = store.importData(JSON.parse(await file.text()));
    fillSettings();
    render();
    toast(`Sauvegarde importée · ${T.plural(count, "jalon", "jalons")}`);
  } catch (err) {
    toast(err instanceof SyntaxError ? "Fichier illisible" : err.message);
  }
});

$("#wipeLocal").addEventListener("click", () => {
  if (!confirm("Effacer la date de naissance, les jalons et les réglages de cet appareil ?")) return;
  store.wipe();
  settingsDialog.close();
  level = "semaines";
  history.replaceState(null, "", "#semaines");
  render();
  toast("Données effacées");
});

/* Fermeture des dialogues : bouton × ou clic sur le fond */
for (const d of document.querySelectorAll("dialog")) {
  d.addEventListener("click", (e) => {
    if (e.target === d || e.target.closest("[data-close]")) d.close();
  });
}

/* ==========================================================================
   Premier lancement
   ========================================================================== */

const welcome = $("#welcomeDialog");
$("#welcomeBirth").max = today();
welcome.addEventListener("close", () => {
  store.setPrefs({ welcomed: true });
  if (welcome.returnValue === "ok") {
    const v = validBirth($("#welcomeBirth").value);
    if (v) {
      store.setPrefs({ birthDate: v });
      render();
      toast("C’est parti");
    } else if ($("#welcomeBirth").value) {
      toast("Date invalide : tu pourras la saisir dans les réglages");
    }
  }
});

/* ==========================================================================
   Divers
   ========================================================================== */

let toastTimer;
function toast(msg) {
  const el = $("#toast");
  el.textContent = msg;
  el.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove("show"), 2200);
}

/* Le jour change : on redessine à minuit et au retour sur l'appli */
function scheduleMidnight() {
  const now = new Date();
  const next = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 0, 0, 5);
  setTimeout(() => { render(); scheduleMidnight(); }, next - now);
}
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible" && !document.querySelector("dialog[open]")) render();
});

/* Démarrage */
history.replaceState(null, "", `#${level}`);
render();
scheduleMidnight();
if (!store.prefs().hintSeen) $("#hint").hidden = false;
const p0 = store.prefs();
if (!p0.birthDate && !p0.welcomed) welcome.showModal();

if ("serviceWorker" in navigator && location.protocol !== "file:") {
  navigator.serviceWorker.register("sw.js").catch(() => {});
}
