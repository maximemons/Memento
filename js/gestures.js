/**
 * Memento — zoom au geste.
 *
 *  - Écran tactile : pincer (deux doigts) pour zoomer / dézoomer.
 *  - Pavé tactile : pincer (ctrl + molette sous Chrome/Firefox/Edge, gestes Safari).
 *  - Clavier : + et −.
 *
 * Un geste = un cran de zoom. Pendant le pincement, la grille suit les doigts
 * (aperçu), puis revient en place une fois le cran franchi ou abandonné.
 */

const IN_THRESHOLD = 1.18;
const OUT_THRESHOLD = 0.85;
const WHEEL_STEP = 50;
const COOLDOWN_MS = 380;

export function attachZoom(el, { onZoomIn, onZoomOut, onPreview = () => {}, onRelease = () => {} }) {
  let startDist = 0;
  let scale = 1;
  let pinching = false;
  let lastStep = 0;

  const dist = (t) => Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY);
  const step = (dir) => {
    const now = Date.now();
    if (now - lastStep < COOLDOWN_MS) return;
    lastStep = now;
    dir > 0 ? onZoomIn() : onZoomOut();
  };
  const finish = () => {
    if (!pinching) return;
    pinching = false;
    if (scale >= IN_THRESHOLD) step(1);
    else if (scale <= OUT_THRESHOLD) step(-1);
    scale = 1;
    onRelease();
  };

  /* --- Tactile --- */
  el.addEventListener(
    "touchstart",
    (e) => {
      if (e.touches.length === 2) {
        pinching = true;
        startDist = dist(e.touches) || 1;
        scale = 1;
      }
    },
    { passive: true }
  );
  el.addEventListener(
    "touchmove",
    (e) => {
      if (!pinching || e.touches.length !== 2) return;
      e.preventDefault(); // pas de zoom de la page entière
      scale = dist(e.touches) / startDist;
      onPreview(Math.max(0.75, Math.min(1.3, scale)));
    },
    { passive: false }
  );
  el.addEventListener("touchend", (e) => e.touches.length < 2 && finish());
  el.addEventListener("touchcancel", finish);

  /* --- Pavé tactile (ctrl + molette) --- */
  let acc = 0;
  let accTimer;
  el.addEventListener(
    "wheel",
    (e) => {
      if (!e.ctrlKey) return;
      e.preventDefault();
      acc += e.deltaY;
      clearTimeout(accTimer);
      accTimer = setTimeout(() => (acc = 0), 250);
      if (acc <= -WHEEL_STEP) { acc = 0; step(1); }
      else if (acc >= WHEEL_STEP) { acc = 0; step(-1); }
    },
    { passive: false }
  );

  /* --- Safari (gestes du pavé tactile sur Mac, et blocage du zoom page sur iOS) --- */
  const isTouch = "ontouchstart" in window;
  el.addEventListener("gesturestart", (e) => e.preventDefault());
  el.addEventListener("gesturechange", (e) => {
    e.preventDefault();
    if (!isTouch) onPreview(Math.max(0.75, Math.min(1.3, e.scale)));
  });
  el.addEventListener("gestureend", (e) => {
    e.preventDefault();
    if (isTouch) return;
    if (e.scale >= IN_THRESHOLD) step(1);
    else if (e.scale <= OUT_THRESHOLD) step(-1);
    onRelease();
  });

  /* --- Clavier --- */
  document.addEventListener("keydown", (e) => {
    if (e.target.closest?.("input, textarea, select") || document.querySelector("dialog[open]")) return;
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key === "+" || e.key === "=") { e.preventDefault(); onZoomIn(); }
    else if (e.key === "-" || e.key === "_") { e.preventDefault(); onZoomOut(); }
  });
}
