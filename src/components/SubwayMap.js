"use client";

import { useEffect, useImperativeHandle, useLayoutEffect, useRef, useState } from "react";
import "leaflet/dist/leaflet.css";
import { bulletsHtml, escapeHtml } from "@/lib/bullets";
import { nearestId } from "@/lib/geo";

// Track width in pixels for a zoom level; lanes sit side by side at this spacing.
const lineWeight = (zoom) => Math.min(7, Math.max(2, (zoom - 9) * 1.25));
// Opacity of lines and stations that aren't part of the focused line.
const DIM = 0.15;
const ACCENT = "#2563eb";

const accessibilityLabel = (s) =>
  s.accessibility === "full"
    ? "Accessible"
    : s.accessibility === "partial"
      ? `Accessible: ${s.accessibilityNote ?? "partial"}`
      : null;

// Hover tooltip: name (+ ADA icon), then the bullets of the lines stopping here.
// Everything from the document is escaped: uploaded files can contain anything.
function tooltipHtml(s) {
  const label = accessibilityLabel(s);
  const icon = label
    ? `<img class="ada-icon" src="/ada.svg" alt="${escapeHtml(label)}" title="${escapeHtml(label)}" width="16" height="16" />`
    : "";
  const body = s.bullets.length
    ? bulletsHtml(s.bullets)
    : `<div class="station-tip-empty">${s.lines.length ? "No trains stop here" : "Not on any line"}</div>`;
  return `<div class="station-tip-name">${escapeHtml(s.name)}${icon}</div>${body}`;
}

