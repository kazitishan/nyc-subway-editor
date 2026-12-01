// Saving and loading map documents: the browser's localStorage (autosave),
// .json files (open / download), and checking that a file is a usable map.
//
// There are two maps:
//   the default map – src/data/map.json, bundled with the app, never changed
//   My map          – the user's edited copy, saved here in localStorage
//
// My map also has a *revision*: a token that changes whenever My map is
// replaced from outside the editor (reset, blank, upload, "edit a copy").
// Next.js keeps pages alive in the background (React <Activity>) instead of
// unmounting them, so an editor left open would otherwise come back with the
// old map still in memory and save it again. The editor is keyed by the
// revision and refuses to save over a newer one.

const PROJECT_KEY = "nyc-subway-editor/project";
const REVISION_KEY = "nyc-subway-editor/revision";
const WELCOME_KEY = "nyc-subway-editor/welcomed";

export function loadProject() {
  try {
    const text = localStorage.getItem(PROJECT_KEY);
    return text ? normalizeDocument(JSON.parse(text)) : null;
  } catch {
    return null;
  }
}

export function getRevision() {
  try {
    return localStorage.getItem(REVISION_KEY) ?? "0";
  } catch {
    return "0";
  }
}

// Autosave from the editor that loaded `revision`. If My map was replaced
// since (another tab, or a reset while this editor sat in the background),
// nothing is written. Returns false only when the browser refused to save.
export function saveProject(doc, revision) {
  try {
    if (revision != null && getRevision() !== revision) return true;
    localStorage.setItem(PROJECT_KEY, JSON.stringify(doc));
    return true;
  } catch {
    return false;
  }
}

// Replaces My map with `doc`, or with the default map when `doc` is null.
// Open editors of My map reload. Returns false when the browser refused.
export function replaceProject(doc) {
  try {
    if (doc) localStorage.setItem(PROJECT_KEY, JSON.stringify(doc));
    else localStorage.removeItem(PROJECT_KEY);
    localStorage.setItem(REVISION_KEY, `${Date.now()}`);
    notify();
    return true;
  } catch {
    return false;
  }
}

// For useSyncExternalStore: My map's revision, and its name (or null).
const listeners = new Set();
function notify() {
  for (const fn of listeners) fn();
}
export function subscribeProject(fn) {
  listeners.add(fn);
  window.addEventListener("storage", fn);
  return () => {
    listeners.delete(fn);
    window.removeEventListener("storage", fn);
  };
}
export function savedProjectName() {
  try {
    const text = localStorage.getItem(PROJECT_KEY);
    if (!text) return null;
    return JSON.parse(text)?.name || "Untitled map";
  } catch {
    return null;
  }
}

export function hasSeenWelcome() {
  try {
    return localStorage.getItem(WELCOME_KEY) === "1";
  } catch {
    return true;
  }
}
export function markWelcomeSeen() {
  try {
    localStorage.setItem(WELCOME_KEY, "1");
  } catch {
    // Not remembered; the welcome shows again next time.
  }
}

export async function readMapFile(file) {
  let raw;
  try {
    raw = JSON.parse(await file.text());
  } catch {
    throw new Error(`“${file.name}” isn't a valid JSON file.`);
  }
  return normalizeDocument(raw);
}

export function downloadMap(doc) {
  const blob = new Blob([JSON.stringify(doc, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `${slugify(doc.name || "subway-map")}.json`;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

const slugify = (s) =>
  s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "subway-map";

// Checks a parsed file and repairs what it safely can, so the rest of the app
// can trust the shape: ids are strings, references point at things that
// exist, and every stop is in exactly one station. Throws a readable Error
// when the file isn't a map at all.
export function normalizeDocument(raw) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    throw new Error("This file isn't a subway map (expected a JSON object).");
  }
  if (!Array.isArray(raw.stops) || !Array.isArray(raw.routes)) {
    throw new Error("This file isn't a subway map: it needs “stops” and “routes” lists.");
  }

  const colors = (Array.isArray(raw.colors) ? raw.colors : [])
    .filter((c) => c && c.id != null && /^#[0-9a-f]{3,8}$/i.test(c.hex))
    .map((c) => ({ id: String(c.id), hex: c.hex }));
  const colorIds = new Set(colors.map((c) => c.id));

  const stops = [];
  const stopIds = new Set();
  for (const s of raw.stops) {
    const lat = Number(s?.lat);
    const lng = Number(s?.lng);
    if (!s || s.id == null || !Number.isFinite(lat) || !Number.isFinite(lng)) continue;
    const id = String(s.id);
    if (stopIds.has(id)) continue;
    stopIds.add(id);
    const stop = {
      id,
      name: String(s.name ?? "Unnamed station"),
      borough: String(s.borough ?? ""),
      lat,
      lng,
      routes: Array.isArray(s.routes) ? s.routes.map(String) : [],
      accessibility: ["full", "partial", "none"].includes(s.accessibility) ? s.accessibility : "none",
    };
    if (stop.accessibility === "partial" && s.accessibilityNote) {
      stop.accessibilityNote = String(s.accessibilityNote);
    }
    stops.push(stop);
  }

  const routes = [];
  const routeIds = new Set();
  for (const r of raw.routes) {
    if (!r || r.id == null || routeIds.has(String(r.id))) continue;
    const id = String(r.id);
    routeIds.add(id);
    let color = String(r.color ?? "");
    if (!colorIds.has(color)) {
      // Accept a hex in place of a color id.
      const hex = /^#[0-9a-f]{3,8}$/i.test(color) ? color : "#808183";
      const existing = colors.find((c) => c.hex.toLowerCase() === hex.toLowerCase());
      if (existing) color = existing.id;
      else {
        color = `c${hex.slice(1).toLowerCase()}`;
        colors.push({ id: color, hex });
        colorIds.add(color);
      }
    }
    const route = {
      id,
      bullet: String(r.bullet ?? id),
      color,
      paths: (Array.isArray(r.paths) ? r.paths : [])
        .filter(Array.isArray)
        .map((p) => p.map(String).filter((x) => stopIds.has(x)))
        .filter((p) => p.length),
    };
    if (r.name) route.name = String(r.name);
    routes.push(route);
  }
  for (const s of stops) s.routes = s.routes.filter((r) => routeIds.has(r));

  const stations = [];
  const placed = new Set();
  for (const st of Array.isArray(raw.stations) ? raw.stations : []) {
    if (!st || !Array.isArray(st.stops)) continue;
    const members = st.stops.map(String).filter((id) => stopIds.has(id) && !placed.has(id));
    if (!members.length) continue;
    members.forEach((id) => placed.add(id));
    stations.push({ id: String(st.id ?? `s${stations.length}`), name: String(st.name ?? ""), stops: members });
  }
  const stationIds = new Set(stations.map((s) => s.id));
  for (const s of stops) {
    if (placed.has(s.id)) continue;
    let id = s.id;
    while (stationIds.has(id)) id = `${id}_`;
    stationIds.add(id);
    stations.push({ id, name: s.name, stops: [s.id] });
  }

  const doc = {
    name: String(raw.name ?? "Untitled map"),
    description: String(raw.description ?? ""),
    colors,
    routes,
    stations,
    stops,
  };
  if (Array.isArray(raw.appliedProposals)) doc.appliedProposals = raw.appliedProposals.map(String);
  return doc;
}
