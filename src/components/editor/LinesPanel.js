"use client";

import { useState } from "react";
import RouteBullet from "./RouteBullet";
import { ChevronIcon, PlusIcon } from "./icons";
import { Switch, panelClass } from "./ui";

// Left panel: every line (click to select and focus it), a "New line"
// button, and the proposed lines that can be added to the map.
//   lines: [{ id, bullet, hex, title, subtitle }] in display order
export default function LinesPanel({
  lines,
  activeRouteId,
  onSelectLine,
  onNewLine,
  proposals,
  appliedProposals,
  onToggleProposal,
}) {
  const [open, setOpen] = useState(true);
  const [proposalsOpen, setProposalsOpen] = useState(false);

  return (
    <section
      className={`${panelClass} pointer-events-auto flex max-h-full min-h-0 w-72 flex-col overflow-hidden`}
      aria-label="Lines"
    >
      <div className="flex items-center justify-between gap-2 px-3 py-2">
        <button
          type="button"
          onClick={() => setOpen((o) => !o)}
          className="flex items-center gap-1.5 rounded-md px-1 py-0.5 text-sm font-semibold hover:bg-neutral-100"
          aria-expanded={open}
        >
          <ChevronIcon
            size={14}
            className={`text-neutral-400 transition-transform ${open ? "rotate-90" : ""}`}
          />
          Lines
          <span className="font-normal text-neutral-400">{lines.length}</span>
        </button>
        {onNewLine && (
          <button
            type="button"
            onClick={onNewLine}
            className="inline-flex items-center gap-1 rounded-lg bg-neutral-900 px-2.5 py-1 text-xs font-medium text-white transition-opacity hover:opacity-85"
          >
            <PlusIcon size={14} />
            New line
          </button>
        )}
      </div>

      {open && (
        <div className="min-h-0 overflow-y-auto overscroll-contain border-t border-black/5 px-1.5 pb-1.5 pt-1">
          {lines.length === 0 && (
            <p className="px-2 py-3 text-sm text-neutral-500">No lines yet. Create one to start drawing.</p>
          )}
          <ul>
            {lines.map((line, i) => {
              const active = line.id === activeRouteId;
              const newGroup = i > 0 && lines[i - 1].hex !== line.hex;
              return (
                <li key={line.id} className={newGroup ? "mt-1 border-t border-black/5 pt-1" : ""}>
                  <button
                    type="button"
                    onClick={() => onSelectLine(line.id)}
                    className={`group flex w-full items-center gap-2.5 rounded-lg px-2 py-1.5 text-left transition-colors ${
                      active
                        ? "bg-neutral-900/[0.06] ring-1 ring-inset ring-black/10"
                        : "hover:bg-neutral-100"
                    }`}
                    aria-pressed={active}
                  >
                    <RouteBullet label={line.bullet} hex={line.hex} size={22} />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[13px] font-medium leading-tight">
                        {line.title}
                      </span>
                      <span className="block truncate text-[11px] leading-tight text-neutral-500">
                        {line.subtitle}
                      </span>
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>

          {Object.keys(proposals).length > 0 && (
            <div className="mt-1.5 border-t border-black/5 pt-1">
              <button
                type="button"
                onClick={() => setProposalsOpen((o) => !o)}
                className="flex w-full items-center gap-1.5 rounded-md px-2 py-1.5 text-xs font-semibold uppercase tracking-wider text-neutral-500 hover:bg-neutral-100"
                aria-expanded={proposalsOpen}
              >
                <ChevronIcon
                  size={12}
                  className={`transition-transform ${proposalsOpen ? "rotate-90" : ""}`}
                />
                Proposed lines
                {appliedProposals.length > 0 && (
                  <span className="ml-auto rounded-full bg-neutral-900 px-1.5 text-[10px] font-medium normal-case tracking-normal text-white">
                    {appliedProposals.length} on
                  </span>
                )}
              </button>
              {proposalsOpen && (
                <ul className="pb-1">
                  {Object.keys(proposals).map((name) => {
                    const empty = !Object.keys(proposals[name]).length;
                    return (
                      <li
                        key={name}
                        className="flex items-center justify-between gap-2 rounded-lg px-2 py-1.5 text-[13px] hover:bg-neutral-50"
                      >
                        <span className={empty ? "text-neutral-400" : ""}>
                          {name}
                          {empty && <span className="ml-1 text-[11px]">(no data yet)</span>}
                        </span>
                        <Switch
                          label={`Show ${name}`}
                          checked={appliedProposals.includes(name)}
                          disabled={empty}
                          onChange={() => onToggleProposal(name)}
                        />
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