// The interactive map. Draws the network with Leaflet on a canvas, and turns
// mouse input into editor events:
//   onMapClick({ hit, latlng })  hit = { type: "stop", id }
//                                    | { type: "segment", from, to, routes, latlng }
//                                    | null (empty map)
//   onStopMove(id, lat, lng)     after a station was dragged (select mode)
// Which hits count depends on `mode`: select → stations and all track;
// build → stations and the focused line's track; transfer → stations only.
// `ref` exposes flyTo(lat, lng) and fitPoints([[lat, lng], …]).
export default function SubwayMap({
  ref,
  network,
  boroughs,
  mode = "select",
  editable = true,
  focusRouteId = null,
  selectedStopId = null,
  anchorIds = [],
  previewColor = "#1a1a1a",
  onMapClick,
  onStopMove,
}) {
  const containerRef = useRef(null);
  // The drawing engine: Leaflet plus mutable drawing state. It lives in a ref
  // because event handlers mutate it; `ready` re-runs the effects once it exists.
  const engineRef = useRef(null);
  const [ready, setReady] = useState(false);
  // The first network sets the initial view; later edits never re-fit it.
  const [initialStops] = useState(network.stops);
  // Latest props, for Leaflet event handlers registered once.
  const live = useRef(null);
  useLayoutEffect(() => {
    live.current = {
      network, mode, editable, focusRouteId, selectedStopId, anchorIds, previewColor, onMapClick, onStopMove,
    };
  });

  // Create the map once: view limits, basemap tiles, borough outlines, events.
  useEffect(() => {
    let map;
    let cancelled = false;
    let removeWindowListeners = () => {};

    // Leaflet touches `window` on import, so load it only in the browser.
    import("leaflet").then(({ default: L }) => {
      if (cancelled || !containerRef.current) return;

      // Keep the view around NYC: the five boroughs plus a margin of 15% on each side.
      const panBounds = L.geoJSON(boroughs).getBounds().pad(0.15);

      map = L.map(containerRef.current, {
        zoomControl: false,
        preferCanvas: true,
        maxZoom: 18,
        maxBounds: panBounds,
        maxBoundsViscosity: 1,
        zoomSnap: 0.25,
      });
      L.control.zoom({ position: "bottomright" }).addTo(map);
      map.fitBounds(
        initialStops.length
          ? L.latLngBounds(initialStops.map((s) => [s.lat, s.lng]))
          : panBounds.pad(-0.13),
        { padding: [24, 24] }
      );

      const limitZoomOut = () => map.setMinZoom(map.getBoundsZoom(panBounds));
      limitZoomOut();
      map.on("resize", limitZoomOut);

      const esri = "https://server.arcgisonline.com/ArcGIS/rest/services/Canvas";
      L.tileLayer(`${esri}/World_Light_Gray_Base/MapServer/tile/{z}/{y}/{x}`, {
        attribution: "Tiles &copy; Esri &mdash; Esri, DeLorme, NAVTEQ",
        maxNativeZoom: 16,
      }).addTo(map);
      L.tileLayer(`${esri}/World_Light_Gray_Reference/MapServer/tile/{z}/{y}/{x}`, {
        maxNativeZoom: 16,
      }).addTo(map);

      const renderer = L.canvas({ padding: 0.5 });
      L.geoJSON(boroughs, {
        renderer,
        interactive: false,
        style: { color: "#525252", weight: 1.5, opacity: 0.7, fill: false },
      }).addTo(map);

      // Editor feedback (selection rings, drawing preview) sits on its own
      // canvas above the network, so redrawing the network never covers it.
      map.createPane("editorUi").style.zIndex = 450;
      const uiRenderer = L.canvas({ pane: "editorUi", padding: 0.5 });
      const ring = (opts) =>
        L.circleMarker([0, 0], { renderer: uiRenderer, interactive: false, fill: false, ...opts });

      const E = {
        L,
        map,
        renderer,
        live,
        net: null,
        w: lineWeight(map.getZoom()),
        drag: null,
        hoverId: null,
        suppressClick: false,
        ui: {
          selRing: ring({ color: ACCENT, weight: 3 }),
          hoverRing: ring({ color: ACCENT, weight: 2, opacity: 0.45 }),
          anchorRing: ring({ weight: 2.5, dashArray: "4 4" }),
          preview: L.polyline([], {
            renderer: uiRenderer,
            interactive: false,
            dashArray: "8 10",
            lineCap: "round",
            opacity: 0.9,
          }),
          ghost: L.circleMarker([0, 0], {
            renderer: uiRenderer,
            interactive: false,
            fillColor: "#ffffff",
            fillOpacity: 1,
            weight: 2,
          }),
          tip: null,
        },
      };

      map.on("zoomend", () => redraw(E));
      map.on("moveend viewreset", () => E.net?.pts.clear());
      map.on("mousemove", (e) => onPointerMove(E, e));
      map.on("mousedown", (e) => onPointerDown(E, e));
      map.on("click", (e) => onClick(E, e));
      map.on("mouseout", () => {
        if (E.drag) return;
        setHover(E, null);
        hidePreview(E);
      });
      const up = () => onPointerUp(E);
      window.addEventListener("pointerup", up);
      window.addEventListener("mouseup", up);
      removeWindowListeners = () => {
        window.removeEventListener("pointerup", up);
        window.removeEventListener("mouseup", up);
      };

      engineRef.current = E;
      setReady(true);
    });

    return () => {
      cancelled = true;
      engineRef.current = null;
      removeWindowListeners();
      map?.remove();
    };
  }, [boroughs, initialStops]);

  // Draw the network (track, transfers, stations) into one layer group, and
  // replace the whole group when the network or the focused line changes.
  useEffect(() => {
    const E = engineRef.current;
    if (!ready || !E) return;
    const { L, map, renderer } = E;
    const layers = L.layerGroup().addTo(map);

    const pos = new Map(network.stops.map((s) => [s.id, L.latLng(s.lat, s.lng)]));
    const stopById = new Map(network.stops.map((s) => [s.id, s]));
    const focusHex = network.routes.find((r) => r.id === focusRouteId)?.hex;

    // Widest bundle of parallel lines touching each stop, used to size its dot.
    const lanesAt = new Map();
    for (const seg of network.segments) {
      for (const id of [seg.from, seg.to]) {
        lanesAt.set(id, Math.max(lanesAt.get(id) ?? 1, seg.colors.length));
      }
    }

    // Track: one polyline per color per segment, offset sideways so routes
    // sharing track run side by side. With a focused line, everything else is
    // faded and drawn first so the focused line stays on top.
    const lanes = [];
    const lanesByStop = new Map();
    const pending = [];
    for (const seg of network.segments) {
      seg.colors.forEach((color, i) => {
        const bright =
          !focusRouteId || (seg.routes.includes(focusRouteId) && color === focusHex);
        pending.push({ seg, color, slot: i - (seg.colors.length - 1) / 2, bright });
      });
    }
    pending.sort((a, b) => a.bright - b.bright);
    for (const { seg, color, slot, bright } of pending) {
      const line = L.polyline([pos.get(seg.from), pos.get(seg.to)], {
        renderer,
        color,
        opacity: bright ? 1 : DIM,
        lineCap: "round",
        lineJoin: "round",
        interactive: false,
      }).addTo(layers);
      const lane = { line, from: seg.from, to: seg.to, slot };
      lanes.push(lane);
      for (const id of [seg.from, seg.to]) {
        if (!lanesByStop.has(id)) lanesByStop.set(id, []);
        lanesByStop.get(id).push(lane);
      }
    }

    // Transfers between stops in the same station: dark outline, white core.
    const transferLines = [];
    const transfersByStop = new Map();
    for (const [from, to] of network.transfers) {
      const pts = [pos.get(from), pos.get(to)];
      const opacity = focusRouteId ? 0.35 : 1;
      const t = {
        from,
        to,
        outline: L.polyline(pts, { renderer, color: "#1a1a1a", opacity, interactive: false }).addTo(layers),
        core: L.polyline(pts, { renderer, color: "#ffffff", opacity, interactive: false }).addTo(layers),
      };
      transferLines.push(t);
      for (const id of [from, to]) {
        if (!transfersByStop.has(id)) transfersByStop.set(id, []);
        transfersByStop.get(id).push(t);
      }
    }

    // Stations: white dots. Stations on no line get a gray outline.
    const dots = new Map();
    for (const s of network.stops) {
      const on = !focusRouteId || s.lines.includes(focusRouteId);
      const orphan = !s.lines.length;
      dots.set(
        s.id,
        L.circleMarker(pos.get(s.id), {
          renderer,
          interactive: false,
          color: orphan ? "#737373" : "#1a1a1a",
          fillColor: "#ffffff",
          fillOpacity: on ? 1 : 0.5,
          opacity: on ? 1 : 0.3,
        }).addTo(layers)
      );
    }

    E.net = {
      pos,
      stopById,
      segments: network.segments,
      lanes,
      lanesByStop,
      transferLines,
      transfersByStop,
      dots,
      lanesAt,
      radius: new Map(),
      pts: new Map(),
    };
    // A station that was hovered may be gone or changed: rebuild the tooltip.
    E.hoverId = null;
    closeTip(E);
    show(E, E.ui.hoverRing, false);
    hidePreview(E);
    redraw(E);

    return () => {
      layers.remove();
    };
  }, [ready, network, focusRouteId]);

  // Switching tools clears the old tool's preview. Double-click zooms only
  // in select mode; while drawing it would place two stations.
  useEffect(() => {
    const E = engineRef.current;
    if (!ready || !E) return;
    if (mode === "select") E.map.doubleClickZoom.enable();
    else E.map.doubleClickZoom.disable();
    hidePreview(E);
    setHover(E, null);
  }, [ready, mode]);

  // Selection rings and cursor follow the editor's state.
  useEffect(() => {
    if (ready && engineRef.current) refreshUi(engineRef.current);
  }, [ready, network, mode, selectedStopId, anchorIds, previewColor, focusRouteId]);

  useImperativeHandle(
    ref,
    () => ({
      flyTo(lat, lng, minZoom = 14) {
        const map = engineRef.current?.map;
        if (!map) return;
        map.flyTo([lat, lng], Math.max(map.getZoom(), minZoom), { duration: 0.6 });
      },
      fitPoints(points) {
        const E = engineRef.current;
        if (!E || !points.length) return;
        const { L, map } = E;
        // Leave room for the side panels on wide screens.
        const wide = map.getSize().x > 960;
        map.flyToBounds(L.latLngBounds(points), {
          paddingTopLeft: wide ? [360, 90] : [24, 90],
          paddingBottomRight: wide ? [360, 120] : [24, 120],
          maxZoom: 15,
          duration: 0.6,
        });
      },
    }),
    []
  );

  return <div ref={containerRef} className="h-full w-full" />;
}

