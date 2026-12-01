// Pure editing operations on a map document (the map.json shape, see
// network.js). Every function takes a document and returns a NEW document;
// nothing is mutated, so the editor can keep old documents for undo.
//
// Two lists describe a line and must be kept in step (ARCHITECTURE.md, gotcha 1):
//   route.paths  – the track the line runs on (drawn as colored lines)
//   stop.routes  – the lines that STOP at a station (shown as bullets)
// A line can run through a station without stopping (express), so a stop can be
// on a route's path without having the route in its `routes`.

import { distanceMeters } from "@/lib/geo";
import { applyProposals } from "@/lib/proposals";

export const BLANK_MAP = {
  name: "Untitled map",
  description: "",
  colors: [],
  routes: [],
  stations: [],
  stops: [],
};

// Colors offered for new lines: the MTA trunk colors, then a few extras.
export const LINE_PALETTE = [
  "#EE352E", "#00933C", "#B933AD", "#0039A6", "#FF6319", "#6CBE45",
  "#996633", "#A7A9AC", "#FCCC0A", "#00ADD0", "#FE26B5", "#808183",
  "#1D59B3", "#7C3AED", "#0F766E", "#B45309",
];

const round6 = (n) => Math.round(n * 1e6) / 1e6;

function newId(prefix, taken) {
  let id;
  do id = prefix + Math.random().toString(36).slice(2, 7);
  while (taken.has(id));
  return id;
}

// ---------------------------------------------------------------------------
// Queries

export const stopOnRoute = (route, stopId) => route.paths.some((p) => p.includes(stopId));

// Ids of the routes whose track runs through a stop, or that stop there.
export function linesAtStop(doc, stop) {
  return doc.routes
    .filter((r) => stop.routes.includes(r.id) || stopOnRoute(r, stop.id))
    .map((r) => r.id);
}

// The ends of every path of a route: where the line can be extended from.
export function routeEnds(route) {
  return [...new Set(route.paths.flatMap((p) => (p.length ? [p[0], p[p.length - 1]] : [])))];
}

export const stationOfStop = (doc, stopId) => doc.stations.find((s) => s.stops.includes(stopId));

// Summary for the lines list and line panel: stations it stops at, terminals
// of its longest path, number of branches, and track length.
export function describeRoute(route, stopById) {
  const served = new Set();
  const seen = new Set();
  let meters = 0;
  for (const path of route.paths) {
    path.forEach((id, i) => {
      if (stopById.get(id)?.routes.includes(route.id)) served.add(id);
      const prev = stopById.get(path[i - 1]);
      const here = stopById.get(id);
      if (!prev || !here) return;
      const key = prev.id < id ? `${prev.id}|${id}` : `${id}|${prev.id}`;
      if (seen.has(key)) return;
      seen.add(key);
      meters += distanceMeters(prev, here);
    });
  }
  const main = route.paths.reduce((a, p) => (p.length > (a?.length ?? 0) ? p : a), null);
  const ends = main && main.length > 1 ? [stopById.get(main[0])?.name, stopById.get(main.at(-1))?.name] : [];
  return { stations: served.size, meters, ends, branches: route.paths.length };
}

export function colorHex(doc, colorId) {
  return doc.colors.find((c) => c.id === colorId)?.hex ?? "#808183";
}

// A bullet label nobody uses yet, for the "new line" form.
export function suggestBullet(doc) {
  const used = new Set(doc.routes.map((r) => r.bullet?.toUpperCase()));
  for (const b of "KVPUXYHOIT89ABCDEFGJLMNQRSWZ1234567") if (!used.has(b)) return b;
  return "X";
}

export function suggestColor(doc) {
  const used = new Set(
    doc.routes.map((r) => colorHex(doc, r.color).toUpperCase())
  );
  return LINE_PALETTE.find((hex) => !used.has(hex.toUpperCase())) ?? LINE_PALETTE[9];
}

// ---------------------------------------------------------------------------
// Stops

