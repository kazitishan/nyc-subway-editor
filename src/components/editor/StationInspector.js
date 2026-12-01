"use client";

import RouteBullet from "./RouteBullet";
import { BackIcon, CloseIcon, LinkIcon, TrashIcon } from "./icons";
import {
  IconButton,
  Kbd,
  SectionLabel,
  Segmented,
  Switch,
  dangerButton,
  inputClass,
  panelClass,
  secondaryButton,
} from "./ui";

const BOROUGHS = ["Manhattan", "Brooklyn", "Queens", "The Bronx", "Staten Island"];

// Right panel for a selected station: name, borough, accessibility, the lines
// that run through it (stop / skip / remove), its transfers, and delete.
//   lines:     [{ id, bullet, hex, stops, onTrack }]
//   transfers: [{ id, name, bullets }] – the other platforms of its station
export default function StationInspector({
  stop,
  lines,
  transfers,
  backTo,
  transferMode,
  readOnly = false,
  onUpdate,
  onSeal,
  onSetService,
  onRemoveFromLine,
  onSelectLine,
  onStartTransfer,
  onUnlink,
  onSelectStop,
  onDelete,
  onBack,
  onClose,
}) {
  return (
    <aside
      className={`${panelClass} pointer-events-auto flex max-h-full min-h-0 w-80 flex-col overflow-hidden`}
      aria-label="Station details"
    >
      {backTo && (
        <button
          type="button"
          onClick={onBack}
          className="flex items-center gap-1.5 border-b border-black/5 px-3 py-2 text-xs font-medium text-neutral-500 transition-colors hover:bg-neutral-50 hover:text-neutral-900"
        >
          <BackIcon size={14} />
          <RouteBullet label={backTo.bullet} hex={backTo.hex} size={16} />
          {backTo.title}
        </button>
      )}
      <div className="flex items-start gap-2 p-4 pb-3">
        <div className="min-w-0 flex-1">
          <input
            value={stop.name}
            readOnly={readOnly}
            onChange={(e) => onUpdate({ name: e.target.value }, `stop-name:${stop.id}`)}
            onBlur={(e) => {
              if (!e.target.value.trim()) onUpdate({ name: "Unnamed station" });
              onSeal();
            }}
            onFocus={(e) => {
              if (stop.name === "New station") e.target.select();
            }}
            aria-label="Station name"
            className={`-ml-1 w-full rounded-md bg-transparent px-1 py-0.5 text-base font-semibold outline-none ${
              readOnly
                ? "cursor-default"
                : "hover:bg-neutral-100 focus:bg-white focus:ring-2 focus:ring-blue-500/30"
            }`}
          />
          <div className="mt-1 flex items-center gap-1.5">
            {readOnly ? (
              <span className="text-xs text-neutral-500">{stop.borough || "Outside NYC"}</span>
            ) : (
              <select
                value={stop.borough}
                onChange={(e) => onUpdate({ borough: e.target.value })}
                aria-label="Borough"
                className="-ml-0.5 cursor-pointer rounded-md bg-transparent py-0.5 pr-1 text-xs text-neutral-500 outline-none hover:bg-neutral-100 hover:text-neutral-800"
              >
                {BOROUGHS.map((b) => (
                  <option key={b} value={b}>
                    {b}
                  </option>
                ))}
                {!BOROUGHS.includes(stop.borough) && (
                  <option value={stop.borough}>{stop.borough || "Outside NYC"}</option>
                )}
              </select>
            )}
          </div>
        </div>
        <IconButton label="Close" shortcut="Esc" onClick={onClose} className="-mr-1.5 -mt-1">
          <CloseIcon />
        </IconButton>
      </div>

      <div className="min-h-0 flex-1 space-y-5 overflow-y-auto overscroll-contain border-t border-black/5 p-4">
        <div>
          <SectionLabel>Lines</SectionLabel>
          {lines.length === 0 ? (
            <p className="rounded-lg bg-neutral-50 px-3 py-2.5 text-sm text-neutral-500">
              Not on any line yet. Pick a line, press <Kbd>B</Kbd>, then click this station to connect it.
            </p>
          ) : (
            <ul className="-mx-1 space-y-0.5">
              {lines.map((l) => (
                <li
                  key={l.id}
                  className="group flex items-center gap-2.5 rounded-lg px-1 py-1 hover:bg-neutral-50"
                >
                  <button
                    type="button"
                    onClick={() => onSelectLine(l.id)}
                    title={`Show the ${l.bullet} line`}
                    className="rounded-full transition-transform hover:scale-110"
                  >
                    <RouteBullet label={l.bullet} hex={l.hex} size={24} dim={!l.stops} />
                  </button>
                  <span className={`flex-1 text-[13px] ${l.stops ? "text-neutral-800" : "text-neutral-400"}`}>
                    {l.stops ? "Stops here" : "Runs through"}
                  </span>
                  {l.onTrack && !readOnly && (
                    <Switch
                      checked={l.stops}
                      label={l.stops ? `The ${l.bullet} skips this station` : `The ${l.bullet} stops here`}
                      onChange={(on) => onSetService(l.id, on)}
                    />
                  )}
                  {!readOnly && (
                    <IconButton
                      label={`Remove from the ${l.bullet} line`}
                      onClick={() => onRemoveFromLine(l.id)}
                      className="h-7 w-7 opacity-0 group-hover:opacity-100 focus:opacity-100"
                    >
                      <CloseIcon size={14} />
                    </IconButton>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>

        <div>
          <SectionLabel>Transfers</SectionLabel>
          {readOnly && !transfers.length && <p className="text-sm text-neutral-500">None</p>}
          {transfers.length > 0 && (
            <ul className="-mx-1 mb-2 space-y-0.5">
              {transfers.map((t) => (
                <li
                  key={t.id}
                  className="group flex items-center gap-2 rounded-lg px-1 py-1 hover:bg-neutral-50"
                >
                  <button
                    type="button"
                    onClick={() => onSelectStop(t.id)}
                    className="flex min-w-0 flex-1 items-center gap-2 text-left"
                  >
                    <span className="flex shrink-0 gap-0.5">
                      {t.bullets.length ? (
                        t.bullets.map((b, i) => <RouteBullet key={i} label={b.label} hex={b.hex} size={18} />)
                      ) : (
                        <span className="h-[18px] w-[18px] rounded-full border-2 border-neutral-300" />
                      )}
                    </span>
                    <span className="truncate text-[13px] text-neutral-700">{t.name}</span>
                  </button>
                  {!readOnly && (
                    <IconButton
                      label={`Disconnect ${t.name}`}
                      onClick={() => onUnlink(t.id)}
                      className="h-7 w-7 opacity-0 group-hover:opacity-100 focus:opacity-100"
                    >
                      <CloseIcon size={14} />
                    </IconButton>
                  )}
                </li>
              ))}
            </ul>
          )}
          {!readOnly && (
            <button
              type="button"
              onClick={onStartTransfer}
              className={`${secondaryButton} w-full ${transferMode ? "border-blue-500 bg-blue-50 text-blue-700" : ""}`}
            >
              <LinkIcon size={15} />
              {transferMode ? "Click another station…" : "Add a transfer"}
              {!transferMode && <Kbd className="ml-auto">T</Kbd>}
            </button>
          )}
        </div>

        <div>
          <SectionLabel>Wheelchair accessible</SectionLabel>
          {readOnly ? (
            <p className="text-sm text-neutral-700">
              {stop.accessibility === "full"
                ? "Yes"
                : stop.accessibility === "partial"
                  ? `Partly${stop.accessibilityNote ? `: ${stop.accessibilityNote}` : ""}`
                  : "No"}
            </p>
          ) : (
            <Segmented
              label="Accessibility"
              value={stop.accessibility}
              onChange={(accessibility) => onUpdate({ accessibility })}
              options={[
                { value: "none", label: "No" },
                { value: "partial", label: "Partial" },
                { value: "full", label: "Full" },
              ]}
            />
          )}
          {stop.accessibility === "partial" && !readOnly && (
            <input
              value={stop.accessibilityNote ?? ""}
              onChange={(e) => onUpdate({ accessibilityNote: e.target.value }, `stop-ada:${stop.id}`)}
              onBlur={onSeal}
              placeholder="e.g. Uptown only"
              aria-label="Accessibility note"
              className={`${inputClass} mt-2`}
            />
          )}
        </div>
      </div>

      <div className="flex items-center justify-between border-t border-black/5 p-3">
        <span
          className="font-mono text-[10px] text-neutral-400"
          title="Drag the station on the map to move it"
        >
          {stop.lat.toFixed(5)}, {stop.lng.toFixed(5)}
        </span>
        {!readOnly && (
          <button type="button" className={dangerButton} onClick={onDelete} title="Delete station (Delete)">
            <TrashIcon size={15} />
            Delete
          </button>
        )}
      </div>
    </aside>
  );
}