// ---------------------------------------------------------------------------
// Drawing

// Recompute everything that depends on the zoom level: line weights, lane
// offsets, dot sizes, and the cached pixel positions used for hit testing.
function redraw(E) {
  const net = E.net;
  if (!net) return;
  const zoom = E.map.getZoom();
  const w = lineWeight(zoom);
  E.w = w;

  for (const lane of net.lanes) {
    layoutLane(E, lane);
    lane.line.setStyle({ weight: w });
  }
  for (const { outline, core } of net.transferLines) {
    outline.setStyle({ weight: w * 1.4 });
    core.setStyle({ weight: Math.max(1, w * 1.4 - 3) });
  }
  for (const [id, dot] of net.dots) {
    const n = net.lanesAt.get(id) ?? 1;
    const r = Math.max(w * 0.75, (n * w) / 2);
    net.radius.set(id, r);
    dot.setRadius(r);
    dot.setStyle({ weight: zoom >= 12 ? 1.5 : 1 });
  }
  net.pts.clear();
  E.ui.preview.setStyle({ weight: Math.max(3, w) });
  refreshUi(E);
}

// Place one lane: the straight segment between its stops, shifted sideways by
// its slot (in screen pixels, one line width per slot).
function layoutLane(E, lane) {
  const { map, net, w } = E;
  const a = net.pos.get(lane.from);
  const b = net.pos.get(lane.to);
  if (lane.slot === 0) {
    lane.line.setLatLngs([a, b]);
    return;
  }
  const zoom = map.getZoom();
  const pa = map.project(a, zoom);
  const pb = map.project(b, zoom);
  const len = pa.distanceTo(pb) || 1;
  const nx = (-(pb.y - pa.y) / len) * lane.slot * w;
  const ny = ((pb.x - pa.x) / len) * lane.slot * w;
  lane.line.setLatLngs([
    map.unproject([pa.x + nx, pa.y + ny], zoom),
    map.unproject([pb.x + nx, pb.y + ny], zoom),
  ]);
}

