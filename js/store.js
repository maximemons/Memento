/**
 * Memento — stockage local.
 *
 * Tout reste dans le navigateur (localStorage) : date de naissance, jalons, préférences.
 * Aucune donnée n'est envoyée à un serveur.
 */

const LS = {
  prefs: "memento:prefs",
  milestones: "memento:milestones",
};
const MAX_MILESTONES = 500;

function readJSON(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}
function writeJSON(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch (err) {
    console.warn("Stockage local plein ou bloqué.", err);
  }
}
const newId = () =>
  crypto.randomUUID ? crypto.randomUUID() : String(Date.now()) + Math.random().toString(16).slice(2);
const isISODate = (s) => /^\d{4}-\d{2}-\d{2}$/.test(String(s));

export class Store {
  /* ---------- Préférences ---------- */

  prefs() {
    return {
      birthDate: null, // "AAAA-MM-JJ"
      zoom: "semaines", // mois | semaines | annees | vie | jours
      lifeYears: 83, // âge maximal des vues de vie (voir LIFE_YEARS_DEFAULT)
      hintSeen: false,
      ...readJSON(LS.prefs, {}),
    };
  }
  setPrefs(patch) {
    writeJSON(LS.prefs, { ...this.prefs(), ...patch });
  }

  /* ---------- Jalons ---------- */

  getMilestones() {
    return readJSON(LS.milestones, []).sort((a, b) => a.date.localeCompare(b.date));
  }

  addMilestone({ date, label }) {
    const clean = { date: String(date), label: String(label || "").trim().slice(0, 80) };
    if (!isISODate(clean.date)) throw new Error("Choisis une date.");
    if (!clean.label) throw new Error("Donne un nom au jalon.");
    const list = readJSON(LS.milestones, []);
    if (list.length >= MAX_MILESTONES) throw new Error("Trop de jalons : supprime-en quelques-uns.");
    const id = newId();
    list.push({ id, ...clean, createdAt: Date.now() });
    writeJSON(LS.milestones, list);
    return id;
  }

  deleteMilestone(id) {
    writeJSON(LS.milestones, readJSON(LS.milestones, []).filter((m) => m.id !== id));
  }

  /* ---------- Sauvegarde ---------- */

  exportData() {
    const { birthDate, zoom, lifeYears } = this.prefs();
    return { app: "memento", version: 1, exportedAt: new Date().toISOString(), prefs: { birthDate, zoom, lifeYears }, milestones: this.getMilestones() };
  }

  importData(data) {
    if (!data || data.app !== "memento" || !Array.isArray(data.milestones)) {
      throw new Error("Ce fichier n’est pas une sauvegarde Memento.");
    }
    const milestones = data.milestones
      .filter((m) => m && isISODate(m.date) && String(m.label || "").trim())
      .slice(0, MAX_MILESTONES)
      .map((m) => ({ id: newId(), date: m.date, label: String(m.label).trim().slice(0, 80), createdAt: Date.now() }));
    const birthDate = data.prefs && isISODate(data.prefs.birthDate) ? data.prefs.birthDate : this.prefs().birthDate;
    const ly = Number(data.prefs?.lifeYears);
    const lifeYears = Number.isInteger(ly) && ly >= 20 && ly <= 120 ? ly : this.prefs().lifeYears;
    writeJSON(LS.milestones, milestones);
    this.setPrefs({ birthDate, lifeYears });
    return milestones.length;
  }

  /** Efface tout ce que l'appli a rangé dans ce navigateur. */
  wipe() {
    Object.values(LS).forEach((k) => localStorage.removeItem(k));
  }
}
