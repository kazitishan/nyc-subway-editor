"use client";

import RouteBullet from "./RouteBullet";
import { BuildIcon, CopyIcon, LinkIcon, PointerIcon } from "./icons";
import { Kbd, panelClass } from "./ui";

const TOOLS = [
  { mode: "select", label: "Select", key: "V", Icon: PointerIcon },
  { mode: "build", label: "Build", key: "B", Icon: BuildIcon },
  { mode: "transfer", label: "Transfer", key: "T", Icon: LinkIcon },
];

// Bottom-center: the three tools, and above them a hint that says what a
// click will do right now. On the read-only default map, the tools are
// replaced by a note and an "Edit a copy" button.
export default function Toolbar({ readOnly, onEditCopy, mode, activeLine, hint, onMode, onDone }) {
  if (readOnly) {
    return (
      <div className="pointer-events-none absolute inset-x-0 bottom-5 z-[1000] flex flex-col items-center gap-2 px-4">
        {hint && (
          <p className="hint-in max-w-xl rounded-full bg-neutral-900/90 px-3.5 py-1.5 text-center text-xs text-white shadow-lg backdrop-blur">
            {hint}
          </p>
        )}
        <div className={`${panelClass} pointer-events-auto flex items-center gap-3 py-1.5 pl-4 pr-1.5`}>
          <span className="text-sm text-neutral-600">
            <strong className="font-semibold text-neutral-900">Default map</strong> · the current
            subway, read-only
          </span>
          <button
            type="button"
            onClick={onEditCopy}
            className="flex items-center gap-1.5 rounded-xl bg-neutral-900 px-3 py-2 text-sm font-medium text-white transition-opacity hover:opacity-85"
          >
            <CopyIcon size={15} />
            Edit a copy
          </button>
        </div>
      </div>
    );
  }
  return (
    <div className="pointer-events-none absolute inset-x-0 bottom-5 z-[1000] flex flex-col items-center gap-2 px-4">
      {hint && (
        <p
          key={hint}
          className="hint-in max-w-xl rounded-full bg-neutral-900/90 px-3.5 py-1.5 text-center text-xs text-white shadow-lg backdrop-blur"
        >
          {hint}
        </p>
      )}
      <div className={`${panelClass} pointer-events-auto flex items-center gap-1 p-1`} role="toolbar" aria-label="Tools">
        {TOOLS.map(({ mode: m, label, key, Icon }) => {
          const on = mode === m;
          return (
            <button
              key={m}
              type="button"
              onClick={() => onMode(m)}
              aria-pressed={on}
              title={`${label} (${key})`}
              className={`flex items-center gap-2 rounded-xl px-3 py-2 text-sm font-medium transition-colors ${
                on ? "bg-neutral-900 text-white" : "text-neutral-600 hover:bg-neutral-100 hover:text-neutral-900"
              }`}
            >
              <Icon size={16} />
              <span className="hidden sm:inline">{label}</span>
              <Kbd className={`hidden sm:inline-flex ${on ? "border-white/20 bg-white/10 text-white/70" : ""}`}>
                {key}
              </Kbd>
            </button>
          );
        })}
        {mode === "build" && activeLine && (
          <>
            <span className="mx-1 h-6 w-px bg-black/10" />
            <span className="flex items-center gap-2 pl-1 pr-1 text-sm text-neutral-600">
              <RouteBullet label={activeLine.bullet} hex={activeLine.hex} size={22} />
            </span>
            <button
              type="button"
              onClick={onDone}
              className="rounded-xl bg-blue-600 px-3 py-2 text-sm font-medium text-white transition-colors hover:bg-blue-700"
            >
              Done
            </button>
          </>
        )}
      </div>
    </div>
  );
}