const show = (E, layer, on) => {
  if (on && !E.map.hasLayer(layer)) layer.addTo(E.map);
  if (!on && E.map.hasLayer(layer)) layer.remove();
};

// Rings around the selected station and the station a line is being built
// from, plus the map cursor for the current mode.
function refreshUi(E) {
  const net = E.net;
  const P = E.live.current;
  if (!net || !P) return;
  const { selRing, anchorRing } = E.ui;

  const sel = P.selectedStopId && net.pos.get(P.selectedStopId);
  if (sel) {
    selRing.setLatLng(sel).setRadius((net.radius.get(P.selectedStopId) ?? 4) + 4);
  }
  show(E, selRing, !!sel);

  const anchorId = P.mode === "build" && P.anchorIds.length === 1 ? P.anchorIds[0] : null;
  const anchor = anchorId && net.pos.get(anchorId);
  if (anchor) {
    anchorRing
      .setLatLng(anchor)
      .setRadius((net.radius.get(anchorId) ?? 4) + (anchorId === P.selectedStopId ? 8 : 4))
      .setStyle({ color: P.previewColor });
  }
  show(E, anchorRing, !!anchor);
  setCursor(E);
}

function setCursor(E) {
  const P = E.live.current;
  const el = E.map.getContainer();
  const cursor = E.drag?.moved
    ? "grabbing"
    : E.hoverId || E.hoverSegment
      ? P?.mode === "select" && P?.editable && E.hoverId
        ? "grab"
        : "pointer"
      : P?.mode === "select"
        ? null
        : "crosshair";
  for (const c of ["grab", "grabbing", "pointer", "crosshair"]) {
    el.classList.toggle(`map-cursor-${c}`, c === cursor);
  }
}

