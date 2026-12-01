"use client";

import { useMemo, useState } from "react";
import RouteBullet from "./RouteBullet";
import { SearchIcon } from "./icons";
import { Kbd, panelClass } from "./ui";

// Loose matching: case, dashes, and "street"/"st" style differences ignored.
const norm = (s) =>
  s
    .toLowerCase()
    .replace(/[–—-]/g, " ")
    .replace(/\bstreet\b/g, "st")
    .replace(/\bavenue\b/g, "av")
    .replace(/[^a-z0-9 ]/g, "")
    .replace(/\s+/g, " ")
    .trim();

// Top-center station search. Enter picks the first result; ↑/↓ move.
export default function SearchBox({ ref, stops, onPick }) {
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [index, setIndex] = useState(0);

  const results = useMemo(() => {
    const q = norm(query);
    if (!q) return [];
    const scored = [];
    for (const s of stops) {
      const n = norm(s.name);
      const at = n.indexOf(q);
      if (at === -1) continue;
      scored.push({ s, score: (at === 0 ? 0 : 1) + n.length / 100 });
    }
    return scored
      .sort((a, b) => a.score - b.score)
      .slice(0, 8)
      .map((x) => x.s);
  }, [query, stops]);

  const pick = (s) => {
    onPick(s.id);
    setQuery("");
    setOpen(false);
    ref?.current?.blur();
  };

  return (
    <div className="pointer-events-auto relative w-72">
      <div className={`${panelClass} flex items-center gap-2 px-3`}>
        <SearchIcon size={15} className="text-neutral-400" />
        <input
          ref={ref}
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setIndex(0);
            setOpen(true);
          }}
          onFocus={() => setOpen(true)}
          onBlur={() => setTimeout(() => setOpen(false), 120)}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown") {
              e.preventDefault();
              setIndex((i) => Math.min(i + 1, results.length - 1));
            } else if (e.key === "ArrowUp") {
              e.preventDefault();
              setIndex((i) => Math.max(i - 1, 0));
            } else if (e.key === "Enter" && results[index]) {
              pick(results[index]);
            } else if (e.key === "Escape") {
              setQuery("");
              e.currentTarget.blur();
            }
          }}
          placeholder="Search stations"
          aria-label="Search stations"
          className="h-10 min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-neutral-400"
        />
        {!query && <Kbd>⌘K</Kbd>}
      </div>
      {open && query && (
        <ul className={`${panelClass} absolute inset-x-0 top-12 max-h-80 overflow-y-auto p-1`} role="listbox">
          {results.length === 0 && <li className="px-3 py-2 text-sm text-neutral-500">No stations match.</li>}
          {results.map((s, i) => (
            <li key={s.id} role="option" aria-selected={i === index}>
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => pick(s)}
                onMouseEnter={() => setIndex(i)}
                className={`flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left ${
                  i === index ? "bg-neutral-100" : ""
                }`}
              >
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[13px] font-medium">{s.name}</span>
                  <span className="block text-[11px] text-neutral-500">{s.borough || "Outside NYC"}</span>
                </span>
                <span className="flex shrink-0 gap-0.5">
                  {s.bullets.slice(0, 5).map((b, j) => (
                    <RouteBullet key={j} label={b.label} hex={b.hex} size={16} />
                  ))}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
