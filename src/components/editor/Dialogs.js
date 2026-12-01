"use client";

import { useEffect, useRef, useState } from "react";
import { LINE_PALETTE } from "@/lib/editor";
import RouteBullet from "./RouteBullet";
import { BuildIcon, CloseIcon, LinkIcon, PointerIcon } from "./icons";
import { ColorPicker, IconButton, Kbd, inputClass, primaryButton, secondaryButton } from "./ui";

function Modal({ title, onClose, children, width = "max-w-md" }) {
  const ref = useRef(null);
  useEffect(() => {
    const prev = document.activeElement;
    ref.current?.querySelector("[autofocus], input, button")?.focus();
    return () => prev?.focus?.();
  }, []);
  return (
    <div
      className="fixed inset-0 z-[1100] flex items-center justify-center bg-neutral-950/25 p-4 backdrop-blur-[2px]"
      onMouseDown={(e) => e.target === e.currentTarget && onClose()}
      onKeyDown={(e) => {
        if (e.key === "Escape") {
          e.stopPropagation();
          onClose();
        }
      }}
    >
      <div
        ref={ref}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className={`w-full ${width} rounded-2xl border border-black/10 bg-white text-neutral-900 shadow-2xl`}
      >
        <div className="flex items-center justify-between px-5 pb-1 pt-4">
          <h2 className="text-base font-semibold">{title}</h2>
          <IconButton label="Close" onClick={onClose} className="-mr-2">
            <CloseIcon />
          </IconButton>
        </div>
        {children}
      </div>
    </div>
  );
}

// "New line": pick a bullet label, an optional name, and a color, with a live
// preview. Creating it selects the line and switches to the build tool.
export function NewLineDialog({ suggestedBullet, suggestedColor, onCreate, onClose }) {
  const [bullet, setBullet] = useState(suggestedBullet);
  const [name, setName] = useState("");
  const [hex, setHex] = useState(suggestedColor);
  const label = bullet.trim() || "?";

  const submit = (e) => {
    e.preventDefault();
    if (!bullet.trim()) return;
    onCreate({ bullet: bullet.trim(), name, hex });
  };

  return (
    <Modal title="New line" onClose={onClose}>
      <form onSubmit={submit} className="space-y-4 px-5 pb-5 pt-2">
        <div className="flex items-center gap-4 rounded-xl bg-neutral-50 px-4 py-3">
          <RouteBullet label={label} hex={hex} size={48} />
          <div className="relative h-12 flex-1">
            <span className="absolute inset-x-0 top-1/2 h-1.5 -translate-y-1/2 rounded-full" style={{ background: hex }} />
            {[0.15, 0.5, 0.85].map((x) => (
              <span
                key={x}
                className="absolute top-1/2 h-3.5 w-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-neutral-900 bg-white"
                style={{ left: `${x * 100}%` }}
              />
            ))}
          </div>
        </div>

        <div className="grid grid-cols-[1fr_2fr] gap-3">
          <label className="block">
            <span className="mb-1 block text-xs font-medium text-neutral-500">Bullet</span>
            <input
              autoFocus
              value={bullet}
              maxLength={3}
              onChange={(e) => setBullet(e.target.value.toUpperCase())}
              className={`${inputClass} font-semibold uppercase`}
              placeholder="K"
            />
          </label>
          <label className="block">
            <span className="mb-1 block text-xs font-medium text-neutral-500">
              Name <span className="font-normal text-neutral-400">(optional)</span>
            </span>
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              className={inputClass}
              placeholder="e.g. Triboro Line"
            />
          </label>
        </div>

        <div>
          <span className="mb-1.5 block text-xs font-medium text-neutral-500">Color</span>
          <ColorPicker value={hex} palette={LINE_PALETTE} onChange={setHex} />
          <p className="mt-2 text-[11px] leading-snug text-neutral-400">
            Lines with the same color share one stripe where they run together, like the A, C and E.
          </p>
        </div>

        <div className="flex justify-end gap-2 pt-1">
          <button type="button" className={secondaryButton} onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className={primaryButton} disabled={!bullet.trim()}>
            <BuildIcon size={15} />
            Create and start drawing
          </button>
        </div>
      </form>
    </Modal>
  );
}

// A small yes/no dialog for things that can't be undone.
export function ConfirmDialog({ title, confirmLabel, children, onConfirm, onClose }) {
  return (
    <Modal title={title} onClose={onClose}>
      <div className="px-5 pb-5 pt-1">
        <p className="text-sm leading-relaxed text-neutral-600">{children}</p>
        <div className="mt-5 flex justify-end gap-2">
          <button type="button" className={secondaryButton} onClick={onClose}>
            Cancel
          </button>
          <button
            type="button"
            className="inline-flex items-center justify-center rounded-lg bg-red-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-red-700"
            onClick={onConfirm}
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </Modal>
  );
}

const SHORTCUTS = [
  ["V", "Select and move stations"],
  ["B", "Build the selected line"],
  ["T", "Add a transfer to the selected station"],
  ["N", "New line"],
  ["Delete", "Delete the selected station"],
  ["Esc", "Finish drawing / deselect"],
  ["⌘ Z", "Undo"],
  ["⌘ ⇧ Z", "Redo"],
  ["⌘ K", "Search stations"],
  ["?", "Show this help"],
];

const STEPS = [
  {
    icon: <BuildIcon size={18} />,
    title: "Draw a line",
    text: "Click “New line”, pick a bullet and a color, then click on the map to drop stations one after another. Click an existing station to run through it.",
  },
  {
    icon: <PointerIcon size={18} />,
    title: "Edit anything",
    text: "Click a station or a line to edit it. Drag stations to move them. Choose which lines stop where, and rename things inline.",
  },
  {
    icon: <LinkIcon size={18} />,
    title: "Connect stations",
    text: "Select a station and press T, then click a nearby station to make a free transfer between them.",
  },
];

// Getting started + keyboard shortcuts. Opens by itself on the first visit.
export function HelpDialog({ onClose }) {
  return (
    <Modal title="How to edit the map" onClose={onClose} width="max-w-2xl">
      <div className="grid gap-6 px-5 pb-5 pt-2 md:grid-cols-[1.3fr_1fr]">
        <ol className="space-y-4">
          {STEPS.map((s, i) => (
            <li key={s.title} className="flex gap-3">
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-neutral-100 text-neutral-700">
                {s.icon}
              </span>
              <div>
                <p className="text-sm font-semibold">
                  {i + 1}. {s.title}
                </p>
                <p className="mt-0.5 text-[13px] leading-relaxed text-neutral-600">{s.text}</p>
              </div>
            </li>
          ))}
          <li className="rounded-lg bg-neutral-50 px-3 py-2.5 text-[13px] leading-relaxed text-neutral-600">
            Your map saves automatically in this browser. Use the <strong>⋯</strong> menu to
            download it as a file or open one.
          </li>
        </ol>
        <div>
          <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-neutral-500">
            Shortcuts
          </p>
          <ul className="space-y-1.5">
            {SHORTCUTS.map(([key, text]) => (
              <li key={key} className="flex items-center justify-between gap-3 text-[13px] text-neutral-700">
                {text}
                <Kbd>{key}</Kbd>
              </li>
            ))}
          </ul>
        </div>
      </div>
      <div className="flex justify-end border-t border-black/5 px-5 py-3">
        <button type="button" className={primaryButton} onClick={onClose}>
          Start editing
        </button>
      </div>
    </Modal>
  );
}