function closeTip(E) {
  if (E.ui.tip) {
    E.ui.tip.remove();
    E.ui.tip = null;
  }
}

// Hover state: a soft ring and a tooltip on the station under the pointer.
function setHover(E, hit) {
  const net = E.net;
  const id = hit?.type === "stop" ? hit.id : null;
  E.hoverSegment = hit?.type === "segment";
  if (id !== E.hoverId) {
    E.hoverId = id;
    closeTip(E);
    const stop = id && net?.stopById.get(id);
    if (stop) {
      const r = net.radius.get(id) ?? 4;
      E.ui.tip = E.L.tooltip({
        direction: "top",
        className: "station-tip",
        opacity: 1,
        offset: [0, -r - 2],
      })
        .setLatLng(net.pos.get(id))
        .setContent(tooltipHtml(stop))
        .addTo(E.map);
      E.ui.hoverRing.setLatLng(net.pos.get(id)).setRadius(r + 3);
    }
  }
  show(E, E.ui.hoverRing, !!id && id !== E.live.current?.selectedStopId);
  setCursor(E);
}

function hidePreview(E) {
  show(E, E.ui.preview, false);
  show(E, E.ui.ghost, false);
}

// What would happen on click, drawn as a dashed line and a hollow station.
//  build:    a dashed line from where the line would grow to the pointer, or a
//            hollow station on the line's track where one would be inserted
//  transfer: a dark dashed line from the selected station to the pointer
function updatePreview(E, latlng, hit) {
  const P = E.live.current;
  const net = E.net;
  let line = null;
  let ghostAt = null;
  let color = P.previewColor;
  const stopHit = hit?.type === "stop" ? net.stopById.get(hit.id) : null;

  if (P.mode === "build") {
    if (stopHit && stopHit.lines.includes(P.focusRouteId)) {
      // Clicking picks this station to continue from: the rings say enough.
    } else if (hit?.type === "segment") {
      ghostAt = hit.latlng;
    } else {
      const target = stopHit ? net.pos.get(stopHit.id) : latlng;
      const anchor = nearestId(P.anchorIds, target, (id) => net.pos.get(id));
      if (anchor) line = [net.pos.get(anchor), target];
      if (!stopHit) ghostAt = latlng;
    }
  } else if (P.mode === "transfer" && net.pos.has(P.selectedStopId)) {
    color = "#1a1a1a";
    line = [net.pos.get(P.selectedStopId), stopHit ? net.pos.get(stopHit.id) : latlng];
  }

  if (line) E.ui.preview.setLatLngs(line).setStyle({ color });
  show(E, E.ui.preview, !!line);
  if (ghostAt) {
    E.ui.ghost
      .setLatLng(ghostAt)
      .setRadius(Math.max(E.w * 0.75, 3.5))
      .setStyle({ color: P.previewColor });
  }
  show(E, E.ui.ghost, !!ghostAt);
}

// ---------------------------------------------------------------------------
// Hit testing and input

function stopPoint(E, id) {
  const net = E.net;
  let p = net.pts.get(id);
  if (!p) {
    p = E.map.latLngToLayerPoint(net.pos.get(id));
    net.pts.set(id, p);
  }
  return p;
}