// Adds a stop in a station of its own. Returns { doc, id }.
export function addStop(doc, { lat, lng, name = "New station", borough = "" }) {
  const id = newId("n", new Set(doc.stops.map((s) => s.id)));
  const stationId = newId("s", new Set(doc.stations.map((s) => s.id)));
  const stop = {
    id,
    name,
    borough,
    lat: round6(lat),
    lng: round6(lng),
    routes: [],
    accessibility: "none",
  };
  return {
    id,
    doc: {
      ...doc,
      stops: [...doc.stops, stop],
      stations: [...doc.stations, { id: stationId, name, stops: [id] }],
    },
  };
}

// patch: any of name, borough, lat, lng, accessibility, accessibilityNote.
export function updateStop(doc, id, patch) {
  const fixed = { ...patch };
  if ("lat" in fixed) fixed.lat = round6(fixed.lat);
  if ("lng" in fixed) fixed.lng = round6(fixed.lng);
  if (fixed.accessibility && fixed.accessibility !== "partial") fixed.accessibilityNote = undefined;
  const stops = doc.stops.map((s) => {
    if (s.id !== id) return s;
    const next = { ...s, ...fixed };
    if (next.accessibilityNote === undefined) delete next.accessibilityNote;
    return next;
  });
  // A one-platform station is named after its stop, so keep the two in step.
  const stations =
    "name" in patch
      ? doc.stations.map((st) =>
          st.stops.length === 1 && st.stops[0] === id ? { ...st, name: patch.name } : st
        )
      : doc.stations;
  return { ...doc, stops, stations };
}

// Removes a stop everywhere. Where it sat in the middle of a line, its two
// neighbours are joined directly.
export function deleteStop(doc, id) {
  return {
    ...doc,
    routes: doc.routes.map((r) =>
      stopOnRoute(r, id) ? { ...r, paths: cleanPaths(r.paths.map((p) => p.filter((x) => x !== id))) } : r
    ),
    stations: doc.stations
      .map((st) => (st.stops.includes(id) ? { ...st, stops: st.stops.filter((x) => x !== id) } : st))
      .filter((st) => st.stops.length),
    stops: doc.stops.filter((s) => s.id !== id),
  };
}

// Tidies paths after stops were taken out: no empty paths, no repeated
// neighbours, and no one-stop leftovers of a branch that are already on
// another path of the same line.
function cleanPaths(paths) {
  const deduped = paths
    .map((p) => p.filter((id, i) => id !== p[i - 1]))
    .filter((p) => p.length);
  return deduped.filter(
    (p) => p.length > 1 || !deduped.some((q) => q !== p && q.includes(p[0]))
  );
}

// ---------------------------------------------------------------------------
// Service: which lines stop where

function withService(doc, stopId, routeId, on) {
  const rank = new Map(doc.routes.map((r, i) => [r.id, i]));
  return {
    ...doc,
    stops: doc.stops.map((s) => {
      if (s.id !== stopId) return s;
      const has = s.routes.includes(routeId);
      if (on === has) return s;
      const routes = on
        ? [...s.routes, routeId].sort((a, b) => (rank.get(a) ?? 1e9) - (rank.get(b) ?? 1e9))
        : s.routes.filter((r) => r !== routeId);
      return { ...s, routes };
    }),
  };
}

// Whether a line stops at a station it runs through (false = runs express).
export const setStopService = (doc, stopId, routeId, stops) =>
  withService(doc, stopId, routeId, stops);

// Takes a station off a line: out of its track and its bullets.
export function removeStopFromRoute(doc, stopId, routeId) {
  const next = {
    ...doc,
    routes: doc.routes.map((r) =>
      r.id === routeId
        ? { ...r, paths: cleanPaths(r.paths.map((p) => p.filter((x) => x !== stopId))) }
        : r
    ),
  };
  return withService(next, stopId, routeId, false);
}

