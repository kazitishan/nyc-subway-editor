"use client";

import { useState } from "react";
import { formatMiles } from "@/lib/geo";
import { LINE_PALETTE } from "@/lib/editor";
import RouteBullet from "./RouteBullet";
import { BuildIcon, CloseIcon, TrashIcon } from "./icons";
import {
  ColorPicker,
  IconButton,
  Kbd,
  SectionLabel,
  dangerButton,
  inputClass,
  panelClass,
  primaryButton,
  secondaryButton,
} from "./ui";

// Right panel for a selected line: bullet, name and color, stats, a strip map
// of its stations (click one to select it), and build / delete actions.
//   branches: [[{ id, name, stops, bullets }]] – stops along each path, where
//             `stops` is false when the line runs express through the station
export default function LineInspector({
  route,
  hex,
  summary,
  branches,
  building,
  readOnly = false,
  orphanCount,
  onUpdate,
  onSeal,
  onBuild,
  onDelete,
  onSelectStop,
  onClose,
}) {
  const [confirming, setConfirming] = useState(false);

  return (
    <aside
      className={`${panelClass} pointer-events-auto flex max-h-full min-h-0 w-80 flex-col overflow-hidden`}
      aria-label="Line details"
    >
      <div className="flex items-start gap-3 p-4 pb-3">
        <RouteBullet label={route.bullet} hex={hex} size={44} />
        <div className="min-w-0 flex-1">
          <input
            value={route.name ?? ""}
            readOnly={readOnly}
            onChange={(e) => onUpdate({ name: e.target.value }, `route-name:${route.id}`)}
            onBlur={onSeal}
            placeholder={summary.ends.length ? `${summary.ends[0]} – ${summary.ends[1]}` : "Line name"}
            aria-label="Line name"
            className="-ml-1 w-full rounded-md bg-transparent px-1 py-0.5 text-base font-semibold outline-none placeholder:text-neutral-900 hover:bg-neutral-100 focus:bg-white focus:ring-2 focus:ring-blue-500/30 placeholder:font-semibold"
          />
          <p className="mt-0.5 text-xs text-neutral-500">
            {summary.stations} {summary.stations === 1 ? "station" : "stations"} ·{" "}
            {formatMiles(summary.meters)}
            {summary.branches > 1 && ` · ${summary.branches} branches`}
          </p>
        </div>
        <IconButton label="Close" shortcut="Esc" onClick={onClose} className="-mr-1.5 -mt-1">
          <CloseIcon />
        </IconButton>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain border-t border-black/5">
        <div className="space-y-4 p-4">
          {!readOnly && (
            <>
              <div className="grid grid-cols-[4.5rem_1fr] items-center gap-x-3 gap-y-3">
                <label htmlFor="line-bullet" className="text-xs font-medium text-neutral-500">
                  Bullet
                </label>
                <input
                  id="line-bullet"
                  value={route.bullet}
                  maxLength={3}
                  onChange={(e) =>
                    onUpdate({ bullet: e.target.value.toUpperCase() }, `route-bullet:${route.id}`)
                  }
                  onBlur={(e) => {
                    if (!e.target.value.trim()) onUpdate({ bullet: "?" });
                    onSeal();
                  }}
                  className={`${inputClass} w-20 font-semibold uppercase`}
                />
                <span className="self-start pt-1 text-xs font-medium text-neutral-500">Color</span>
                <ColorPicker
                  value={hex}
                  palette={LINE_PALETTE}
                  onChange={(next) => onUpdate({ hex: next }, `route-color:${route.id}`)}
                />
              </div>

              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={onBuild}
                  className={`${building ? secondaryButton : primaryButton} flex-1`}
                >
                  <BuildIcon size={15} />
                  {building ? "Building…" : summary.stations ? "Extend line" : "Start drawing"}
                  {!building && <Kbd className="ml-1 border-white/20 bg-white/10 text-white/70">B</Kbd>}
                </button>
              </div>
            </>
          )}

          <div>
            <SectionLabel>Stations</SectionLabel>
            {branches.every((b) => !b.length) ? (
              <p className="rounded-lg bg-neutral-50 px-3 py-2.5 text-sm text-neutral-500">
                No stations yet. Press <Kbd>B</Kbd> and click the map to place them.
              </p>
            ) : (
              <div className="space-y-3">
                {branches.map((stops, bi) => (
                  <div key={bi}>
                    {branches.length > 1 && (
                      <p className="mb-1 text-[11px] font-medium text-neutral-400">
                        {bi === 0 ? "Main line" : `Branch from ${stops[0]?.name ?? "?"}`}
                      </p>
                    )}
                    <ol className="relative">
                      {stops.map((s, i) => (
                        <li key={`${s.id}-${i}`}>
                          <button
                            type="button"
                            onClick={() => onSelectStop(s.id)}
                            className="group relative flex w-full items-center gap-3 rounded-md py-1 pl-1 pr-2 text-left hover:bg-neutral-100"
                          >
                            {/* Strip map: a bar in the line color through each station. */}
                            <span className="relative flex h-6 w-4 shrink-0 justify-center">
                              <span
                                className={`absolute w-1 ${i === 0 ? "top-1/2" : "top-[-4px]"} ${
                                  i === stops.length - 1 ? "bottom-1/2" : "bottom-[-4px]"
                                }`}
                                style={{ background: hex }}
                              />
                              <span
                                className={`relative top-1/2 -translate-y-1/2 rounded-full border-2 bg-white ${
                                  s.stops ? "h-3 w-3 border-neutral-900" : "h-2 w-2 border-neutral-400"
                                }`}
                              />
                            </span>
                            <span
                              className={`min-w-0 flex-1 truncate text-[13px] ${
                                s.stops ? "" : "text-neutral-400"
                              }`}
                            >
                              {s.name}
                              {!s.stops && <span className="ml-1 text-[11px]">(skips)</span>}
                            </span>
                            <span className="flex shrink-0 gap-0.5">
                              {s.bullets.slice(0, 6).map((b, j) => (
                                <RouteBullet key={j} label={b.label} hex={b.hex} size={14} />
                              ))}
                            </span>
                          </button>
                        </li>
                      ))}
                    </ol>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {!readOnly && (
        <div className="border-t border-black/5 p-3">
          {confirming ? (
            <div className="space-y-2">
              <p className="text-sm text-neutral-700">
                Delete the <strong>{route.bullet}</strong> line
                {orphanCount > 0 &&
                  ` and ${orphanCount} ${orphanCount === 1 ? "station" : "stations"} only it uses`}
                ? You can undo this.
              </p>
              <div className="flex justify-end gap-2">
                <button type="button" className={secondaryButton} onClick={() => setConfirming(false)}>
                  Cancel
                </button>
                <button
                  type="button"
                  className="inline-flex items-center gap-1.5 rounded-lg bg-red-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-red-700"
                  onClick={onDelete}
                >
                  Delete line
                </button>
              </div>
            </div>
          ) : (
            <button type="button" className={dangerButton} onClick={() => setConfirming(true)}>
              <TrashIcon size={15} />
              Delete line
            </button>
          )}
        </div>
      )}
    </aside>
  );
}
