"use client";

import { useRef, useState, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import { BLANK_MAP } from "@/lib/editor";
import { readMapFile, replaceProject, savedProjectName, subscribeProject } from "@/lib/storage";

// The landing page's choices, around the two maps:
//   My map      – the user's edited copy (saved in this browser)
//   Default map – the current subway (map.json), read-only
// Resetting, starting blank, or uploading replaces My map (replaceProject
// bumps its revision, so an editor kept alive in the background reloads too).
export default function StartActions() {
  const router = useRouter();
  const fileRef = useRef(null);
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState(null);
  const savedName = useSyncExternalStore(subscribeProject, savedProjectName, () => null);

  const confirmReplace = (what) =>
    !savedName ||
    window.confirm(`${what} replaces My map (“${savedName}”). You can't undo this. Continue?`);

  const replaceAndOpen = (doc) => {
    if (!replaceProject(doc)) {
      setError("Your browser blocked saving the map.");
      return;
    }
    router.push("/map");
  };

  const open = async (file) => {
    if (!file) return;
    try {
      replaceAndOpen(await readMapFile(file));
    } catch (err) {
      setError(err.message);
    }
  };

  const card =
    "group flex w-full items-start gap-4 rounded-2xl border border-black/10 bg-white p-4 text-left shadow-sm transition-all hover:-translate-y-0.5 hover:shadow-md dark:border-white/10 dark:bg-neutral-900";
  const small =
    "flex w-full items-center justify-center gap-2 rounded-xl border border-black/10 bg-white px-3 py-2.5 text-sm font-medium text-neutral-700 transition-colors hover:bg-neutral-50 disabled:pointer-events-none disabled:opacity-40 dark:border-white/10 dark:bg-neutral-900 dark:text-neutral-200 dark:hover:bg-neutral-800";

  return (
    <div className="space-y-3">
      <button
        type="button"
        onClick={() => router.push("/map")}
        className={`${card} border-neutral-900 ring-1 ring-neutral-900 dark:border-white dark:ring-white`}
      >
        <Glyph>✎</Glyph>
        <span>
          <span className="block font-semibold">{savedName ? "Continue editing My map" : "Start editing My map"}</span>
          <span className="block text-sm text-neutral-500">
            {savedName
              ? `“${savedName}”, saved in this browser`
              : "Begins as a copy of the default map. Your changes save automatically."}
          </span>
        </span>
      </button>

      <button type="button" className={card} onClick={() => router.push("/map/default")}>
        <Glyph>
          <span className="flex gap-0.5">
            <i className="h-2 w-2 rounded-full bg-[#EE352E]" />
            <i className="h-2 w-2 rounded-full bg-[#0039A6]" />
            <i className="h-2 w-2 rounded-full bg-[#FCCC0A]" />
          </span>
        </Glyph>
        <span>
          <span className="block font-semibold">View the default map</span>
          <span className="block text-sm text-neutral-500">
            The current subway as it runs today. Never changes; preview proposed lines on it.
          </span>
        </span>
      </button>

      <div className="grid gap-2 pt-2 sm:grid-cols-3">
        <button
          type="button"
          className={small}
          disabled={!savedName}
          title={savedName ? "Throw away your edits and start My map again from the default map" : "My map has no edits yet"}
          onClick={() => {
            if (!confirmReplace("Resetting")) return;
            replaceProject(null);
            setError(null);
            setNotice("My map was reset to the default map.");
          }}
        >
          ↺ Reset My map
        </button>
        <button
          type="button"
          className={small}
          onClick={() => confirmReplace("A blank map") && replaceAndOpen({ ...BLANK_MAP, name: "My map" })}
        >
          ＋ Blank map
        </button>
        <button
          type="button"
          className={small}
          onClick={() => {
            setError(null);
            if (confirmReplace("Uploading a file")) fileRef.current?.click();
          }}
        >
          ↑ Upload file
        </button>
      </div>

      {notice && !error && (
        <p role="status" className="rounded-xl bg-emerald-50 px-4 py-3 text-sm text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200">
          {notice}
        </p>
      )}
      {error && (
        <p role="alert" className="rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700 dark:bg-red-950 dark:text-red-300">
          {error}
        </p>
      )}

      <input
        ref={fileRef}
        type="file"
        accept=".json,application/json"
        className="hidden"
        onChange={(e) => {
          open(e.target.files?.[0]);
          e.target.value = "";
        }}
      />
    </div>
  );
}

function Glyph({ children }) {
  return (
    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-neutral-100 text-lg text-neutral-700 dark:bg-neutral-800 dark:text-neutral-200">
      {children}
    </span>
  );
}