// Grows a line from `fromId` to `toId` and makes it stop at `toId`.
// - fromId at either end of a path → that path is extended.
// - fromId in the middle of a path → a new branch starts there.
// - the line has no stops yet → toId becomes its first stop.
export function extendRoute(doc, routeId, fromId, toId) {
  const routes = doc.routes.map((r) => {
    if (r.id !== routeId) return r;
    const paths = r.paths.map((p) => [...p]);
    if (!fromId || !stopOnRoute(r, fromId)) {
      if (!stopOnRoute(r, toId)) paths.push([toId]);
      return { ...r, paths: cleanPaths(paths) };
    }
    const adjacent = paths.some((p) =>
      p.some((id, i) => (id === fromId && (p[i + 1] === toId || p[i - 1] === toId)))
    );
    if (adjacent || fromId === toId) return r;
    const atEnd = paths.find((p) => p[p.length - 1] === fromId);
    const atStart = paths.find((p) => p[0] === fromId);
    if (atEnd) atEnd.push(toId);
    else if (atStart) atStart.unshift(toId);
    else paths.push([fromId, toId]);
    return { ...r, paths: cleanPaths(paths) };
  });
  return withService({ ...doc, routes }, toId, routeId, true);
}

// Puts `stopId` on the track between two adjacent stations, for every line
// that runs there. Lines that stop at both neighbours stop at the new station
// too; the rest run through it (express). If none stop at both, all stop.
export function insertOnSegment(doc, a, b, stopId) {
  const inserted = [];
  const routes = doc.routes.map((r) => {
    let changed = false;
    const paths = r.paths.map((p) => {
      const out = [];
      p.forEach((id, i) => {
        out.push(id);
        if ((id === a && p[i + 1] === b) || (id === b && p[i + 1] === a)) {
          out.push(stopId);
          changed = true;
        }
      });
      return out;
    });
    if (!changed) return r;
    inserted.push(r.id);
    return { ...r, paths };
  });
  let next = { ...doc, routes };
  const stopA = doc.stops.find((s) => s.id === a);
  const stopB = doc.stops.find((s) => s.id === b);
  const local = inserted.filter((r) => stopA?.routes.includes(r) && stopB?.routes.includes(r));
  for (const r of local.length ? local : inserted) next = withService(next, stopId, r, true);
  return next;
}

// ---------------------------------------------------------------------------
// Transfers (stations = groups of stops connected in-system)

export function connectTransfer(doc, aId, bId) {
  const a = stationOfStop(doc, aId);
  const b = stationOfStop(doc, bId);
  if (!a || !b || a === b) return doc;
  return {
    ...doc,
    stations: doc.stations
      .filter((st) => st !== b)
      .map((st) => (st === a ? { ...a, stops: [...a.stops, ...b.stops] } : st)),
  };
}

export function disconnectTransfer(doc, stopId) {
  const st = stationOfStop(doc, stopId);
  if (!st || st.stops.length < 2) return doc;
  const stop = doc.stops.find((s) => s.id === stopId);
  const id = newId("s", new Set(doc.stations.map((s) => s.id)));
  return {
    ...doc,
    stations: [
      ...doc.stations.map((s) =>
        s === st ? { ...s, stops: s.stops.filter((x) => x !== stopId) } : s
      ),
      { id, name: stop?.name ?? "", stops: [stopId] },
    ],
  };
}

// ---------------------------------------------------------------------------
// Lines

// The color id for a hex, adding a color if no line uses that hex yet. Lines
// with the same color share one lane on common track (like the A/C/E).
function ensureColor(doc, hex) {
  const found = doc.colors.find((c) => c.hex.toLowerCase() === hex.toLowerCase());
  if (found) return { doc, colorId: found.id };
  const ids = new Set(doc.colors.map((c) => c.id));
  let colorId = `c${hex.slice(1).toLowerCase()}`;
  if (ids.has(colorId)) colorId = newId("c", ids);
  return { doc: { ...doc, colors: [...doc.colors, { id: colorId, hex: hex.toUpperCase() }] }, colorId };
}

