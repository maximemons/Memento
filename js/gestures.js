/**
 * Memento — zoom au geste, sur tout l'écran.
 *
 *  - Écran tactile : pincer (deux doigts) n'importe où pour zoomer / dézoomer.
 *  - Pavé tactile : pincer (ctrl + molette sous Chrome/Firefox/Edge, gestes Safari).
 *  - Clavier : + et −.
 *
 * Un geste = un cran de zoom. Pendant le pincement, la grille suit les doigts
 * (aperçu, centré sous les doigts), puis revient en place une fois le cran
 * franchi ou abandonné. Le zoom natif de la page est bloqué : le pincement
 * sert à changer d'échelle.
 *
 * Rien ne se déclenche quand `enabled()` renvoie false (ex. : un dialogue est ouvert).
 */

const IN_THRESHOLD = 1.18;
const OUT_THRESHOLD = 0.85;
const WHEEL_STEP = 50;
const COOLDOWN_MS = 380;
const CLICK_GUARD_MS = 400;

const clampPreview = (s) => Math.max(0.75, Math.min(1.3, s));

export function attachZoom({
  onZoomIn,
  onZoomOut,
  onPreview = () => {},
  onRelease = () => {},
  enabled = () => true,
}) {
  let startDist = 0;
  let scale = 1;
  let pinching = false;
  let center = { x: innerWidth / 2, y: innerHeight / 2 };
  let lastStep = 0;
  let clickGuardUntil = 0;

  const dist = (t) => Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY);
  const mid = (t) => ({ x: (t[0].clientX + t[1].clientX) / 2, y: (t[0].clientY + t[1].clientY) / 2 });
  const step = (dir) => {
    const now = Date.now();
    if (now - lastStep < COOLDOWN_MS) return;
    lastStep = now;
    dir > 0 ? onZoomIn() : onZoomOut();
  };
  const finish = () => {
    if (!pinching) return;
    pinching = false;
    clickGuardUntil = Date.now() + CLICK_GUARD_MS; // pas de « clic fantôme » sur une case en relâchant
    if (scale >= IN_THRESHOLD) step(1);
    else if (scale <= OUT_THRESHOLD) step(-1);
    scale = 1;
    onRelease();
  };

  /* --- Tactile : sur tout le document --- */
  document.addEventListener(
    "touchstart",
    (e) => {
      if (e.touches.length === 2 && enabled()) {
        pinching = true;
        startDist = dist(e.touches) || 1;
        center = mid(e.touches);
        scale = 1;
      } else if (e.touches.length > 2 && pinching) {
        // un troisième doigt : on abandonne le geste
        scale = 1;
        finish();
      }
    },
    { passive: true }
  );
  document.addEventListener(
    "touchmove",
    (e) => {
      if (e.touches.length >= 2) e.preventDefault(); // jamais de zoom de la page entière
      if (!pinching || e.touches.length !== 2) return;
      scale = dist(e.touches) / startDist;
      onPreview(clampPreview(scale), center.x, center.y);
    },
    { passive: false }
  );
  document.addEventListener("touchend", (e) => e.touches.length < 2 && finish());
  document.addEventListener("touchcancel", finish);

  // Un doigt qui se relève juste après un pincement ne doit pas ouvrir une case
  document.addEventListener(
    "click",
    (e) => {
      if (Date.now() < clickGuardUntil) {
        e.preventDefault();
        e.stopPropagation();
      }
    },
    true
  );

  /* --- Pavé tactile (ctrl + molette), partout dans la fenêtre --- */
  let acc = 0;
  let accTimer;
  window.addEventListener(
    "wheel",
    (e) => {
      if (!e.ctrlKey) return;
      e.preventDefault();
      if (!enabled()) return;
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
  let gestureOn = false;
  document.addEventListener("gesturestart", (e) => {
    e.preventDefault();
    gestureOn = !isTouch && enabled();
  });
  document.addEventListener("gesturechange", (e) => {
    e.preventDefault();
    if (gestureOn) onPreview(clampPreview(e.scale), e.clientX ?? innerWidth / 2, e.clientY ?? innerHeight / 2);
  });
  document.addEventListener("gestureend", (e) => {
    e.preventDefault();
    if (!gestureOn) return;
    gestureOn = false;
    if (e.scale >= IN_THRESHOLD) step(1);
    else if (e.scale <= OUT_THRESHOLD) step(-1);
    onRelease();
  });

  /* --- Clavier --- */
  document.addEventListener("keydown", (e) => {
    if (e.target.closest?.("input, textarea, select") || !enabled()) return;
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key === "+" || e.key === "=") { e.preventDefault(); onZoomIn(); }
    else if (e.key === "-" || e.key === "_") { e.preventDefault(); onZoomOut(); }
  });
}
