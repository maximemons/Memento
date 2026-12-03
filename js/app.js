/**
 * Memento — application.
 *
 * Cinq échelles, de la plus large à la plus proche :
 *   jours    → toute la vie jour par jour depuis la naissance (≈ 30 000 cases, dessinées sur un canvas)
 *   vie      → toute la vie × 52 semaines par an depuis la naissance
 *   annees   → une case par année de vie
 *
 * « Toute la vie » = l'âge maximal réglable (83 ans par défaut, voir time-core.js).
 *   semaines → l'année en cours, semaine ISO par semaine (vue par défaut)
 *   mois     → les 12 mois de l'année en cours
 */

import { Store } from "./store.js";
import { attachZoom } from "./gestures.js";
import * as T from "./time-core.js";

const $ = (s, root = document) => root.querySelector(s);
const store = new Store();

const LEVELS = ["jours", "vie", "annees", "semaines", "mois"]; // gauche = dézoomé, droite = zoomé
const LEVEL_NAMES = { jours: "Vie en jours", vie: "Vie en semaines", annees: "Années", semaines: "Semaines", mois: "Mois" };
const NEEDS_BIRTH = new Set(["jours", "vie", "annees"]);
const CANVAS_LEVELS = new Set(["jours"]);

/* Vue « jours » : chaque année de vie = une bande de 3 lignes × 122 jours (366 emplacements). */
const JOURS_COLS = 122;
const JOURS_ROWS = 3;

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
const lifeYears = () => T.clampLifeYears(store.prefs().lifeYears);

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

function lifeSpan(b, L) {
  const start = T.dayNum(b);
  const end = T.dayNum(T.addYears(b, L)) - 1;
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
  const L = lifeYears();
  const span = lifeSpan(b, L);
  const value = Math.min(1, (t - span.start + T.dayFraction(now)) / (span.end - span.start + 1));
  const nextBday = T.dayNum(T.addYears(b, age + 1)) - t;
  return { t, age, span, value, nextBday, L };
}

