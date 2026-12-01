"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  BackIcon,
  CopyIcon,
  DownloadIcon,
  FileIcon,
  HelpIcon,
  MoreIcon,
  RedoIcon,
  ResetIcon,
  UndoIcon,
  UploadIcon,
} from "./icons";
import { IconButton, panelClass } from "./ui";

// Top-left: tabs to switch between the default map and My map, back home,
// the map's name (editable on My map), counts and save state, undo/redo, and
// the menu.
export default function Header({
  readOnly,
  name,
  stats,
  saveState,
  undoLabel,
  redoLabel,
  onRename,
  onSeal,
  onUndo,
  onRedo,
  onHelp,
  onDownload,
  onOpenFile,
  onResetCurrent,
  onBlank,
  onEditCopy,
}) {
  const [menu, setMenu] = useState(false);
  const menuRef = useRef(null);

  useEffect(() => {
    if (!menu) return;
    const close = (e) => {
      if (!menuRef.current?.contains(e.target)) setMenu(false);
    };
    const esc = (e) => e.key === "Escape" && setMenu(false);
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", esc);
    };
  }, [menu]);

  const item = (Icon, label, action, hint) => (
    <button
      type="button"
      role="menuitem"
      onClick={() => {
        setMenu(false);
        action();
      }}
      className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-sm text-neutral-700 hover:bg-neutral-100"
    >
      <Icon size={15} className="text-neutral-500" />
      <span className="flex-1">{label}</span>
      {hint && <span className="text-[11px] text-neutral-400">{hint}</span>}
    </button>
  );

  const tab = (href, label, on) => (
    <Link
      href={href}
      aria-current={on ? "page" : undefined}
      className={`flex-1 rounded-md px-2 py-1 text-center text-xs font-medium transition-colors ${
        on ? "bg-white text-neutral-900 shadow-sm" : "text-neutral-500 hover:text-neutral-800"
      }`}
    >
      {label}
    </Link>
  );

  return (
    <div className={`${panelClass} pointer-events-auto w-72 px-2 py-1.5`}>
      <nav aria-label="Maps" className="mb-1 flex rounded-lg bg-neutral-100 p-0.5">
        {tab("/map/default", "Default map", readOnly)}
        {tab("/map", "My map", !readOnly)}
      </nav>
      <div className="flex items-center gap-1">
        <Link
          href="/"
          title="Home"
          aria-label="Home"
          className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-neutral-500 hover:bg-neutral-100 hover:text-neutral-900"
        >
          <BackIcon />
        </Link>
        <input
          value={name}
          readOnly={readOnly}
          title={readOnly ? "The default map can't be renamed" : undefined}
          onChange={(e) => onRename(e.target.value)}
          onBlur={(e) => {
            if (!e.target.value.trim()) onRename("Untitled map");
            onSeal();
          }}
          aria-label="Map name"
          className={`min-w-0 flex-1 rounded-md bg-transparent px-1.5 py-1 text-sm font-semibold outline-none ${
            readOnly ? "cursor-default" : "hover:bg-neutral-100 focus:bg-white focus:ring-2 focus:ring-blue-500/30"
          }`}
        />
        <IconButton label={undoLabel ? `Undo ${undoLabel}` : "Undo"} shortcut="⌘Z" onClick={onUndo} disabled={!undoLabel}>
          <UndoIcon />
        </IconButton>
        <IconButton label={redoLabel ? `Redo ${redoLabel}` : "Redo"} shortcut="⌘⇧Z" onClick={onRedo} disabled={!redoLabel}>
          <RedoIcon />
        </IconButton>
        <div ref={menuRef} className="relative">
          <IconButton label="Menu" onClick={() => setMenu((m) => !m)} aria-expanded={menu} aria-haspopup="menu">
            <MoreIcon />
          </IconButton>
          {menu && (
            <div role="menu" className={`${panelClass} absolute left-0 top-10 z-10 w-64 bg-white p-1`}>
              {readOnly ? (
                <>
                  {item(CopyIcon, "Edit a copy in My map", onEditCopy)}
                  {item(DownloadIcon, "Download map file", onDownload, ".json")}
                </>
              ) : (
                <>
                  {item(DownloadIcon, "Download map file", onDownload, ".json")}
                  {item(UploadIcon, "Open map file…", onOpenFile)}
                  <div className="my-1 h-px bg-black/5" />
                  {item(ResetIcon, "Reset to the default map", onResetCurrent)}
                  {item(FileIcon, "Start a blank map", onBlank)}
                </>
              )}
              <div className="my-1 h-px bg-black/5" />
              {item(HelpIcon, "Help & shortcuts", onHelp, "?")}
            </div>
          )}
        </div>
      </div>
      <p className="flex items-center gap-1.5 px-2 pb-0.5 text-[11px] text-neutral-500">
        {stats}
        <span className="text-neutral-300">·</span>
        {saveState === "readonly" ? (
          <span title="The default map is the current subway and never changes">Read-only</span>
        ) : (
          <span className="flex items-center gap-1" title="My map is saved in this browser">
            <span
              className={`h-1.5 w-1.5 rounded-full ${
                saveState === "error" ? "bg-red-500" : saveState === "saving" ? "bg-amber-400" : "bg-emerald-500"
              }`}
            />
            {saveState === "error" ? "Couldn't save" : saveState === "saving" ? "Saving…" : "Saved"}
          </span>
        )}
      </p>
    </div>
  );
}