// Returns { doc, id }.
export function addRoute(doc, { bullet, name, hex }) {
  const { doc: d, colorId } = ensureColor(doc, hex);
  const id = newId("r", new Set(doc.routes.map((r) => r.id)));
  const route = { id, bullet: bullet.trim() || "?", color: colorId, paths: [] };
  if (name?.trim()) route.name = name.trim();
  return { id, doc: { ...d, routes: [...d.routes, route] } };
}

// patch: any of bullet, name, hex.
export function updateRoute(doc, id, { hex, ...patch }) {
  let d = doc;
  let colorId;
  if (hex) ({ doc: d, colorId } = ensureColor(doc, hex));
  return {
    ...d,
    routes: d.routes.map((r) => {
      if (r.id !== id) return r;
      const next = { ...r, ...patch };
      if (colorId) next.color = colorId;
      if ("name" in patch && !patch.name) delete next.name;
      return next;
    }),
  };
}

// Stations that only this line uses, which deleteRoute would also remove.
export function stopsOnlyOn(doc, routeId) {
  const route = doc.routes.find((r) => r.id === routeId);
  if (!route) return [];
  const others = doc.routes.filter((r) => r.id !== routeId);
  return doc.stops.filter(
    (s) =>
      (stopOnRoute(route, s.id) || s.routes.includes(routeId)) &&
      !s.routes.some((r) => r !== routeId) &&
      !others.some((r) => stopOnRoute(r, s.id))
  );
}

// Deletes a line, and the stations nothing else uses any more.
export function deleteRoute(doc, routeId) {
  const orphans = stopsOnlyOn(doc, routeId).map((s) => s.id);
  let next = {
    ...doc,
    routes: doc.routes.filter((r) => r.id !== routeId),
    stops: doc.stops.map((s) =>
      s.routes.includes(routeId) ? { ...s, routes: s.routes.filter((r) => r !== routeId) } : s
    ),
  };
  for (const id of orphans) next = deleteStop(next, id);
  return next;
}

// ---------------------------------------------------------------------------
// Proposed lines (src/data/proposed.json). Adding one merges it into the
// document; the names of added proposals are kept in `appliedProposals`.

export function addProposal(doc, name, proposals) {
  const p = proposals[name];
  const applied = doc.appliedProposals ?? [];
  if (!p || applied.includes(name)) return doc;
  // Transfers an earlier proposal declared to this one's stops were dropped
  // when it was added (the stops didn't exist yet), so send them again.
  const newIds = new Set((p.stops ?? []).map((s) => s.id));
  const cross = applied.flatMap((n) =>
    (proposals[n]?.stations ?? []).filter((st) => st.stops.some((id) => newIds.has(id)))
  );
  const merged = applyProposals(doc, [p, { stations: cross }]);
  return { ...merged, appliedProposals: [...applied, name] };
}