// The station under a layer point, else (if `segments` allows) the track:
// segments = "all" → any line, a route id → only that line, null → none.
function hitTest(E, point, segments) {
  const net = E.net;
  if (!net) return null;
  let best = null;
  let bestD = Infinity;
  for (const id of net.pos.keys()) {
    const d = stopPoint(E, id).distanceTo(point);
    const r = net.radius.get(id) ?? 4;
    if (d <= Math.max(r + 4, 9) && d < bestD) {
      best = id;
      bestD = d;
    }
  }
  if (best) return { type: "stop", id: best };
  if (!segments) return null;

  let seg = null;
  let at = null;
  for (const s of net.segments) {
    if (segments !== "all" && !s.routes.includes(segments)) continue;
    if (!net.pos.has(s.from) || !net.pos.has(s.to)) continue;
    const a = stopPoint(E, s.from);
    const b = stopPoint(E, s.to);
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const len2 = dx * dx + dy * dy || 1;
    const t = Math.max(0, Math.min(1, ((point.x - a.x) * dx + (point.y - a.y) * dy) / len2));
    const p = E.L.point(a.x + t * dx, a.y + t * dy);
    const d = p.distanceTo(point);
    if (d <= (s.colors.length * E.w) / 2 + 4 && d < bestD) {
      bestD = d;
      seg = s;
      at = p;
    }
  }
  if (!seg) return null;
  return {
    type: "segment",
    from: seg.from,
    to: seg.to,
    routes: seg.routes,
    latlng: E.map.layerPointToLatLng(at),
  };
}

const segmentFilter = (P) =>
  P.mode === "select" ? "all" : P.mode === "build" ? P.focusRouteId : null;

function onPointerMove(E, e) {
  const P = E.live.current;
  if (!E.net || !P) return;
  if (E.drag) {
    const d = E.drag;
    if (!d.moved && e.containerPoint.distanceTo(d.start) < 4) return;
    if (!d.moved) {
      d.moved = true;
      closeTip(E);
      show(E, E.ui.hoverRing, false);
    }
    moveStopLive(E, d.id, e.latlng);
    setCursor(E);
    return;
  }
  const hit = hitTest(E, e.layerPoint, segmentFilter(P));
  setHover(E, hit);
  updatePreview(E, e.latlng, hit);
}

function onPointerDown(E, e) {
  E.suppressClick = false;
  const P = E.live.current;
  if (!P || !P.editable || P.mode !== "select" || e.originalEvent?.button !== 0) return;
  const hit = hitTest(E, e.layerPoint, null);
  if (hit?.type !== "stop") return;
  // Start a possible drag; the map itself must not pan meanwhile.
  E.drag = { id: hit.id, start: e.containerPoint, moved: false };
  E.map.dragging.disable();
}

function onPointerUp(E) {
  const d = E.drag;
  if (!d) return;
  E.drag = null;
  E.map.dragging.enable();
  setCursor(E);
  if (!d.moved) return;
  E.suppressClick = true; // the click that ends a drag isn't a click
  const ll = E.net?.pos.get(d.id);
  if (ll) E.live.current?.onStopMove?.(d.id, ll.lat, ll.lng);
}

function onClick(E, e) {
  if (E.suppressClick) {
    E.suppressClick = false;
    return;
  }
  const P = E.live.current;
  if (!P) return;
  const hit = hitTest(E, e.layerPoint, segmentFilter(P));
  P.onMapClick?.({ hit, latlng: { lat: e.latlng.lat, lng: e.latlng.lng } });
}

// While dragging: move the dot, its track, and its transfer links in place,
// without rebuilding the network.
function moveStopLive(E, id, latlng) {
  const net = E.net;
  net.pos.set(id, latlng);
  net.pts.delete(id);
  net.dots.get(id)?.setLatLng(latlng);
  for (const lane of net.lanesByStop.get(id) ?? []) layoutLane(E, lane);
  for (const t of net.transfersByStop.get(id) ?? []) {
    const pts = [net.pos.get(t.from), net.pos.get(t.to)];
    t.outline.setLatLngs(pts);
    t.core.setLatLngs(pts);
  }
  refreshUi(E);
}
