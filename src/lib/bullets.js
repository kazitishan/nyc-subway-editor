// Route bullets. A bullet is { label, hex }: the text on it and its line color.
//
// The official MTA bullets are PNGs in /public (a.png, s.png, sir.png…). They
// are used only while a line keeps its official color; a recolored or new line
// gets a drawn circle in its own color instead.

const OFFICIAL = {
  1: "#EE352E", 2: "#EE352E", 3: "#EE352E",
  4: "#00933C", 5: "#00933C", 6: "#00933C",
  7: "#B933AD",
  A: "#0039A6", C: "#0039A6", E: "#0039A6",
  B: "#FF6319", D: "#FF6319", F: "#FF6319", M: "#FF6319",
  G: "#6CBE45",
  J: "#996633", Z: "#996633",
  L: "#A7A9AC",
  N: "#FCCC0A", Q: "#FCCC0A", R: "#FCCC0A", W: "#FCCC0A",
  S: "#808183",
  SIR: "#1D59B3",
  T: "#00ADD0",
  IBX: "#FE26B5",
};

// The PNG for a bullet, or null when it should be drawn.
export function bulletImage({ label, hex }) {
  const official = OFFICIAL[String(label).toUpperCase()];
  return official && hex && official.toLowerCase() === hex.toLowerCase()
    ? `/${String(label).toLowerCase()}.png`
    : null;
}

// Dark text on light line colors (like the yellow N/Q/R/W), white otherwise.
export function bulletTextColor(hex) {
  const n = parseInt(String(hex).replace("#", "").padEnd(6, "0").slice(0, 6), 16);
  const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  return 0.299 * r + 0.587 * g + 0.114 * b > 170 ? "#111111" : "#ffffff";
}

// Font size relative to the bullet's diameter, so 2–3 letter labels fit.
export const bulletFontScale = (label) =>
  String(label).length >= 3 ? 0.36 : String(label).length === 2 ? 0.46 : 0.62;

export const escapeHtml = (value) =>
  String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");

// HTML versions for Leaflet tooltips, which take strings.
export function bulletHtml(bullet) {
  const label = escapeHtml(bullet.label);
  const src = bulletImage(bullet);
  if (src) return `<img class="route-bullet" src="${src}" alt="${label}" width="20" height="20" />`;
  return `<span class="route-bullet route-bullet-drawn" style="background:${escapeHtml(
    bullet.hex
  )};color:${bulletTextColor(bullet.hex)};font-size:${20 * bulletFontScale(bullet.label)}px">${label}</span>`;
}

export const bulletsHtml = (bullets) =>
  `<div class="station-tip-routes">${bullets.map(bulletHtml).join("")}</div>`;