// Takes a proposal back out: its new stations, its new lines, the track it
// added, and its lines' bullets at existing stations. Edits made since are
// kept where possible.
export function removeProposal(doc, name, proposals) {
  const p = proposals[name];
  const applied = doc.appliedProposals ?? [];
  if (!p || !applied.includes(name)) return doc;
  let next = { ...doc, appliedProposals: applied.filter((n) => n !== name) };

  const exists = (id) => next.stops.some((s) => s.id === id);
  // A proposal stop with `sameAs` may have been merged into another stop.
  const alias = (id) => {
    if (exists(id)) return id;
    const s = p.stops?.find((x) => x.id === id);
    return s?.sameAs && exists(s.sameAs) ? s.sameAs : id;
  };

  // A stop of this proposal that another added proposal's stop was merged
  // into (sameAs) stays, and becomes that other stop again.
  const doomed = new Set((p.stops ?? []).map((s) => s.id).filter(exists));
  const renamed = new Map();
  for (const other of next.appliedProposals) {
    for (const s of proposals[other]?.stops ?? []) {
      if (s.sameAs && doomed.has(s.sameAs) && !exists(s.id)) {
        doomed.delete(s.sameAs);
        renamed.set(s.sameAs, s.id);
        next = renameStop(next, s.sameAs, s);
      }
    }
  }

  const newRoutes = new Set((p.routes ?? []).filter((r) => r.bullet).map((r) => r.id));
  const infills = (p.routes ?? []).flatMap((r) => (r.infill ?? []).map((s) => s.map(alias)));
  const touched = new Set(
    (p.routes ?? [])
      .flatMap((r) => [...(r.paths ?? []).flat(), ...(r.infill ?? []).flat()])
      .map((id) => renamed.get(alias(id)) ?? alias(id))
  );

  next = {
    ...next,
    routes: next.routes
      .filter((r) => !newRoutes.has(r.id))
      .map((r) => {
        if (!p.routes?.some((pr) => pr.id === r.id)) return r;
        return { ...r, paths: splitPaths(r.paths, doomed, infills) };
      }),
  };
  // Existing stations lose the bullets of this proposal's lines, unless the
  // line still runs through them (e.g. 72 St keeps the 1/2/3, drops the L).
  next = {
    ...next,
    stops: next.stops.map((s) => {
      if (s.routes.some((r) => newRoutes.has(r))) {
        s = { ...s, routes: s.routes.filter((r) => !newRoutes.has(r)) };
      }
      if (!touched.has(s.id) || doomed.has(s.id)) return s;
      const keep = s.routes.filter((rid) => {
        if (!p.routes?.some((pr) => pr.id === rid)) return true;
        const route = next.routes.find((r) => r.id === rid);
        return route && stopOnRoute(route, s.id);
      });
      return keep.length === s.routes.length ? s : { ...s, routes: keep };
    }),
  };

  for (const id of doomed) next = deleteStop(next, id);

  // A station entry that lists an existing stop joined that stop's station in
  // (e.g. the IBX joins Junius St to Livonia Av). Split it back out.
  const ownStops = new Set((p.stops ?? []).map((s) => s.id));
  for (const st of p.stations ?? []) {
    for (const id of st.stops) {
      if (!ownStops.has(id) && exists(id)) next = disconnectTransfer(next, id);
    }
  }

  const usedColors = new Set(next.routes.map((r) => r.color));
  const proposalColors = new Set((p.colors ?? []).map((c) => c.id));
  next = { ...next, colors: next.colors.filter((c) => !proposalColors.has(c.id) || usedColors.has(c.id)) };
  return next;
}

// Takes `doomed` stops out of paths. Where a run of them sat between two
// stations that a proposal infill joined, the two are joined again;
// elsewhere the path is cut there, and one-stop leftovers are dropped.
function splitPaths(paths, doomed, infills) {
  const out = [];
  for (const path of paths) {
    let piece = [];
    let i = 0;
    while (i < path.length) {
      if (!doomed.has(path[i])) {
        piece.push(path[i]);
        i++;
        continue;
      }
      let j = i;
      while (j < path.length && doomed.has(path[j])) j++;
      const before = path[i - 1];
      const after = path[j];
      const run = path.slice(i, j);
      const isInfill = infills.some((s) => {
        const fwd = [before, ...run, after].join("|");
        return s.join("|") === fwd || [...s].reverse().join("|") === fwd;
      });
      if (!isInfill) {
        out.push(piece);
        piece = [];
      }
      i = j;
    }
    out.push(piece);
  }
  return out.filter((p) => p.length > 1 || (p.length === 1 && paths.length === 1));
}

// Gives stop `fromId` a new id and the fields of `as` (name, position…),
// keeping its place on every line and in its station.
function renameStop(doc, fromId, as) {
  const swap = (id) => (id === fromId ? as.id : id);
  return {
    ...doc,
    routes: doc.routes.map((r) => ({ ...r, paths: r.paths.map((p) => p.map(swap)) })),
    stations: doc.stations.map((st) => ({ ...st, stops: st.stops.map(swap) })),
    stops: doc.stops.map((s) =>
      s.id === fromId ? { accessibility: "none", ...as, routes: s.routes } : s
    ),
  };
}