function buildAnnees(now, b) {
  const h = lifeHeader(now, b), frac = T.dayFraction(now);
  const cells = [];
  const rowLabels = {};
  for (let k = 0; k < h.L; k++) {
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
  const over = h.age >= h.L;
  return {
    kicker: "La vie · les années",
    headline: `${h.age} ans`, sub: over ? `au-delà des ${h.L}` : `année ${h.age + 1} sur ${h.L}`,
    progress: { value: h.value, label: `${T.pct(h.value)} des ${h.L} ans · prochain anniversaire dans ${T.plural(h.nextBday, "jour", "jours")}` },
    stats: [
      [T.n(h.age), "années vécues"],
      [T.n(Math.max(0, h.L - h.age - 1)), `années pleines jusqu’à ${h.L}`],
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
  for (let k = 0; k < h.L; k++) {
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
  const total = h.L * T.LIFE_WEEKS_PER_YEAR;
  return {
    kicker: `La vie · ${h.L} ans en semaines`,
    headline: `${T.n(lived)} semaines`, sub: `vécues sur ${T.n(total)}`,
    progress: { value: h.value, label: `${T.pct(h.value)} des ${h.L} ans · ${T.n(h.t - h.span.start)} jours vécus` },
    stats: [
      [T.n(Math.max(0, total - lived - (current ? 1 : 0))), `semaines jusqu’à ${h.L} ans`],
      [current ? `${current.w + 1}` : "—", current ? `semaine de tes ${current.k} ans` : `au-delà des ${h.L} ans`],
      [T.n(h.age), "ans"],
    ],
    cols: T.LIFE_WEEKS_PER_YEAR, rowLabels, cells,
  };
}

function buildJours(now, b) {
  const h = lifeHeader(now, b), frac = T.dayFraction(now);
  const cells = [];
  const years = []; // index de la première case de chaque année de vie
  let lived = 0;
  let current = null;
  for (let k = 0; k < h.L; k++) {
    const bk = T.dayNum(T.addYears(b, k));
    const bk1 = T.dayNum(T.addYears(b, k + 1));
    years.push(cells.length);
    for (let s = bk; s < bk1; s++) {
      const st = cellState(s, s, h.t, frac);
      if (st.state === "past") lived++;
      else if (st.state === "now") current = { k, d: s - bk };
      cells.push({ start: s, end: s, state: st.state, fill: st.fill, age: k, d: s - bk });
    }
  }
  const total = cells.length;
  const dayNo = h.t - h.span.start + 1; // aujourd'hui = ton n-ième jour
  const nextK = (Math.floor(dayNo / 1000) + 1) * 1000;
  const nextKDate = T.fromDayNum(h.span.start + nextK - 1);
  const yearLen = current ? (years[current.k + 1] ?? total) - years[current.k] : 0;
  return {
    canvas: true,
    kicker: `La vie · ${h.L} ans en jours`,
    headline: `${T.n(lived)} jours`, sub: `vécus sur ${T.n(total)}`,
    progress: { value: h.value, label: `${T.pct(h.value)} des ${h.L} ans · aujourd’hui, ton ${T.n(dayNo)}ᵉ jour` },
    stats: [
      [T.n(Math.max(0, total - lived - (current ? 1 : 0))), `jours jusqu’à ${h.L} ans`],
      current ? [`${current.d + 1}`, `jour de tes ${current.k} ${current.k > 1 ? "ans" : "an"}, sur ${yearLen}`] : ["—", `au-delà des ${h.L} ans`],
      [T.n(nextK - dayNo), `jours avant ton ${T.n(nextK)}ᵉ jour (${T.shortDate(nextKDate)} ${nextKDate.getFullYear()})`],
    ],
    years, cells,
    kickerOf: (c) => `Jour ${T.n(c.d + 1)} de tes ${c.age} ${c.age > 1 ? "ans" : "an"}`,
    titleOf: (c) => {
      const s = T.longDate(T.fromDayNum(c.start));
      return s.charAt(0).toUpperCase() + s.slice(1);
    },
  };
}
function buildModel(lvl, now) {
  const b = birth();
  let m;
  if (NEEDS_BIRTH.has(lvl) && !b) m = { needsBirth: true, cells: [] };
  else if (lvl === "mois") m = buildMois(now);
  else if (lvl === "semaines") m = buildSemaines(now);
  else if (lvl === "annees") m = buildAnnees(now, b);
  else if (lvl === "jours") m = buildJours(now, b);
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
const canvas = $("#lifeCanvas");
let geo = null; // géométrie du canvas, pour retrouver la case touchée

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
    canvas.hidden = true;
    geo = null;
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

  // Vie en jours : canvas (des dizaines de milliers de cases)
  const useCanvas = !!model.canvas;
  canvas.hidden = !useCanvas;
  grid.hidden = useCanvas;
  if (useCanvas) {
    grid.innerHTML = "";
    canvas.setAttribute("aria-label", `${model.headline} ${model.sub}. ${model.progress.label}`);
    drawCanvas();
    playAnim(canvas, anim);
    return;
  }
  geo = null;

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
  playAnim(grid, anim);
}

function playAnim(el, anim) {
  if (!anim) return;
  el.classList.remove("anim-in", "anim-out");
  void el.offsetWidth;
  el.classList.add(anim);
}

/** Dessine la vie en jours : une bande de JOURS_ROWS × JOURS_COLS jours par année de vie. */
function drawCanvas() {
  if (!model?.canvas) return;
  const W = gridWrap.clientWidth;
  if (!W) return;
  const css = getComputedStyle(document.documentElement);
  const col = (v) => css.getPropertyValue(v).trim();

  const labW = 24;
  const pitch = (W - labW) / JOURS_COLS;
  const gap = Math.max(0.5, pitch * 0.18);
  const size = pitch - gap;
  const yearGap = Math.max(2, pitch * 0.9);
  const bandH = JOURS_ROWS * pitch + yearGap;
  const H = Math.ceil(model.years.length * bandH);
  const dpr = Math.min(3, window.devicePixelRatio || 1);

  canvas.style.height = `${H}px`;
  canvas.width = Math.round(W * dpr);
  canvas.height = Math.round(H * dpr);
  const ctx = canvas.getContext("2d");
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, W, H);

  // Un chemin par couleur : ~29 000 rectangles dessinés en quelques millisecondes
  const paths = { future: new Path2D(), past: new Path2D(), ms: new Path2D() };
  let nowCell = null;
  const { cells, years } = model;
  for (let k = 0; k < years.length; k++) {
    const first = years[k], next = years[k + 1] ?? cells.length;
    const y0 = k * bandH;
    for (let i = first; i < next; i++) {
      const d = i - first;
      const x = labW + (d % JOURS_COLS) * pitch;
      const y = y0 + Math.floor(d / JOURS_COLS) * pitch;
      const c = cells[i];
      if (c.state === "now") nowCell = { x, y, ms: !!c.ms };
      else paths[c.ms ? "ms" : c.state].rect(x, y, size, size);
    }
  }
  ctx.fillStyle = col("--future-line"); ctx.fill(paths.future);
  ctx.fillStyle = col("--past"); ctx.fill(paths.past);
  ctx.fillStyle = col("--mark"); ctx.fill(paths.ms);

  // Aujourd'hui : une case ambre, agrandie et cerclée pour rester visible
  if (nowCell) {
    const r = Math.max(3, pitch * 1.2);
    ctx.fillStyle = "rgba(232,163,61,.28)";
    ctx.beginPath();
    ctx.arc(nowCell.x + size / 2, nowCell.y + size / 2, r + 3, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = col("--now");
    const s2 = Math.max(size, 3);
    ctx.fillRect(nowCell.x + size / 2 - s2 / 2, nowCell.y + size / 2 - s2 / 2, s2, s2);
    if (nowCell.ms) {
      ctx.strokeStyle = col("--mark");
      ctx.lineWidth = 1;
      ctx.strokeRect(nowCell.x + size / 2 - s2 / 2 - 1, nowCell.y + size / 2 - s2 / 2 - 1, s2 + 2, s2 + 2);
    }
  }

  // Âges, toutes les 10 années
  ctx.fillStyle = col("--ink-3");
  ctx.font = `10px ${col("--font-text")}`;
  ctx.textAlign = "right";
  ctx.textBaseline = "middle";
  for (let k = 0; k < years.length; k += 10) ctx.fillText(String(k), labW - 6, k * bandH + (JOURS_ROWS * pitch) / 2);

  geo = { labW, pitch, bandH };
}

/** Case du canvas sous un point (coordonnées écran), ou -1. */
function canvasIndexAt(clientX, clientY) {
  if (!geo || !model?.canvas) return -1;
  const r = canvas.getBoundingClientRect();
  const scale = r.width / canvas.clientWidth || 1; // au cas où la grille est en plein pincement
  const x = (clientX - r.left) / scale, y = (clientY - r.top) / scale;
  const k = Math.floor(y / geo.bandH);
  if (k < 0 || k >= model.years.length) return -1;
  const row = Math.min(JOURS_ROWS - 1, Math.floor((y - k * geo.bandH) / geo.pitch));
  const colI = Math.floor((x - geo.labW) / geo.pitch);
  if (colI < 0 || colI >= JOURS_COLS) return -1;
  const first = model.years[k], next = model.years[k + 1] ?? model.cells.length;
  const i = first + row * JOURS_COLS + colI;
  return i < next ? i : -1;
}

let resizeRaf = 0;
window.addEventListener("resize", () => {
  cancelAnimationFrame(resizeRaf);
  resizeRaf = requestAnimationFrame(drawCanvas);
});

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

// Pincement sur tout l'écran (sauf quand un dialogue est ouvert)
attachZoom({
  enabled: () => !document.querySelector("dialog[open]"),
  onZoomIn: zoomIn,
  onZoomOut: zoomOut,
  onPreview: (s, cx, cy) => {
    if (!gridWrap.classList.contains("pinching")) {
      // la grille grossit depuis le point entre les doigts, ramené dans la grille
      const r = gridWrap.getBoundingClientRect();
      const ox = Math.max(0, Math.min(r.width, cx - r.left));
      const oy = Math.max(0, Math.min(r.height, cy - r.top));
      gridWrap.style.transformOrigin = `${ox}px ${oy}px`;
      gridWrap.classList.add("pinching");
    }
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

function openCellAt(i) {
  if (!model || !model.cells[i]) return;
  openCell = i;
  fillCellDialog(true);
  cellDialog.showModal();
}

grid.addEventListener("click", (e) => {
  const el = e.target.closest("[data-i]");
  if (el) openCellAt(+el.dataset.i);
});

canvas.addEventListener("click", (e) => {
  const i = canvasIndexAt(e.clientX, e.clientY);
  if (i >= 0) openCellAt(i);
});

function describeState(c, now) {
  const t = T.dayNum(now);
  if (c.state === "now" && c.start === c.end) return `<b>Aujourd’hui</b> · ${T.pct(c.fill)} de la journée écoulée`;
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
  $("#cellKicker").textContent = c.kicker ?? model.kickerOf(c);
  $("#cellTitle").textContent = c.title ?? model.titleOf(c);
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
  $("#lifeInput").value = lifeYears();
  $("#lifeInput").min = T.LIFE_YEARS_MIN;
  $("#lifeInput").max = T.LIFE_YEARS_MAX;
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

function setLifeYears(v) {
  const L = T.clampLifeYears(v);
  $("#lifeInput").value = L;
  if (L === lifeYears()) return;
  store.setPrefs({ lifeYears: L });
  render();
  toast(`Âge maximal : ${L} ans`);
}
$("#lifeInput").addEventListener("change", (e) => {
  const raw = e.target.value.trim();
  if (!raw) { e.target.value = lifeYears(); return; }
  const v = Number(raw);
  if (!Number.isFinite(v)) { e.target.value = lifeYears(); toast("Âge invalide"); return; }
  if (v < T.LIFE_YEARS_MIN || v > T.LIFE_YEARS_MAX) toast(`Entre ${T.LIFE_YEARS_MIN} et ${T.LIFE_YEARS_MAX} ans`);
  setLifeYears(v);
});
$("#lifeReset").addEventListener("click", () => setLifeYears(T.LIFE_YEARS_DEFAULT));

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
