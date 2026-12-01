"use client";

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import SubwayMap from "@/components/SubwayMap";
import Header from "@/components/editor/Header";
import LinesPanel from "@/components/editor/LinesPanel";
import LineInspector from "@/components/editor/LineInspector";
import StationInspector from "@/components/editor/StationInspector";
import Toolbar from "@/components/editor/Toolbar";
import SearchBox from "@/components/editor/SearchBox";
import { ConfirmDialog, HelpDialog, NewLineDialog } from "@/components/editor/Dialogs";
import { panelClass } from "@/components/editor/ui";
import {
  BLANK_MAP,
  addProposal,
  addRoute,
  addStop,
  colorHex,
  connectTransfer,
  deleteRoute,
  deleteStop,
  describeRoute,
  disconnectTransfer,
  extendRoute,
  insertOnSegment,
  linesAtStop,
  removeProposal,
  removeStopFromRoute,
  routeEnds,
  setStopService,
  stationOfStop,
  stopOnRoute,
  stopsOnlyOn,
  suggestBullet,
  suggestColor,
  updateRoute,
  updateStop,
} from "@/lib/editor";
import { formatMiles, makeBoroughLocator, nearestId } from "@/lib/geo";
import { buildNetwork } from "@/lib/network";
import {
  downloadMap,
  getRevision,
  hasSeenWelcome,
  loadProject,
  markWelcomeSeen,
  readMapFile,
  replaceProject,
  savedProjectName,
  saveProject,
  subscribeProject,
} from "@/lib/storage";
import { useHistory } from "@/lib/useHistory";

// The map screen, for one of the two maps:
//   source="mine"    (/map)          My map: editable, saved in this browser
//   source="default" (/map/default)  the default map (map.json): read-only;
//                                    proposals can be previewed, nothing is saved
// localStorage only exists in the browser, so the screen mounts after
// hydration (the revision is null during the server render).
//
// The screen is keyed by My map's revision: when My map is replaced from
// outside (reset, upload, "edit a copy"), a copy of this page that Next.js
// kept alive in the background starts over from the saved map instead of
// showing (and re-saving) the old one.
export default function Editor({ baseMap, proposals, boroughs, source = "mine" }) {
  const readOnly = source === "default";
  const revision = useSyncExternalStore(subscribeProject, getRevision, () => null);
  const initialDoc = useMemo(() => {
    if (revision === null) return null;
    return readOnly ? baseMap : (loadProject() ?? { ...baseMap, name: "My map" });
  }, [revision, readOnly, baseMap]);
  if (!initialDoc) return <div className="h-dvh w-full bg-[#e9e9e7]" />;
  return (
    <EditorScreen
      key={readOnly ? "default" : revision}
      initialDoc={initialDoc}
      revision={revision}
      readOnly={readOnly}
      baseMap={baseMap}
      proposals={proposals}
      boroughs={boroughs}
    />
  );
}

