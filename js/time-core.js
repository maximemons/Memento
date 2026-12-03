/**
 * Memento — calcul du temps.
 *
 * Toutes les dates sont manipulées comme des jours calendaires (sans heure) :
 * un « numéro de jour » = nombre de jours depuis le 1er janvier 1970, calculé en UTC
 * pour ne jamais être gêné par les changements d'heure.
 */

export const DAY_MS = 86400000;
/**
 * Âge maximal par défaut : âge moyen de décès d'un homme sportif en France.
 * Espérance de vie des hommes à la naissance en 2025 : 80,3 ans (Insee, bilan démographique 2025),
 * + 2,9 ans en moyenne pour les hommes physiquement actifs (Reimers et al., J Aging Res 2012) ≈ 83 ans.
 * Réglable dans les réglages, entre LIFE_YEARS_MIN et LIFE_YEARS_MAX.
 */
export const LIFE_YEARS_DEFAULT = 83;
export const LIFE_YEARS_MIN = 20;
export const LIFE_YEARS_MAX = 120;

/** Âge maximal valide (entier borné), ou la valeur par défaut. */
export function clampLifeYears(v) {
  const x = Math.round(Number(v));
  if (!Number.isFinite(x) || v === null || v === "") return LIFE_YEARS_DEFAULT;
  return Math.max(LIFE_YEARS_MIN, Math.min(LIFE_YEARS_MAX, x));
}
export const LIFE_WEEKS_PER_YEAR = 52;

/* ---------- Jours ---------- */

/** Numéro de jour d'une date locale. */
export const dayNum = (d) => Math.floor(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / DAY_MS);

/** Date locale (minuit) d'un numéro de jour. */
export function fromDayNum(n) {
  const u = new Date(n * DAY_MS);
  return new Date(u.getUTCFullYear(), u.getUTCMonth(), u.getUTCDate());
}

/** Date locale à partir de "AAAA-MM-JJ". Renvoie null si invalide. */
export function parseISODate(s) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(s || ""));
  if (!m) return null;
  const d = new Date(+m[1], +m[2] - 1, +m[3]);
  return d.getFullYear() === +m[1] && d.getMonth() === +m[2] - 1 && d.getDate() === +m[3] ? d : null;
}

/** "AAAA-MM-JJ" d'une date locale. */
export const toISODate = (d) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

export const daysInMonth = (y, m) => new Date(y, m + 1, 0).getDate();
export const daysInYear = (y) => ((y % 4 === 0 && y % 100 !== 0) || y % 400 === 0 ? 366 : 365);

/** Part de la journée en cours déjà écoulée (0 → 1). */
export const dayFraction = (now) =>
  (now.getHours() * 3600 + now.getMinutes() * 60 + now.getSeconds()) / 86400;

/** Même jour/mois, n années plus tard (le 29 février devient le 28 les années non bissextiles). */
export function addYears(d, n) {
  const y = d.getFullYear() + n;
  return new Date(y, d.getMonth(), Math.min(d.getDate(), daysInMonth(y, d.getMonth())));
}

/* ---------- Semaines ISO (lundi → dimanche) ---------- */

/** { year, week } ISO 8601 d'une date. */
export function isoWeek(d) {
  const t = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
  const dow = t.getUTCDay() || 7;
  t.setUTCDate(t.getUTCDate() + 4 - dow);
  const y = t.getUTCFullYear();
  const week = Math.ceil(((t - Date.UTC(y, 0, 1)) / DAY_MS + 1) / 7);
  return { year: y, week };
}

/** Nombre de semaines ISO d'une année (52 ou 53). */
export const isoWeeksInYear = (y) => isoWeek(new Date(y, 11, 28)).week;

/** Numéro de jour du lundi de la semaine ISO `w` de l'année `y`. */
export function isoWeekStart(y, w) {
  const jan4 = new Date(y, 0, 4);
  const dow = jan4.getDay() || 7;
  return dayNum(jan4) - (dow - 1) + (w - 1) * 7;
}

/* ---------- Âge ---------- */

/** Âge en années révolues à une date. */
export function ageAt(birth, d) {
  let a = d.getFullYear() - birth.getFullYear();
  if (dayNum(addYears(birth, a)) > dayNum(d)) a--;
  return a;
}

/* ---------- Mise en forme ---------- */

const fmtNum = new Intl.NumberFormat("fr-FR");
const fmtPct = new Intl.NumberFormat("fr-FR", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const fmtLong = new Intl.DateTimeFormat("fr-FR", { weekday: "short", day: "numeric", month: "long", year: "numeric" });
const fmtShort = new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "short" });
const fmtMonth = new Intl.DateTimeFormat("fr-FR", { month: "long" });
const fmtMonthShort = new Intl.DateTimeFormat("fr-FR", { month: "short" });

export const n = (x) => fmtNum.format(x);
export const pct = (x) => fmtPct.format(x * 100) + " %";
export const longDate = (d) => fmtLong.format(d);
export const shortDate = (d) => fmtShort.format(d);
export const monthName = (m) => {
  const s = fmtMonth.format(new Date(2000, m, 1));
  return s.charAt(0).toUpperCase() + s.slice(1);
};
export const monthShort = (m) => fmtMonthShort.format(new Date(2000, m, 1)).replace(".", "");
export const plural = (k, one, many) => `${n(k)} ${Math.abs(k) >= 2 ? many : one}`;

/** Durée lisible en jours/semaines/mois/années. */
export function humanSpan(days) {
  days = Math.abs(days);
  if (days < 14) return plural(days, "jour", "jours");
  if (days < 70) return plural(Math.round(days / 7), "semaine", "semaines");
  if (days < 730) return plural(Math.round(days / 30.44), "mois", "mois");
  return plural(Math.round(days / 365.25), "an", "ans");
}