function EditorScreen({ initialDoc, revision, readOnly, baseMap, proposals, boroughs }) {
  const router = useRouter();
  const { doc, commit, undo, redo, seal, undoLabel, redoLabel } = useHistory(initialDoc);

  // ---- derived data -------------------------------------------------------
  const network = useMemo(() => buildNetwork(doc), [doc]);
  const boroughAt = useMemo(() => makeBoroughLocator(boroughs), [boroughs]);
  const stopById = useMemo(() => new Map(doc.stops.map((s) => [s.id, s])), [doc.stops]);
  const routeById = useMemo(() => new Map(doc.routes.map((r) => [r.id, r])), [doc.routes]);
  const netStopById = useMemo(() => new Map(network.stops.map((s) => [s.id, s])), [network]);
  const hexOf = useCallback((route) => colorHex(doc, route.color), [doc]);

  // ---- editor state -------------------------------------------------------
  // mode: "select" | "build" (add stations to the active line) | "transfer"
  const [mode, setMode] = useState("select");
  // selection: { type: "stop" | "route", id } | null
  const [selection, setSelection] = useState(null);
  // The focused line: highlighted on the map, and the one Build adds to.
  const [activeRouteId, setActiveRouteId] = useState(null);
  // The station the line is being built from (null = its nearest end).
  const [cursor, setCursor] = useState(null);
  const [dialog, setDialog] = useState(() => (hasSeenWelcome() ? null : "help"));
  const [toast, setToast] = useState(null);
  const mapRef = useRef(null);
  const searchRef = useRef(null);
  const fileRef = useRef(null);

  // Undo can remove things that state still points at, so everything below
  // is checked against the current document.
  const activeRoute = (activeRouteId && routeById.get(activeRouteId)) || null;
  const selectedStop = selection?.type === "stop" ? stopById.get(selection.id) : null;
  const selectedRoute = selection?.type === "route" ? routeById.get(selection.id) : null;
  const effectiveMode =
    (mode === "build" && !activeRoute) || (mode === "transfer" && !selectedStop) ? "select" : mode;
  const buildCursor =
    activeRoute && cursor && stopById.has(cursor) && stopOnRoute(activeRoute, cursor) ? cursor : null;
  const anchorIds = useMemo(
    () =>
      effectiveMode === "build" && activeRoute
        ? buildCursor
          ? [buildCursor]
          : routeEnds(activeRoute)
        : [],
    [effectiveMode, activeRoute, buildCursor]
  );
  const activeHex = activeRoute ? hexOf(activeRoute) : "#1a1a1a";

  // ---- autosave -----------------------------------------------------------
  // Only My map is saved, and only over the revision it was loaded from.
  const [saved, setSaved] = useState({ doc: initialDoc, ok: true });
  useEffect(() => {
    if (readOnly || saved.doc === doc) return;
    const t = setTimeout(() => setSaved({ doc, ok: saveProject(doc, revision) }), 400);
    return () => clearTimeout(t);
  }, [doc, saved.doc, readOnly, revision]);
  const saveState = readOnly ? "readonly" : saved.doc !== doc ? "saving" : saved.ok ? "saved" : "error";
  // Don't lose the last few hundred ms of work when leaving the page (or when
  // Next.js hides it on navigation).
  const latest = useRef(doc);
  useEffect(() => {
    latest.current = doc;
  }, [doc]);
  useEffect(() => {
    if (readOnly) return;
    const flush = () => {
      if (latest.current !== initialDoc) saveProject(latest.current, revision);
    };
    window.addEventListener("pagehide", flush);
    return () => {
      window.removeEventListener("pagehide", flush);
      flush();
    };
  }, [initialDoc, readOnly, revision]);

  // ---- toasts -------------------------------------------------------------
  const notify = useCallback((message, opts = {}) => {
    setToast({ message, key: Date.now(), ...opts });
  }, []);
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), toast.error ? 6000 : 3500);
    return () => clearTimeout(t);
  }, [toast]);

  // Default map → My map. Asks first if that would replace an existing My map.
  const [confirmCopy, setConfirmCopy] = useState(null);
  const editCopy = (force = false) => {
    const existing = savedProjectName();
    if (existing && !force) {
      setConfirmCopy(existing);
      return;
    }
    if (!replaceProject({ ...doc, name: "My map" })) {
      notify("Your browser blocked saving the map.", { error: true });
      return;
    }
    setConfirmCopy(null);
    router.push("/map");
  };

  // ---- selection ----------------------------------------------------------
  const fitRoute = (route) => {
    const pts = route.paths
      .flat()
      .map((id) => stopById.get(id))
      .filter(Boolean)
      .map((s) => [s.lat, s.lng]);
    mapRef.current?.fitPoints(pts);
  };

  const selectStop = (id, { fly = false } = {}) => {
    const stop = stopById.get(id);
    if (!stop) return;
    setSelection({ type: "stop", id });
    if (mode === "transfer") setMode("select");
    if (fly) mapRef.current?.flyTo(stop.lat, stop.lng);
  };

  const selectLine = (id, { fit = true } = {}) => {
    const route = routeById.get(id);
    if (!route) return;
    setSelection({ type: "route", id });
    setActiveRouteId(id);
    setCursor(null);
    if (mode === "transfer") setMode("select");
    if (fit) fitRoute(route);
  };

  const clearSelection = () => {
    setSelection(null);
    if (effectiveMode !== "build") setActiveRouteId(null);
  };

  // ---- tools --------------------------------------------------------------
  const switchMode = (next) => {
    if (readOnly) {
      if (next !== "select") notify("The default map is read-only. Use “Edit a copy” to change it.");
      return;
    }
    if (next === "build") {
      // Build the focused line; or the only line of the selected station.
      let route = activeRoute;
      if (!route && selectedStop) {
        const lines = linesAtStop(doc, selectedStop);
        if (lines.length === 1) route = routeById.get(lines[0]);
      }
      if (!route) {
        setDialog("newLine");
        return;
      }
      setActiveRouteId(route.id);
      setCursor(selectedStop && stopOnRoute(route, selectedStop.id) ? selectedStop.id : null);
      setMode("build");
      return;
    }
    if (next === "transfer") {
      if (!selectedStop) {
        notify("Select a station first, then add a transfer from it.");
        return;
      }
      setMode(mode === "transfer" ? "select" : "transfer");
      return;
    }
    setMode("select");
    setCursor(null);
  };

  const finishBuilding = () => {
    setMode("select");
    setCursor(null);
    if (activeRoute) setSelection({ type: "route", id: activeRoute.id });
  };

  const escape = () => {
    if (effectiveMode === "transfer") setMode("select");
    else if (effectiveMode === "build") finishBuilding();
    else if (selectedStop && activeRoute) setSelection({ type: "route", id: activeRoute.id });
    else clearSelection();
  };

  // ---- map input ----------------------------------------------------------
  const buildAt = (hit, latlng) => {
    const route = activeRoute;
    const name = route.bullet;
    const endNear = (point) => buildCursor ?? nearestId(routeEnds(route), point, (id) => stopById.get(id));

    if (hit?.type === "stop") {
      // A station already on this line: continue building from there.
      if (stopOnRoute(route, hit.id)) {
        setCursor(hit.id);
        setSelection({ type: "stop", id: hit.id });
        return;
      }
      const target = stopById.get(hit.id);
      commit(extendRoute(doc, route.id, endNear(target), hit.id), `connect ${target.name}`);
      setCursor(hit.id);
      setSelection({ type: "stop", id: hit.id });
      return;
    }

    if (hit?.type === "segment") {
      const at = hit.latlng;
      const added = addStop(doc, { ...at, borough: boroughAt(at.lat, at.lng) });
      commit(insertOnSegment(added.doc, hit.from, hit.to, added.id), "add station");
      setSelection({ type: "stop", id: added.id });
      return;
    }

    const added = addStop(doc, { ...latlng, borough: boroughAt(latlng.lat, latlng.lng) });
    commit(extendRoute(added.doc, route.id, endNear(latlng), added.id), `add station to the ${name}`);
    setCursor(added.id);
    setSelection({ type: "stop", id: added.id });
  };

  const handleMapClick = ({ hit, latlng }) => {
    if (effectiveMode === "build") {
      buildAt(hit, latlng);
      return;
    }
    if (effectiveMode === "transfer") {
      if (hit?.type === "stop" && hit.id !== selectedStop.id) {
        const other = stopById.get(hit.id);
        if (stationOfStop(doc, hit.id) === stationOfStop(doc, selectedStop.id)) {
          notify(`${other.name} is already connected.`);
        } else {
          commit(connectTransfer(doc, selectedStop.id, hit.id), "add transfer");
          notify(`Connected ${selectedStop.name} and ${other.name}`);
        }
      }
      setMode("select");
      return;
    }
    if (hit?.type === "stop") selectStop(hit.id);
    else if (hit?.type === "segment") {
      // Clicking shared track again cycles through the lines on it.
      const i = hit.routes.indexOf(activeRouteId);
      selectLine(hit.routes[(i + 1) % hit.routes.length], { fit: false });
    } else clearSelection();
  };

  const handleStopMove = (id, lat, lng) => {
    const stop = stopById.get(id);
    if (!stop) return;
    commit(updateStop(doc, id, { lat, lng, borough: boroughAt(lat, lng) || stop.borough }), "move station");
    setSelection({ type: "stop", id });
  };

  // ---- edits --------------------------------------------------------------
  const deleteSelectedStop = () => {
    if (!selectedStop) return;
    commit(deleteStop(doc, selectedStop.id), `delete ${selectedStop.name}`);
    setSelection(activeRoute ? { type: "route", id: activeRoute.id } : null);
    notify(`Deleted ${selectedStop.name}`, { undo: true });
  };

  const createLine = ({ bullet, name, hex }) => {
    const { doc: next, id } = addRoute(doc, { bullet, name, hex });
    commit(next, `create the ${bullet} line`);
    setDialog(null);
    setActiveRouteId(id);
    setSelection({ type: "route", id });
    setCursor(null);
    setMode("build");
  };

  const toggleProposal = (name) => {
    const on = (doc.appliedProposals ?? []).includes(name);
    if (on) {
      commit(removeProposal(doc, name, proposals), `remove ${name}`);
      notify(`Removed ${name}`, { undo: true });
      return;
    }
    commit(addProposal(doc, name, proposals), `add ${name}`);
    const pts = (proposals[name].stops ?? []).map((s) => [s.lat, s.lng]);
    mapRef.current?.fitPoints(pts);
    notify(`Added ${name}`, { undo: true });
  };

  const replaceDoc = (next, label, message) => {
    commit(next, label);
    setSelection(null);
    setActiveRouteId(null);
    setMode("select");
    setCursor(null);
    notify(message, { undo: true });
    if (next.stops.length) mapRef.current?.fitPoints(next.stops.map((s) => [s.lat, s.lng]));
  };

  const openFile = async (file) => {
    if (!file) return;
    try {
      const next = await readMapFile(file);
      replaceDoc(next, "open file", `Opened ${next.name}`);
    } catch (err) {
      notify(err.message, { error: true });
    }
  };

  const doUndo = () => {
    if (!undoLabel) return;
    undo();
    notify(`Undid ${undoLabel}`);
  };
  const doRedo = () => {
    if (!redoLabel) return;
    redo();
    notify(`Redid ${redoLabel}`);
  };

  // ---- keyboard -----------------------------------------------------------
  // Re-registered every render so it always sees the current state.
  useEffect(() => {
    const onKey = (e) => {
      const el = e.target;
      const typing = el instanceof HTMLElement && el.closest("input, textarea, select, [contenteditable]");
      const mod = e.metaKey || e.ctrlKey;
      const key = e.key.toLowerCase();
      if (mod && key === "z") {
        e.preventDefault();
        if (e.shiftKey) doRedo();
        else doUndo();
        return;
      }
      if (mod && key === "y") {
        e.preventDefault();
        doRedo();
        return;
      }
      if (mod && key === "k") {
        e.preventDefault();
        searchRef.current?.focus();
        return;
      }
      if (dialog) return;
      if (e.key === "Escape") {
        if (typing) el.blur();
        else escape();
        return;
      }
      if (typing || mod || e.altKey) return;
      if (readOnly && ["b", "t", "n", "delete", "backspace"].includes(key)) {
        switchMode(key);
        return;
      }
      if (key === "v") switchMode("select");
      else if (key === "b") switchMode("build");
      else if (key === "t") switchMode("transfer");
      else if (key === "n") setDialog("newLine");
      else if (e.key === "?") setDialog("help");
      else if (e.key === "/") {
        e.preventDefault();
        searchRef.current?.focus();
      } else if ((e.key === "Delete" || e.key === "Backspace") && selectedStop) {
        e.preventDefault();
        deleteSelectedStop();
      } else return;
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  // ---- panel data ---------------------------------------------------------
  const lines = useMemo(() => {
    const rank = new Map(doc.colors.map((c, i) => [c.id, i]));
    return doc.routes
      .map((r, i) => ({ r, i }))
      .sort((a, b) => (rank.get(a.r.color) ?? 1e9) - (rank.get(b.r.color) ?? 1e9) || a.i - b.i)
      .map(({ r }) => {
        const sum = describeRoute(r, stopById);
        return {
          id: r.id,
          bullet: r.bullet,
          hex: colorHex(doc, r.color),
          title: r.name || (sum.ends.length ? `${sum.ends[0]} – ${sum.ends[1]}` : "New line"),
          subtitle: sum.stations
            ? `${sum.stations} ${sum.stations === 1 ? "station" : "stations"} · ${formatMiles(sum.meters)}`
            : "No stations yet",
        };
      });
  }, [doc, stopById]);

  const lineTitle = (route) => lines.find((l) => l.id === route.id)?.title ?? route.bullet;

  let inspector = null;
  if (selectedStop) {
    const stop = selectedStop;
    inspector = (
      <StationInspector
        key={stop.id}
        stop={stop}
        lines={linesAtStop(doc, stop).map((id) => {
          const r = routeById.get(id);
          return {
            id,
            bullet: r.bullet,
            hex: hexOf(r),
            stops: stop.routes.includes(id),
            onTrack: stopOnRoute(r, stop.id),
          };
        })}
        transfers={(stationOfStop(doc, stop.id)?.stops ?? [])
          .filter((id) => id !== stop.id && stopById.has(id))
          .map((id) => ({ id, name: stopById.get(id).name, bullets: netStopById.get(id)?.bullets ?? [] }))}
        backTo={activeRoute ? { bullet: activeRoute.bullet, hex: activeHex, title: lineTitle(activeRoute) } : null}
        transferMode={effectiveMode === "transfer"}
        readOnly={readOnly}
        onUpdate={(patch, key) => commit(updateStop(doc, stop.id, patch), "edit station", key)}
        onSeal={seal}
        onSetService={(routeId, on) =>
          commit(setStopService(doc, stop.id, routeId, on), on ? "add a stop" : "skip a stop")
        }
        onRemoveFromLine={(routeId) => {
          commit(removeStopFromRoute(doc, stop.id, routeId), "remove station from line");
          notify(`Removed ${stop.name} from the ${routeById.get(routeId).bullet}`, { undo: true });
        }}
        onSelectLine={(id) => selectLine(id)}
        onStartTransfer={() => switchMode("transfer")}
        onUnlink={(id) => commit(disconnectTransfer(doc, id), "remove transfer")}
        onSelectStop={(id) => selectStop(id, { fly: true })}
        onDelete={deleteSelectedStop}
        onBack={() => setSelection({ type: "route", id: activeRoute.id })}
        onClose={clearSelection}
      />
    );
  } else if (selectedRoute) {
    const route = selectedRoute;
    const hex = hexOf(route);
    inspector = (
      <LineInspector
        key={route.id}
        route={route}
        hex={hex}
        summary={describeRoute(route, stopById)}
        branches={route.paths.map((p) =>
          p.map((id) => ({
            id,
            name: stopById.get(id)?.name ?? id,
            stops: !!stopById.get(id)?.routes.includes(route.id),
            bullets: (netStopById.get(id)?.bullets ?? []).filter(
              (b) => !(b.label === route.bullet && b.hex === hex)
            ),
          }))
        )}
        building={effectiveMode === "build" && activeRoute?.id === route.id}
        readOnly={readOnly}
        orphanCount={stopsOnlyOn(doc, route.id).length}
        onUpdate={(patch, key) => commit(updateRoute(doc, route.id, patch), "edit line", key)}
        onSeal={seal}
        onBuild={() => {
          setActiveRouteId(route.id);
          setCursor(null);
          setMode("build");
        }}
        onDelete={() => {
          commit(deleteRoute(doc, route.id), `delete the ${route.bullet} line`);
          setSelection(null);
          setActiveRouteId(null);
          setMode("select");
          notify(`Deleted the ${route.bullet} line`, { undo: true });
        }}
        onSelectStop={(id) => selectStop(id, { fly: true })}
        onClose={clearSelection}
      />
    );
  }

  let hint = null;
  if (readOnly) {
    hint = selectedStop || selectedRoute
      ? "This is the default map, so it can't be changed · “Edit a copy” to make it yours"
      : "Viewing the default map · click a station or line for details · try the proposed lines";
  } else if (effectiveMode === "build") {
    const b = activeRoute.bullet;
    hint = !activeRoute.paths.length
      ? `Click the map to place the first station of the ${b} line`
      : buildCursor
        ? `Click the map to add the next station · click any station to run the ${b} through it · Esc when done`
        : `Click the map to extend the ${b} from its nearest end · click a ${b} station to build from it · click the ${b}'s track to add a stop`;
  } else if (effectiveMode === "transfer") {
    hint = `Click a nearby station to connect it to ${selectedStop.name} · Esc to cancel`;
  } else if (selectedStop) {
    hint = "Drag the station to move it · Delete removes it";
  } else if (selectedRoute) {
    hint = `Press B to extend the ${selectedRoute.bullet} · click its stations to edit them`;
  } else if (!doc.routes.length) {
    hint = "Click “New line” to draw your first line";
  } else {
    hint = "Click a station or a line to edit it · press B to build";
  }

  const stats = `${doc.stations.length} stations · ${doc.routes.length} lines`;

  return (
    <div
      className="relative h-dvh w-full overflow-hidden bg-[#e9e9e7]"
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes("Files")) e.preventDefault();
      }}
      onDrop={(e) => {
        const file = e.dataTransfer.files?.[0];
        if (!file || readOnly) return;
        e.preventDefault();
        openFile(file);
      }}
    >
      <SubwayMap
        ref={mapRef}
        network={network}
        boroughs={boroughs}
        mode={effectiveMode}
        editable={!readOnly}
        focusRouteId={activeRoute?.id ?? null}
        selectedStopId={selectedStop?.id ?? null}
        anchorIds={anchorIds}
        previewColor={activeHex}
        onMapClick={handleMapClick}
        onStopMove={handleStopMove}
      />

      <div className="pointer-events-none absolute bottom-28 left-4 top-4 z-[1000] flex flex-col gap-3">
        <Header
          readOnly={readOnly}
          name={readOnly ? "Default map" : doc.name}
          stats={stats}
          saveState={saveState}
          undoLabel={undoLabel}
          redoLabel={redoLabel}
          onRename={(name) => commit({ ...doc, name }, "rename map", "map-name")}
          onSeal={seal}
          onUndo={doUndo}
          onRedo={doRedo}
          onHelp={() => setDialog("help")}
          onDownload={() => downloadMap(doc)}
          onOpenFile={() => fileRef.current?.click()}
          onEditCopy={() => editCopy()}
          onResetCurrent={() =>
            replaceDoc({ ...baseMap, name: doc.name }, "reset to the default map", "My map was reset to the default map")
          }
          onBlank={() => replaceDoc({ ...BLANK_MAP }, "start a blank map", "Started a blank map")}
        />
        <div className={`flex min-h-0 ${inspector ? "max-md:hidden" : ""}`}>
          <LinesPanel
            lines={lines}
            activeRouteId={activeRoute?.id ?? null}
            onSelectLine={(id) => selectLine(id)}
            onNewLine={readOnly ? null : () => setDialog("newLine")}
            proposals={proposals}
            appliedProposals={doc.appliedProposals ?? []}
            onToggleProposal={toggleProposal}
          />
        </div>
      </div>

      <div className="pointer-events-none absolute inset-x-0 top-4 z-[1000] hidden justify-center xl:flex">
        <SearchBox ref={searchRef} stops={network.stops} onPick={(id) => selectStop(id, { fly: true })} />
      </div>

      {inspector && (
        <div className="pointer-events-none absolute bottom-28 right-4 top-4 z-[1000] flex flex-col items-end max-md:left-4 max-md:top-auto max-md:max-h-[55dvh]">
          {inspector}
        </div>
      )}

      <Toolbar
        readOnly={readOnly}
        onEditCopy={() => editCopy()}
        mode={effectiveMode}
        activeLine={activeRoute ? { bullet: activeRoute.bullet, hex: activeHex } : null}
        hint={hint}
        onMode={switchMode}
        onDone={finishBuilding}
      />

      {toast && (
        <div
          key={toast.key}
          role="status"
          className={`${panelClass} toast-in absolute left-1/2 top-4 z-[1050] flex -translate-x-1/2 items-center gap-3 py-2 pl-4 pr-2 text-sm xl:top-16 ${
            toast.error ? "border-red-200 text-red-700" : ""
          }`}
        >
          <span className="max-w-md">{toast.message}</span>
          {toast.undo && undoLabel && (
            <button
              type="button"
              onClick={doUndo}
              className="rounded-lg px-2 py-1 text-sm font-medium text-blue-600 hover:bg-blue-50"
            >
              Undo
            </button>
          )}
        </div>
      )}

      {dialog === "newLine" && (
        <NewLineDialog
          suggestedBullet={suggestBullet(doc)}
          suggestedColor={suggestColor(doc)}
          onCreate={createLine}
          onClose={() => setDialog(null)}
        />
      )}
      {confirmCopy && (
        <ConfirmDialog
          title="Replace My map?"
          confirmLabel="Replace My map"
          onConfirm={() => editCopy(true)}
          onClose={() => setConfirmCopy(null)}
        >
          {confirmCopy === "My map" ? (
            "My map already has your edits in it."
          ) : (
            <>
              My map already holds <strong>{confirmCopy}</strong>.
            </>
          )}{" "}
          Editing a copy of the default map replaces it. Download My map first (⋯ menu) if you want to keep
          it.
        </ConfirmDialog>
      )}
      {dialog === "help" && (
        <HelpDialog
          onClose={() => {
            markWelcomeSeen();
            setDialog(null);
          }}
        />
      )}

      <input
        ref={fileRef}
        type="file"
        accept=".json,application/json"
        className="hidden"
        onChange={(e) => {
          openFile(e.target.files?.[0]);
          e.target.value = "";
        }}
      />
    </div>
  );
}
