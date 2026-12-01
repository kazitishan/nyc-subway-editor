# Architecture

This document explains how **NYC Subway Editor** is put together: what each file does, how data moves from JSON on disk to colored lines on a map, and the rendering tricks that make shared track, transfers, and station dots look right. It also records the project's current limits and the gotchas worth knowing before you change anything.

> **Status (Dec 2026):** the app is an **editor** for the NYC subway map, in the spirit of [jpwright/subway](https://github.com/jpwright/subway): draw new lines, add, move and delete stations, choose which lines stop where, connect transfers, undo/redo, autosave in the browser, and download/open map files. There are **two maps**: the **default map** (the bundled `map.json`, read-only) and **My map** (the user's edited copy, saved in the browser). It can also add **proposed lines** from `proposed.json` to the map. So far the Second Avenue Subway (Q extension + new T), the Interborough Express (IBX), the Utica Avenue 4 extension, the Red Hook W extension, the Nostrand Avenue 2 extension, the Flatbush Avenue 5 extension, and the Tenth Avenue L extension have data. Only Queenslink is still empty. See [Current state and gaps](#current-state-and-gaps).

---

## Table of contents

1. [What the app does](#what-the-app-does)
2. [Tech stack](#tech-stack)
3. [Repository layout](#repository-layout)
4. [Routes and pages](#routes-and-pages)
5. [The editor](#the-editor)
6. [End-to-end data flow](#end-to-end-data-flow)
7. [The map document (`map.json`)](#the-map-document-mapjson)
8. [Supporting data](#supporting-data)
9. [`buildNetwork`: from document to drawable network](#buildnetwork-from-document-to-drawable-network)
10. [`SubwayMap`: rendering with Leaflet](#subwaymap-rendering-with-leaflet)
11. [Route bullets](#route-bullets)
12. [Styling](#styling)
13. [Build, config, and tooling](#build-config-and-tooling)
14. [Current state and gaps](#current-state-and-gaps)
15. [Gotchas and invariants](#gotchas-and-invariants)
16. [How to extend](#how-to-extend)
17. [Project history](#project-history)

---

## What the app does

- **Two maps:**
  - **Default map** (`/map/default`): the current subway from `map.json`. Read-only and never changed. Proposed lines can be switched on to preview them (not saved). **Edit a copy** copies what's on screen into My map.
  - **My map** (`/map`): the user's editable copy, saved in the browser. Until it is first saved it starts as a copy of the default map.
- A landing page (`/`) offers: **Start / Continue editing My map**, **View the default map**, and three actions on My map: **Reset My map** (back to the default map), **Blank map**, and **Upload file** (open a `.json` map downloaded earlier).
- Both maps use the same full-screen screen with floating panels (on the default map the editing controls are hidden):
  - Every line drawn in its color. Routes that share track run **side by side** as parallel lanes. A white dot at every station, sized to cover the lanes through it. **Transfer connectors** between platforms of one station complex. Faint **borough outlines**.
  - **Hover** a station: a tooltip with its name, ADA icon, and the bullets of the lines that stop there.
  - **Header** (top-left): **Default map / My map** tabs, home link, the map's name (editable on My map), station and line counts, save status (*Read-only* on the default map), undo/redo, and a menu (My map: download / open file, reset to the default map, blank map, help; default map: edit a copy, download).
  - **Lines panel** (left): every line, grouped by color, with its terminals or name, station count, and length. **New line** button. A collapsible **Proposed lines** list with an iPhone-style switch per proposal (green when on, gray when off).
  - **Inspector** (right): details of the selected station or line, editable in place (see [The editor](#the-editor)).
  - **Search** (top-center, `⌘K` or `/`): find a station and fly to it.
  - **Toolbar** (bottom-center): the three tools **Select (V)**, **Build (B)**, **Transfer (T)**, with a hint above it saying what a click will do right now. On the default map it is replaced by a "Default map · read-only" note with an **Edit a copy** button.
  - A first-visit **help dialog** (also `?`) explains the basics and lists the shortcuts.
  - Panning is fenced to NYC, and you cannot zoom out past the point where NYC fills the screen.

---

## Tech stack

| Concern | Choice | Notes |
|---|---|---|
| Framework | **Next.js 16.4.5** (App Router, Turbopack) | `cacheComponents` + `partialPrefetching` enabled. See `AGENTS.md`: this Next version differs from older docs, so check `node_modules/next/dist/docs/`. |
| UI | **React 19.3** | Plain JavaScript (`.js`), no TypeScript. |
| Map | **Leaflet 1.9.4** | Imported dynamically in the browser only. Canvas renderer. No React-Leaflet wrapper. |
| Basemap tiles | **Esri World Light Gray** (Base + Reference) | Loaded from `server.arcgisonline.com`. No API key. |
| Styling | **Tailwind CSS v4** via `@tailwindcss/turbopack` | Plus hand-written CSS for Leaflet tooltips, map cursors, and small animations in `globals.css`. |
| Fonts | **Geist** / **Geist Mono** via `next/font/google` | Exposed as CSS variables. |
| Lint | **ESLint 9** + `eslint-config-next/core-web-vitals` | Flat config. |
| Tests | None | |
| Backend / DB | None | The base data is static JSON bundled at build time. The user's map is saved in the browser's `localStorage`. |

---

## Repository layout

The git repo is `nyc-subway-editor/`. Its parent folder `subway/` only contains it.

```
nyc-subway-editor/
├── AGENTS.md              # Auto-generated by `next dev`: warns agents that this Next.js version differs from training data
├── ARCHITECTURE.md        # This file
├── README.md              # Title only
├── package.json           # Scripts + deps (next, react, react-dom, leaflet, tailwind, eslint)
├── next.config.mjs        # cacheComponents, partialPrefetching, Tailwind turbopack loader for *.css
├── jsconfig.json          # "@/*" → "./src/*" import alias
├── eslint.config.mjs      # Next core-web-vitals rules
├── public/
│   ├── 1.png … 7.png      # Official route bullet images (numbered lines)
│   ├── a.png … z.png      # Official route bullet images (lettered lines, including t.png for the proposed T)
│   ├── s.png, sir.png, ibx.png
│   └── ada.svg            # Accessibility (ADA) icon, hand-drawn 24×24 SVG
└── src/
    ├── app/
    │   ├── layout.js      # Root layout: fonts, <html>/<body>, global CSS, site metadata
    │   ├── globals.css    # Tailwind import, theme tokens, Leaflet tooltip styles, map cursors, animations
    │   ├── page.js        # "/" landing page (server) → <StartActions>
    │   └── map/
    │       ├── page.js    # "/map": My map (editable) → <Editor>
    │       └── default/
    │           └── page.js  # "/map/default": the default map, read-only → <Editor source="default">
    ├── components/
    │   ├── StartActions.js   # Landing page: My map / default map, reset / blank / upload
    │   ├── Editor.js         # The editor screen: document + history, tools, selection, panels, keyboard
    │   ├── SubwayMap.js      # Leaflet drawing, hit testing, dragging, drawing previews
    │   └── editor/
    │       ├── Header.js           # Name, counts, save state, undo/redo, file menu
    │       ├── LinesPanel.js       # Line list + proposed-line switches
    │       ├── LineInspector.js    # Selected line: bullet, name, color, strip map, build, delete
    │       ├── StationInspector.js # Selected station: name, borough, lines (stop/skip/remove), transfers, ADA, delete
    │       ├── Toolbar.js          # Select / Build / Transfer + hint pill
    │       ├── SearchBox.js        # Station search
    │       ├── Dialogs.js          # New-line, confirm, and help dialogs
    │       ├── RouteBullet.js      # <RouteBullet label hex>: official PNG or drawn circle
    │       ├── icons.js            # Inline stroke icons
    │       └── ui.js               # Panel class, buttons, Kbd, Switch, Segmented, ColorPicker
    ├── lib/
    │   ├── network.js     # buildNetwork(): map document → { stops, routes, segments, transfers }
    │   ├── editor.js      # Pure editing operations on a map document (add/move/delete stations, lines, transfers, proposals)
    │   ├── proposals.js   # applyProposals(): base map document + proposal fragments → merged document
    │   ├── storage.js     # My map in localStorage (+ revision), file open/download, normalizeDocument()
    │   ├── useHistory.js  # useHistory(): undo/redo stack of documents
    │   ├── geo.js         # Borough lookup (point in polygon), distances, nearest stop
    │   └── bullets.js     # Bullet image vs. drawn bullet, text color, HTML for tooltips, escapeHtml
    └── data/
        ├── map.json       # The current subway: colors, routes, stations, stops (~145 KB)
        ├── boroughs.json  # GeoJSON FeatureCollection of the 5 borough outlines (~164 KB)
        └── proposed.json  # Proposed lines keyed by name; each value is a map-document fragment
```

`.next/` and `node_modules/` are build output and dependencies. Both are git-ignored.

---

## Routes and pages

### `/` — [src/app/page.js](src/app/page.js) + [src/components/StartActions.js](src/components/StartActions.js)

`page.js` is a static Server Component with the title and tagline. It renders `<StartActions>`, a Client Component that:

- Reads My map's name with `useSyncExternalStore(subscribeProject, savedProjectName, () => null)`, so the server render shows the "Start" wording and the browser fills in "Continue" when a map is saved.
- **Start / Continue editing My map** → `/map`. **View the default map** → `/map/default`.
- **Reset My map** (disabled when nothing is saved) → `replaceProject(null)`: My map is deleted, so `/map` starts again from the default map. Shows a confirmation message and stays on the page.
- **Blank map** → `replaceProject(BLANK_MAP)`, then `/map`.
- **Upload file** → a hidden `<input type="file">`; `readMapFile()` parses and validates it, `replaceProject()` stores it, then `/map`. Errors (not JSON, not a map) show inline.
- These three ask `window.confirm` first when My map has something saved, because they can't be undone from here.

### `/map` and `/map/default` — [src/app/map/page.js](src/app/map/page.js), [src/app/map/default/page.js](src/app/map/default/page.js) + [src/components/Editor.js](src/components/Editor.js)

Both pages are thin Server Components. They import `map.json`, `boroughs.json`, and `proposed.json` (bundled at build time) and render `<Editor baseMap proposals boroughs />`; the default map passes `source="default"`. Both are prerendered statically.

**`Editor.js`** has two layers:
- `Editor` reads My map's **revision** with `useSyncExternalStore(subscribeProject, getRevision, () => null)`. On the server (and during hydration) that is `null`, and it renders a plain gray placeholder, which keeps `localStorage` out of the server render. In the browser it picks the starting document, `baseMap` for the default map, or `loadProject() ?? { ...baseMap, name: "My map" }` for My map, and renders `EditorScreen` with **`key` = the revision** (or `"default"`).
- `EditorScreen` is the editor itself (next section), with `readOnly` for the default map.

**Why the revision key matters.** With Cache Components, Next.js doesn't unmount a page when you navigate away: it hides it with React `<Activity>` and keeps its state (see `node_modules/next/dist/docs/01-app/02-guides/preserving-ui-state.md`). Without the key, an editor left in the background would come back with its old document in memory after My map was reset or replaced, and autosave it again. That was a real bug: "start over" seemed to carry old edits over. Now every outside replacement (`replaceProject`) writes a new revision, the hidden editor remounts from what's saved, and `saveProject(doc, revision)` refuses to write over a newer revision (that also covers a second browser tab).

Overlays use `z-[1000]` so they sit above Leaflet's panes (up to about 800); toasts use `1050` and dialogs `1100`. Panel wrappers are `pointer-events-none` with `pointer-events-auto` cards, so empty space still drags the map.

### Root layout — [src/app/layout.js](src/app/layout.js)

- Loads the Geist and Geist Mono fonts and exposes them as `--font-geist-sans` / `--font-geist-mono`.
- Sets site metadata: title "NYC Subway Editor". `/map` overrides it with "My Map · NYC Subway Editor", `/map/default` with "Default Map · NYC Subway Editor".
- `<html class="h-full antialiased">` and `<body class="min-h-full flex flex-col">` let pages use `flex-1` or `h-dvh` to fill the screen.

---

## The editor

### State (in `EditorScreen`)

| State | What it is |
|---|---|
| `doc` (via `useHistory`) | The current map document, same shape as `map.json` plus an optional `appliedProposals: [name]`. Never mutated. |
| `readOnly` (prop) | True on the default map: no tools, no dragging, no autosave, inspectors show values instead of inputs, edit shortcuts explain how to edit a copy. Proposal switches and undo/redo still work (in memory). |
| `mode` | `"select"`, `"build"`, or `"transfer"`. |
| `selection` | `{ type: "stop" \| "route", id }` or `null`. Drives the right-hand inspector. |
| `activeRouteId` | The **focused line**: highlighted on the map (others fade to 15%), and the line Build adds to. Set by selecting a line. |
| `cursor` | The station Build continues from. `null` means "the line's nearest end to the click". |
| `dialog` | `"newLine"`, `"help"`, or `null`. Help opens by itself on the first visit (`hasSeenWelcome()`). |
| `toast` | A short message, optionally with an **Undo** button. |

Undo can delete things that state still points at, so the screen never trusts these ids directly: `activeRoute`, `selectedStop`, `selectedRoute`, and `buildCursor` are looked up in the current `doc` on every render, and `effectiveMode` falls back to `"select"` when Build has no line or Transfer has no station.

### Tools and what a click does

The map reports clicks as `onMapClick({ hit, latlng })`, where `hit` is a station, a track segment, or `null` (see [Hit testing](#hit-testing-and-input)).

| Tool | Click a station | Click track | Click empty map |
|---|---|---|---|
| **Select (V)** | Select it (drag to move it) | Select that line; clicking shared track again cycles through its lines | Clear the selection |
| **Build (B)** | On the line: continue building from it. Not on the line: run the line to it (`extendRoute`) | The focused line's track only: insert a new station there (`insertOnSegment`) | New station, joined to the line (`addStop` + `extendRoute`) |
| **Transfer (T)** | Connect it to the selected station (`connectTransfer`) | — | Cancel |

Build details:
- **Where the line grows from:** `buildCursor` if set, otherwise the end of the line nearest the click (`nearestId(routeEnds(route), …)`). The map's dashed preview uses the same rule, so the preview always shows what the click will do.
- `extendRoute` appends at the end of a path, prepends at its start, or, when building from a station in the **middle** of a path, starts a **new branch** (a new path).
- Each new station becomes the cursor and is selected, so the inspector is ready for its name.
- **B** with no focused line uses the selected station's line if it has exactly one; otherwise it opens the New line dialog. Creating a line selects it and switches to Build.
- **Esc** finishes building and shows the line's inspector. **Done** in the toolbar does the same.

### Inspectors

- **Station** ([StationInspector.js](src/components/editor/StationInspector.js)): name and borough (borough is set automatically from `boroughs.json` when a station is placed or moved); **Lines**: one row per line that runs through or stops here, with a switch for *stops here / runs through* (`setStopService`) and a remove button (`removeStopFromRoute`); **Transfers**: the other platforms of its complex, each removable (`disconnectTransfer`), plus *Add a transfer*; **Wheelchair accessible**: No / Partial (with note) / Full; coordinates and **Delete**. When a line is focused, a back link returns to it.
- **Line** ([LineInspector.js](src/components/editor/LineInspector.js)): big bullet, name (placeholder shows the terminals), bullet label (≤ 3 characters), color swatches + custom color; stations · miles · branches; **Extend line / Start drawing**; a **strip map** of every path (stations it skips are hollow and gray; click one to select it); **Delete line** with an inline confirm that says how many stations only this line uses (they are deleted with it).

### Keyboard

Handled by one `keydown` listener on `window`, re-registered every render so it always sees current state. Letter keys are ignored while typing in a field.

`V` `B` `T` tools · `N` new line · `Delete`/`Backspace` delete the selected station · `Esc` blur field → finish drawing / cancel transfer → back to the line → deselect · `⌘/Ctrl Z` undo · `⌘/Ctrl ⇧ Z` or `Ctrl Y` redo · `⌘/Ctrl K` or `/` search · `?` help. Dialogs handle their own `Esc`.

### Undo/redo — [src/lib/useHistory.js](src/lib/useHistory.js)

A `useReducer` holding `{ past, present, future, key }`. `commit(doc, label, key?)` pushes the old document (up to 200 steps) and clears `future`. Because operations never mutate, each step shares most objects with the previous one, so history is cheap. Steps with the **same `key`** in a row merge into one (typing a name letter by letter is one undo step); `seal()` (called on blur) ends the run. The labels feed the undo/redo button titles and the "Undid …" toast.

### Saving — [src/lib/storage.js](src/lib/storage.js)

| Key in `localStorage` | Holds |
|---|---|
| `nyc-subway-editor/project` | **My map** (a map document). Missing = My map is still the default map. |
| `nyc-subway-editor/revision` | Changes whenever My map is replaced from outside the editor (see [Routes and pages](#routes-and-pages)). |
| `nyc-subway-editor/welcomed` | `"1"` once the help dialog was closed. |

The default map is never stored: it is always the bundled `map.json`.

- **Autosave (My map only):** 400 ms after the document changes, `saveProject(doc, revision)` writes it, unless the stored revision changed since this editor loaded. The header shows *Saving… / Saved / Couldn't save* (*Read-only* on the default map). A `pagehide` listener and the effect cleanup also flush it, so leaving (or Next.js hiding the page) right after an edit loses nothing.
- **Replace My map from outside:** `replaceProject(doc | null)` writes the document (or deletes it, which means "back to the default map"), writes a new revision, and notifies subscribers. Used by the landing page and by **Edit a copy** on the default map, which asks first in a `ConfirmDialog` when My map already has something saved.
- **Download:** `downloadMap(doc)` saves `<map-name>.json`, the document as-is.
- **Open:** My map's header menu, the landing page, or **dropping a .json file on My map**. `readMapFile` → `normalizeDocument`, which throws a readable error if the file isn't a map, and otherwise repairs it: ids become strings, references to missing stops/routes are dropped, a color given as a hex becomes a color entry, duplicate ids are skipped, and stops in no station get one. The base `map.json` passes through unchanged.
- **Reset to the default map / blank map** in My map's header menu replace the document as an ordinary, **undoable** step (and are then autosaved).

### Editing operations — [src/lib/editor.js](src/lib/editor.js)

Pure functions, `doc → new doc`. They keep the two independent lists in step: `route.paths` (track) and `stop.routes` (where it stops).

| Function | Does |
|---|---|
| `addStop(doc, {lat, lng, name?, borough?})` | New stop (id `n…`) in a new one-stop station (id `s…`). Returns `{ doc, id }`. |
| `updateStop(doc, id, patch)` | Name, borough, position, accessibility. Renaming a one-stop station renames the station too. |
| `deleteStop(doc, id)` | Removes it from paths (neighbours are joined), stations, stops. |
| `extendRoute(doc, routeId, fromId, toId)` | Grow a line (see Build above) and make it stop at `toId`. |
| `insertOnSegment(doc, a, b, id)` | Put a stop between adjacent `a`–`b` on **every** line using that track. Lines stopping at both neighbours stop at it; the rest run through (express). |
| `setStopService` / `removeStopFromRoute` | Stop vs. skip; take a station off a line. |
| `connectTransfer` / `disconnectTransfer` | Merge two stations' complexes / split a stop into its own station. |
| `addRoute` / `updateRoute` / `deleteRoute` | Lines. A color is reused if a color with that hex exists (so same-colored lines share a lane), otherwise added. `deleteRoute` also deletes the stations only that line used (`stopsOnlyOn`). |
| `addProposal` / `removeProposal` | See [proposals](#proposals-in-the-editor). |
| `describeRoute`, `routeEnds`, `linesAtStop`, `suggestBullet`, `suggestColor` | Read-only helpers for the panels. |

New ids are random (`n` + 5 base-36 chars for stops, `s…` stations, `r…` routes, `c<hex>` colors), so they can't collide with MTA-style ids or proposal ids (`T01`, `X08`, …).

---

## End-to-end data flow

```
 SERVER / BUILD                          BROWSER
 app/map/page.js                         Editor ("use client")
   map.json      ── baseMap ───────────►   loadProject() ?? baseMap  (after hydration)
   proposed.json ── proposals ─────────►         │
   boroughs.json ── boroughs ──────────►         ▼
                                           useHistory: doc ◄──── commit(op(doc)) ◄── panels, keyboard,
                                                 │                                     map clicks & drags
                                                 ├──► saveProject() (debounced) ──► localStorage
                                                 ├──► lines list, inspectors, search
                                                 └──► buildNetwork(doc)  (lib/network)
                                                         │ stops[], routes[], segments[], transfers[]
                                                         ▼
                                                 SubwayMap ── onMapClick / onStopMove ──► Editor
                                                   + mode, focusRouteId, selectedStopId,
                                                     anchorIds, previewColor
```

The rule of thumb:
- **`network.js`, `editor.js`, `proposals.js`, `geo.js` are pure data.** They know nothing about Leaflet, React, or pixels.
- **`SubwayMap.js` is presentation and raw input.** It only knows the shapes `buildNetwork` returns. It turns pointer events into "the user clicked this station / this track / here" and never edits the document itself.
- **`Editor.js` is the glue.** It holds UI state, decides what a click means for the current tool, and commits operations.

---

## The map document (`map.json`)

[src/data/map.json](src/data/map.json) is the current subway, and the starting point for editing. The editor works on documents of exactly this shape: saved projects, downloaded files, and uploaded files are all map documents. Commit `ad76c1d` merged earlier separate files into this one document.

### Top-level shape

```jsonc
{
  "name": "NYC Subway",
  "description": "Current daytime subway service.",
  "colors":   [ /* 11 */ ],
  "routes":   [ /* 26 */ ],
  "stations": [ /* 445 */ ],
  "stops":    [ /* 496 */ ]
}
```

`name` is shown (and editable) in the editor's header and used as the download file name. `description` is not shown. Documents saved by the editor may also have `appliedProposals: [name]`, the proposed lines that were added (see [Proposals in the editor](#proposals-in-the-editor)).

### `colors[]` — `{ id, hex }`

```json
{ "id": "blue", "hex": "#0039A6" }
```

The 11 colors, **in file order**: `blue, orange, lime, brown, gray, yellow, red, green, purple, shuttle, sir`.

**The array order matters.** It sets:
1. The **left-to-right order of lanes** on shared track. A segment's colors are sorted by their index in this array (see [Segments](#segments)).
2. The **order of the Lines panel** (lines are grouped by color).

### `routes[]` — `{ id, bullet, name?, color, paths }`

```json
{ "id": "A",  "bullet": "A", "color": "blue", "paths": [["A02", "A03", ...], ["A61", "H01", ...]] }
{ "id": "GS", "bullet": "S", "name": "42 St Shuttle", "color": "shuttle", "paths": [["902", "901"]] }
```

| Field | Meaning |
|---|---|
| `id` | Unique route key. Stops refer to it in `stop.routes`. Usually the same as the bullet; the shuttles use `GS`, `FS`, `H`; Staten Island uses `SIR`. |
| `bullet` | Display label, and the image file name (`bullet.toLowerCase() + ".png"`). The three shuttles all use `S`. |
| `name` | Optional long name. Only shuttles and SIR have one. Not shown anywhere yet. |
| `color` | A `colors[].id`. |
| `paths` | One or more **ordered lists of stop ids** along the track. Each consecutive pair becomes a track segment. Use more than one path for branches. |

The routes: `1 2 3 4 5 6 7 A C E B D F J Z M G L N Q R W GS FS H SIR`. Only **A** has two paths: the trunk to Ozone Park–Lefferts Blvd, and a branch from Rockaway Blvd (`A61`) to Far Rockaway (`H01…H11`).

Paths describe **track**: a route's path lists every station its track passes, including ones it runs **express** through (the 2 and 3's path includes every 1 local stop on Broadway). Whether it **stops** is decided by `stop.routes`. The editor shows this as *stops here / runs through* per line.

### `stations[]` — `{ id, name, stops }`

```json
{ "id": "611", "name": "Times Sq-42 St / 42 St-Port Authority Bus Terminal", "stops": ["R16", "A27", "127", "725", "902"] }
```

A **station** groups stops that are **connected in-system** (free transfer). Every stop belongs to exactly one station.

- 445 stations. **35** have 2 or more stops; the largest is Times Sq with 5.
- Ids look like MTA identifiers: single-platform stations use plain station numbers (`"1"`, `"2"`, …), and multi-platform complexes use complex numbers (`"601"`, `"611"`, …).
- `station.name` is not shown in the UI. The UI uses the **stop** name.

### `stops[]` — `{ id, name, borough, lat, lng, routes, accessibility, accessibilityNote? }`

```json
{ "id": "R15", "name": "49 St", "borough": "Manhattan", "lat": 40.759901, "lng": -73.984139,
  "routes": ["N", "R", "W"], "accessibility": "partial", "accessibilityNote": "Uptown only" }
```

A **stop** is one platform group (one GTFS parent stop). It is the unit that gets a dot on the map.

| Field | Meaning |
|---|---|
| `id` | GTFS-style stop id (`R01`, `A27`, `127`, `902`, …). Must be unique. Referenced by `routes[].paths` and `stations[].stops`. |
| `name` | Display name. Several stops can share a name, e.g. the four "Canal St" platforms. |
| `borough` | `Manhattan`, `Brooklyn`, `Queens`, `The Bronx`, `Staten Island`, or `""` outside NYC. Shown in the station inspector and search; set automatically for stations placed or moved in the editor. |
| `lat`, `lng` | WGS84 coordinates. |
| `routes` | Route ids that **stop here**. Drives the bullets in the tooltip, search, and inspectors. This list is **separate from `paths`** (see [Gotchas](#gotchas-and-invariants)). |
| `accessibility` | `"full"` (166 stops), `"partial"` (8), or `"none"` (322). |
| `accessibilityNote` | Only on partial stops, e.g. `"Uptown only"`, `"Manhattan-bound only"`. |

Counts by borough: Brooklyn 169, Manhattan 153, Queens 83, The Bronx 70, Staten Island 21. Total 496.

### Integrity of the current data (checked)

- Every stop id in a route path exists in `stops`.
- Every stop belongs to a station.
- Every id in `stop.routes` is a real route.
- Three pairs of stops share exact coordinates: `A12`/`D13`, `A32`/`D20`, `R09`/`718`. `buildNetwork` skips zero-length transfer links for them.

---

## Supporting data

### `boroughs.json`

A GeoJSON `FeatureCollection` with 5 `MultiPolygon` features. Each has `properties: { name, code }`, where `code` is the NYC borough code `1`–`5`. Commit `b391024` notes the source as simplified NYC Open Data. It has two uses:
1. Drawing the faint outlines.
2. Computing the **pan fence**: the outlines' bounding box, padded 15%.

3. **Borough lookup:** `makeBoroughLocator` in [src/lib/geo.js](src/lib/geo.js) does point-in-polygon on these shapes to name the borough of a station placed or dragged in the editor.

Note: the feature is named `"Bronx"`, but stops use `"The Bronx"`. `makeBoroughLocator` maps one to the other.

### `proposed.json` and `applyProposals`

[src/data/proposed.json](src/data/proposed.json) is an **object keyed by proposed line name**. The key is the label shown in the Lines panel's *Proposed lines* list. Each value is a **fragment of a map document** that [src/lib/proposals.js](src/lib/proposals.js) merges into the document when its switch is turned on. Because the result has exactly the `map.json` shape, nothing downstream needs special cases for proposals.

```jsonc
{
  "Second Avenue Subway": {
    "colors":   [{ "id": "teal", "hex": "#00ADD0" }],
    "routes":   [
      { "id": "Q", "paths": [["T01", ..., "T06", "Q05"]] },                        // existing id → extends the Q
      { "id": "T", "bullet": "T", "color": "teal", "paths": [["T01", ..., "T16"]] } // new id → new route
    ],
    "stops":    [{ "id": "T01", "name": "125 St & Broadway", "borough": "Manhattan",
                   "lat": 40.8158, "lng": -73.9584, "accessibility": "full" }, ...],
    "stations": [{ "id": "610", "stops": ["T08"] }, ...]                               // join existing complexes
  },
  "Interborough Express (IBX)": { /* same shape: pink IBX route, stops X01–X18 */ },
  "Utica Avenue Extension": { /* extends route 4 from 250, stops U01–U07 */ },
  "Redhook Extension":      { /* extends route W from R27, stops W01–W03 */ },
  "Nostrand Avenue Extension": { /* extends route 2 from 247, stops V01–V06 */ },
  "Flatbush Avenue Extension": { /* extends route 5 from 247, stops K01–K04 */ },
  "Tenth Avenue Extension": { /* extends route L from 123 (72 St), infills the 7 at Y04, stops Y02–Y06 */ },
  "Queenslink": {}
}
```

**Merge rules** (`applyProposals(base, proposals[])`). Every field is optional, and `{}` changes nothing.

| Field | Rule |
|---|---|
| `colors` | Appended after the base colors, skipping ids that already exist. Appending puts new colors **last** in lane order and in the Lines panel. |
| `routes` | **New id** → added as a new route. **Existing id** → its `paths` are **added** to that route. This is how a proposal extends an existing line. |
| `routes[].infill` | `[[a, ...newStops, b]]`: inserts `newStops` between `a` and `b` wherever those two are **adjacent** in one of the route's paths, in either direction (reversed if the path runs `b → a`). The old direct `a–b` segment disappears. If `a` and `b` aren't adjacent anywhere, nothing happens, silently. The inserted stops get the route's bullet (service rule). Tenth Avenue uses this to add a 7 stop at 42 St between Times Sq and Hudson Yards. |
| `stops` | New stops only (an existing id is skipped). **No `routes` field**: see the service rule below. `accessibility` defaults to `"none"`. |
| `stations` | **Existing id** → the listed stops join that station, which creates in-system transfers and connectors. **New id** → a new station. Listing a stop that **already belongs to another station** merges that whole station in (its id disappears), so two existing stations can be joined into one complex. The IBX uses this at Livonia Av. |
| Service rule | Every stop on a proposal route's paths gets that route id added to its `routes`. Proposal paths must therefore list **only the stops the route serves**. This is also how existing stops pick up new bullets (e.g. 72, 86 and 96 St gain the T). |
| `sameAs` (on a stop) | After all proposals are applied, a stop with `"sameAs": "<id>"` is **merged into that stop if it exists**. Its routes are added to the target stop, every path that uses it is rewritten to use the target id, and the stop is removed. The result is one dot serving both lines, not two linked dots. If the target isn't on the map (its proposal is off), the stop stays as it is. Flatbush's Kings Plaza (`K04`) uses `sameAs: "U07"` (Utica's Kings Plaza). Chains (A → B → C) are not resolved. |
| Missing stop ids | After all proposals are applied, station stop ids that don't exist are dropped, and stations left empty are removed. This lets a proposal declare a **transfer to another proposal's stop**: it only appears when both are checked, and it works in either file order. The Utica extension uses this for the IBX. |
| Leftover stops | Any new stop not placed in a station gets a single-stop station of its own (id = stop id). |

The base document is **never mutated**: routes, stations and stops are shallow-copied with fresh `paths`, `stops` and `routes` arrays. With no proposals it returns `base` itself.

Ordering details:
- Within a proposal, list routes in the order their **bullets should appear** on new stops. The SAS lists `Q` before `T`, so new stops show "Q T".
- Proposal paths are processed **after** all base routes, so base segments keep their direction (see [Segments](#segments)). Proposal paths should run in the same direction as base routes on shared track to avoid flipping lane sides. The SAS paths run north → south like the Q.

**Second Avenue Subway data:**
- 16 new stops, `T01`–`T16`, numbered north to south. The `T` prefix is not used by any base stop id. Names and coordinates come from the user-supplied table; the `*` markers on the three western 125 St stations were dropped.
- The T **reuses the existing Q stops** `Q05` (96 St), `Q04` (86 St), and `Q03` (72 St) instead of duplicating them. It skips 63 St–Lexington Av, going straight from 72 St to 55 St.
- **Q extension:** `T01 → T06 → Q05`, along 125 St then down 2 Av.
- **Transfers** come from joining existing stations: 125 St/Broadway → `306` (1), St. Nicholas Av → `153` (A B C D), Lenox Av → `439` (2 3), Lexington Av → `392` (4 5 6), 55 St → `612` (E F at Lexington Av/53 St, 6 at 51 St), 42 St → `610` (Grand Central: 4 5 6 7 S), 14 St → `118` (L at 3 Av), Houston St → `232` (F at 2 Av), Grand St → `231` (B D). The LIRR transfer at Grand Central Madison is not modeled because the map has no rail lines.
- `accessibility: "full"` on every new stop is an **assumption**: the source table had no accessibility column, and new stations are built to ADA standards.
- With SAS enabled: 452 stations, 512 stops, 521 segments, 57 transfer links (vs. 445 / 496 / 505 / 48).

**Interborough Express (IBX) data:**
- A new route `IBX` (bullet `IBX` → `public/ibx.png`, long name "Interborough Express"). Its color is a new `pink` (`#FE26B5`), sampled from the bullet image. It is appended after `teal`, so it is listed last in the Lines panel.
- 18 new stops, `X01`–`X18`, in path order from Brooklyn Army Terminal to Roosevelt Av. Names and coordinates come from the user-supplied table. **Boroughs** were computed by point-in-polygon against `boroughs.json`: X01–X13 are Brooklyn, X14–X18 (Myrtle Av onward) are Queens. The IBX shares no track with existing routes, so all 17 of its segments are new single-lane segments.
- **Transfers** (station joined → trains):

  | IBX stop | Joins station | Trains |
  |---|---|---|
  | 4th Av | `35` (59 St) | N R |
  | 8th Av | `71` (8 Av) | N |
  | New Utrecht Av | `615` (62 St / New Utrecht Av) | D N |
  | McDonald Av | `246` (Avenue I) | F |
  | East 16th St | `48` (Avenue H) | Q |
  | Flatbush Av–Nostrand Av | `359` (Flatbush Av-Brooklyn College) | 2 5 |
  | Linden Blvd | `136` (New Lots Av, L) | L |
  | Livonia Av | `135` (Livonia Av) **+ merges `349`** (Junius St) | L 3 |
  | Atlantic Av | `621` (Broadway Junction) | A C J Z L |
  | Wilson Av | `130` (Wilson Av) | L |
  | Myrtle Av | `109` (Fresh Pond Rd) | M |
  | Roosevelt Av | `616` (Jackson Hts-Roosevelt Av / 74 St-Broadway) | E F M R 7 |

- Judgment calls: the table names no station for the **F** at McDonald Av or the **M** at Myrtle Av. The nearest stops were used: Avenue I (~0.1 km away) and Fresh Pond Rd (~0.7 km away, so its connector is drawn noticeably long). **LIRR** transfers (East New York) are not modeled. `accessibility: "full"` is the same assumption as for SAS.
- Livonia Av and Junius St are separate stations in `map.json`. Listing `254` (Junius St) under station `135` merges them, so with the IBX on they form one L / 3 / IBX complex.
- With IBX enabled: 450 stations, 514 stops, 522 segments, 61 transfer links. With SAS and IBX both on: 457 / 530 / 538 / 70.

**Utica Avenue Extension data (4 train):**
- **No new route or color.** It adds a second path to the existing route `4`: `250 → U01 → … → U07`. `250` is Crown Hts–Utica Av, where the 4 ends today (shared with the 3, so that transfer already exists). The path continues the 4's north → south direction. The legend doesn't change, because the 4 is already in the green row.
- 7 new stops, `U01`–`U07`, from Rutland Rd–Winthrop St to Kings Plaza, all in Brooklyn (checked against `boroughs.json`). Names and coordinates come from the user-supplied table. `accessibility: "full"` is the same assumption as above.
- **Cross-proposal transfer:** a new station `U04` ("Kings Highway–Av H / Utica Av") lists `U04` and the IBX's `X08` (Utica Av, ~0.5 km away). With only Utica on, `X08` is dropped, so U04 has no transfers. With the IBX on too, the two stops are linked and each popup lists the other's train.
- Counts: Utica alone gives 452 stations, 503 stops, 512 segments, 48 transfer links. IBX + Utica gives 456 / 521 / 529 / 62. All three proposals give 463 / 537 / 545 / 71.

**Redhook Extension data (W train):**
- **No new route or color.** It adds a second path to the existing route `W`: `R27 → W01 → W02 → W03`. `R27` is Whitehall St–South Ferry, the W's current southern terminal, continuing the W's north → south direction.
- 3 new stops, all in Brooklyn (checked against `boroughs.json`): `W01` Columbia St, `W02` Atlantic Basin, `W03` Red Hook. Names and coordinates come from the user-supplied table. `accessibility: "full"` is the same assumption as above. No `stations` entries: none of the new stops has a transfer, so each gets its own station.
- The R and 1 transfers listed at Whitehall St–South Ferry already exist in the base map: station `635` holds `R27` (R W) and `142` (South Ferry, 1). Nothing needed adding.
- The extension is a single yellow lane (the W alone). It shares no track with other routes.
- Counts: Red Hook alone gives 448 stations, 499 stops, 508 segments, 48 transfer links. All four populated proposals give 466 / 540 / 548 / 71.

**Nostrand Avenue Extension data (2 train):**
- **No new route or color.** It adds a second path to the existing route `2`: `247 → V01 → … → V06`. `247` is Flatbush Av–Brooklyn College, the 2's current southern terminal, continuing the 2's north → south direction.
- 6 new stops, all in Brooklyn (checked against `boroughs.json`): `V01` Avenue J, `V02` Avenue M, `V03` Avenue P, `V04` Avenue U, `V05` Avenue X, `V06` Manhattan Beach. Names and coordinates come from the user-supplied table. `accessibility: "full"` is the same assumption as above. The `V` prefix is used because base stop ids already use `N`.
- **No `stations` entries needed.** The 5 already stops at `247`. The IBX transfer (Flatbush Av–Nostrand Av) comes from the IBX proposal, which joins `X07` to station `359` (the station holding `247`). So it appears automatically whenever the IBX is also checked.
- The extension is a single red lane (the 2 alone). It shares no track with other routes.
- Counts: Nostrand alone gives 451 stations, 502 stops, 511 segments, 48 transfer links. All five populated proposals give 472 / 546 / 554 / 71.

**Flatbush Avenue Extension data (5 train):**
- **No new route or color.** It adds a second path to the existing route `5`: `247 → K01 → … → K04`. `247` is Flatbush Av–Brooklyn College, the 5's current southern terminal, which it shares with the 2. From there the 5 runs southeast along Flatbush Av, while the Nostrand extension takes the 2 south along Nostrand Av. The two branches share no new track.
- 4 new stops, all in Brooklyn (checked against `boroughs.json`): `K01` Avenue J, `K02` Flatlands Av, `K03` Avenue R, `K04` Kings Plaza. Names and coordinates come from the user-supplied table. `accessibility: "full"` is the same assumption as above. `K01` Avenue J is a different stop from Nostrand's `V01` Avenue J, about 0.4 km away.
- **Transfers:** the 2 at `247` already exists. The IBX transfer comes from the IBX proposal (`X07` joins station `359`), like Nostrand.
- **Kings Plaza is shared with the Utica extension.** `K04` has `"sameAs": "U07"`. With only Flatbush on, `K04` is the 5's terminal. With Utica also on, `K04` is merged into `U07`: there is a single Kings Plaza dot with bullets **4 5**, the 5's path becomes `… K03 → U07`, and both lines' track runs into the same dot. There is no `stations` entry: the two lines share one stop, so no transfer is needed. (The coordinates were already identical; earlier versions linked two overlapping dots as a transfer instead.)
- Counts: Flatbush alone gives 449 stations, 500 stops, 509 segments, 48 transfer links. Utica + Flatbush gives 455 / 506 / 516 / 48. All six populated proposals give 475 / 549 / 558 / 71.

**Tenth Avenue Extension data (L train, plus a new 7 stop):**
- **No new route or color.** It adds a second path to the existing route `L`: `123 → Y06 → … → Y02 → L01`. `123` is 72 St on the 1/2/3, the new terminal. `L01` is 8 Av, the L's current western terminal. The path is written **into** `L01`, matching the L's existing direction (8 Av → Canarsie). With the extension on, 72 St shows bullets **1 2 3 L**.
- 5 new stops, all in Manhattan (checked against `boroughs.json`): `Y02` 23 St, `Y03` 34 St, `Y04` 42 St, `Y05` 50 St, `Y06` 57 St. Coordinates are user-supplied. The names were normalized to the map's MTA style ("23 St", not "23 street"). `accessibility: "full"` is the same assumption as above. There is no `Y01`: a 10 Av/14 St stop was removed at the user's request, so the extension runs straight from 23 St into 8 Av.
- **34 St → 7:** `Y03` joins station `471` (34 St–Hudson Yards, `726`), so the two are linked as a transfer.
- **42 St → 7:** the 7 has no stop there today; it runs straight from `725` (Times Sq) to `726` (Hudson Yards). The proposal's `7` entry uses `"infill": [["725", "Y04", "726"]]`, so with the extension on the 7 path becomes `… 725 → Y04 → 726`. `Y04` is a **single stop served by both the 7 and the L** (bullets "7 L"), consistent with how Kings Plaza is handled. This is a modeling choice: the user asked for a new 7 station with a transfer, and gave no separate 7 coordinates. A separate 7 stop linked as a transfer would also work (new stop + infill it + a `stations` entry).
- The `7` route entry is listed before `L`, so `Y04`'s bullets read "7 L".
- Counts: Tenth Avenue alone gives 449 stations, 501 stops, 512 segments, 49 transfer links. All seven populated proposals give 479 / 554 / 565 / 72.

### Proposals in the editor

Proposals are merged **into the edited document** (not overlaid on top), so their stations and lines can be edited like any other. The switch for each proposal is on when its name is in `doc.appliedProposals`.

- **On:** `addProposal(doc, name, proposals)` = `applyProposals(doc, [proposal, { stations: cross }])`, then records the name. `cross` re-sends station entries of already-added proposals that point at this proposal's stops: they were dropped when the earlier proposal was added (the stops didn't exist yet). So cross-proposal transfers appear whichever order proposals are switched on, and `sameAs` stops (Kings Plaza) merge in either order.
- **Off:** `removeProposal(doc, name, proposals)` undoes it while keeping later edits where it can: it deletes the proposal's stops and any new route (a proposal route with a `bullet`), cuts the paths it added (rejoining the two stations an `infill` had separated, e.g. Times Sq–Hudson Yards on the 7), removes its lines' bullets from existing stations they no longer run through (72 St loses the L), splits stations it had joined (Junius St from Livonia Av), and drops its colors if unused. If another added proposal's stop was merged into one of its stops via `sameAs`, that stop is kept and turned back into the other proposal's stop (removing Utica while Flatbush is on leaves the 5 at Kings Plaza).
- Both are ordinary undoable steps. Turning on a proposal flies the map to its stations.
- Checked against the data: for every populated proposal, *on* gives the same result as the old toggle (`applyProposals(base, [p])`), and *on* then *off* gives back `map.json`. All seven on, in either order, gives 479 stations / 554 stops / 565 segments / 72 transfer links.

### `public/` images

- **Bullets:** the official MTA bullets, one PNG per label, lowercase (`/a.png`, `/sir.png`, `/ibx.png`). They are used only while a line keeps its official color; see [Route bullets](#route-bullets). The images are 38–395 KB each; `c`, `d`, `f`, and `m` are much larger than the rest.
- **`ada.svg`:** a blue rounded square with a white wheelchair symbol. Used in tooltips.

---

## `buildNetwork`: from document to drawable network

[src/lib/network.js](src/lib/network.js). A pure function with no side effects outside its own objects. The editor calls it on every document change (it takes a few milliseconds for the full map).

```js
buildNetwork(map) → { stops, routes, segments, transfers }
```

### Lookup tables

| Map | Key → value |
|---|---|
| `colorHex` | color id → hex |
| `colorRank` | color id → index in `map.colors` (lane order) |
| `routeById` | route id → `{ id, bullet, hex }` (also returned as `routes`) |
| `stationOf` | stop id → the station object that contains it |
| `onTrack` | stop id → ids of routes whose paths pass through it |

### Stops

Each raw stop becomes:

```js
{
  id, name, borough, lat, lng,
  bullets: [{ label: "N", hex: "#FCCC0A" }, …], // stop.routes → bullet label + line color (GS/FS/H → "S")
  lines: ["N", "Q", "R", "W"],                 // routes that stop here OR run through here
  accessibility: "full" | "partial" | null,     // "none" is normalized to null
  accessibilityNote: string | null,
  transfers: [{ name, bullets }],               // added by addStopTransfers()
}
```

`lines` is what the map uses to decide which stations belong to the focused line.

### Per-stop transfers: `addStopTransfers` (lines 64–79)

For every stop, it looks at the **other stops in the same station** and works out which **new** bullets you can reach:

1. Start a `seen` set with the labels of the stop's own bullets.
2. For each other stop in the station (in `station.stops` order), keep only the bullets not yet seen, and add them to `seen`.
3. Group the remaining bullets by the **other stop's name**.

So at Times Sq on the 1/2/3 platform you get:
```js
[{ name: "Times Sq-42 St", bullets: ["N","Q","R","W","7","S"] },
 { name: "42 St-Port Authority Bus Terminal", bullets: ["A","C","E"] }]
```
A bullet is listed only once, under the first platform that offers it. Platforms that add no new bullets are left out.

This function **mutates** the stop objects to add `transfers`. That is safe because the stop objects were just created above.

### Segments

A segment is **one stretch of track between two adjacent stops**, shared by every route that runs over it.

1. For every route, every path, and every consecutive pair `(from, to)`, build the key `min|max` (string comparison), so A→B and B→A are the same segment.
2. The **first path to create a segment fixes its `from`/`to` direction.** This matters because lane offsets are computed relative to the segment's direction. A fixed direction keeps a color on the same side of the bundle no matter which route is drawn.
3. Collect the **color ids** seen on the segment, and the **route ids** (`routes`, used for hit testing and focus). This means **routes of the same color share one lane**: N, Q, R, and W on the same track are a single yellow line. A segment with orange and blue gets two lanes.
4. Sort each segment's colors by `colorRank` and turn them into hex codes.

Output:
```js
{ from: "R16", to: "R17", routes: ["N", "Q", "R", "W"], colors: ["#FCCC0A"] }
{ from: "213", to: "214", routes: ["2", "5"], colors: ["#EE352E", "#00933C"] }   // red (2) + green (5) share track in the Bronx
```

With the current data this produces **505 segments**. No segment carries more than **3** colors.

Pairs where either stop id is missing are silently skipped.

### Transfer links: `buildTransferLinks`

For every station with 2 or more stops, it draws connectors between the platforms. Joining every platform to the first one would look like a star. Instead it builds a **minimum spanning tree** with Prim's algorithm, measuring distance as squared Euclidean distance in raw lat/lng. That is good enough at city scale. The result is a tidy chain of links.

- Output: an array of `[stopIdA, stopIdB]` pairs.
- Links of zero length (stops at identical coordinates) are not emitted. The stops are still added to the tree.
- Cost is O(n³) per station, which is trivial for n ≤ 5.
- With the current data this produces **48 transfer links** across the 35 multi-stop stations.

---

## `SubwayMap`: rendering with Leaflet

[src/components/SubwayMap.js](src/components/SubwayMap.js). A Client Component that renders one `<div>` and does everything else imperatively with Leaflet.

### Props

| Prop | Use |
|---|---|
| `network` | `buildNetwork` output. |
| `boroughs` | Outlines and the pan fence. |
| `mode` | `"select"` / `"build"` / `"transfer"`: which hits count, cursor, preview, and whether double-click zooms (only in select; while drawing it would place two stations). |
| `focusRouteId` | The focused line. Everything else is faded (`DIM = 0.15`) and drawn first, so the focused line stays on top. |
| `selectedStopId` | Gets a blue ring. |
| `anchorIds` | Build: where the line can grow from (the cursor, or the line's ends). One anchor also gets a dashed ring in the line color. |
| `previewColor` | The focused line's color, for the preview. |
| `onMapClick({ hit, latlng })`, `onStopMove(id, lat, lng)` | Events back to the editor. |
| `ref` | React 19 ref-as-prop. `useImperativeHandle` exposes `flyTo(lat, lng)` and `fitPoints([[lat, lng], …])` (padded for the side panels on wide screens). |

### Lifecycle

```
mount
 ├─ effect 1 — create the map            deps: [boroughs, initialStops]  (runs once in practice)
 │    import("leaflet")                  // dynamic: Leaflet touches `window` on import
 │     └─ L.map, view limits, tiles, borough outlines, network canvas renderer,
 │        "editorUi" pane (z 450) + its own canvas for rings/preview,
 │        map + window event listeners
 │     └─ engineRef.current = E; setReady(true)
 │    cleanup: cancelled = true; remove window listeners; map.remove()
 │
 ├─ effect 2 — draw the network          deps: [ready, network, focusRouteId]
 │    L.layerGroup() ← lanes, transfer connectors, station dots; E.net = lookup tables
 │    redraw(E)
 │    cleanup: layerGroup.remove()
 │
 ├─ effect 3 — tool changed              deps: [ready, mode]       clear preview + hover, double-click zoom on/off
 └─ effect 4 — rings and cursor          deps: [ready, network, mode, selectedStopId, anchorIds, previewColor, focusRouteId]
```

- The drawing engine `E` lives in a **ref**, not state, because event handlers mutate it (the React Compiler lint rule `react-hooks/immutability` rejects mutating state). `ready` is the state flag that re-runs the effects once it exists.
- Event handlers are registered once, so they read the latest props from `live`, a ref updated in a `useLayoutEffect` on every render.
- Every edit gives a new `network`; effect 2 replaces the layer group. The map, tiles, and **the user's pan and zoom are kept**. The **initial view** fits the stations of the first render (`useState(network.stops)`), or the boroughs for an empty map.

### Map setup (effect 1)

| Setting | Why |
|---|---|
| `panBounds = geoJSON(boroughs).getBounds().pad(0.15)` | The NYC bounding box plus 15% on each side. |
| `maxBounds: panBounds`, `maxBoundsViscosity: 1` | Panning stops hard at the fence. |
| `zoomSnap: 0.25` | Quarter-step zooms, so the zoom-out limit can fit NYC closely. |
| `setMinZoom(getBoundsZoom(panBounds))`, recomputed on `resize` | You cannot zoom out past the point where the fenced area fills the viewport. |
| `zoomControl: false` + `L.control.zoom({ position: "bottomright" })` | Zoom buttons out of the panels' way. |
| `preferCanvas: true`, `maxZoom: 18` | Canvas rendering; zoom allowed beyond native tiles. |
| Esri tile layers with `maxNativeZoom: 16` | Light-gray base, plus a separate label layer on top. |

`fitBounds` is called **before** any vector layers are added, because canvas layers need the map to have a view first.

### Layer stack (bottom to top)

1. **Tiles:** Esri base, then Esri labels.
2. **Borough outlines:** `#525252`, 1.5 px, 70% opacity. Added in effect 1, so they sit under the network.
3. **Track lanes:** one `L.polyline` per segment per color. With a focused line, faded lanes first, then the focused line's lanes.
4. **Transfer connectors:** dark `#1a1a1a` outline with a white core (35% opacity while a line is focused).
5. **Station dots:** white `circleMarker`s; faded when not on the focused line; gray outline for a station on no line.
6. **Editor UI pane** (`editorUi`, z-index 450, own canvas): selection ring (blue), hover ring, build anchor ring (dashed, line color), dashed preview line, hollow "ghost" station.
7. **Tooltip** (Leaflet's tooltip pane): one tooltip, opened by the editor on hover.

**No layer is interactive.** Leaflet's own layer events are not used; the map does its own hit testing.

### Hit testing and input

- `stopPoint(E, id)` caches each station's layer-pixel position; the cache is cleared on `zoomend`, `moveend`, `viewreset`, and when a station moves.
- `hitTest(E, point, segments)` returns the nearest station within `max(radius + 4, 9)` px. Otherwise, if allowed, the nearest track segment within half its bundle width + 4 px, with the click snapped onto the segment: `segments = "all"` (select), the focused route id (build), or `null` (transfer: stations only).
- **mousemove:** hover ring + tooltip on a station; cursor (`grab` on stations in select, `pointer` on track or in other tools, `crosshair` while drawing); and the **preview**: in build, a dashed line from the nearest anchor (`nearestId`, the same rule the editor uses) to the pointer plus a hollow station, or only a hollow station on the focused line's track (insert), or nothing over the line's own stations (clicking just moves the build point); in transfer, a dark dashed line from the selected station.
- **Dragging (select mode):** `mousedown` on a station disables map panning and starts a drag. After 4 px of movement the station, its lanes, and its transfer links move live (`moveStopLive`, no rebuild). `pointerup`/`mouseup` on `window` re-enables panning, calls `onStopMove` once, and swallows the click that follows.
- **click:** `onMapClick({ hit, latlng })`.

### Zoom-dependent sizing: `redraw()`

Runs at the end of effect 2 and on every `zoomend`.

| Thing | Formula |
|---|---|
| Line weight `w` | `clamp((zoom − 9) × 1.25, 2, 7)` px |
| Lanes | Shifted sideways by `slot × w` screen pixels (below), `weight = w` |
| Transfer outline / core | `w × 1.4` / `max(1, w × 1.4 − 3)` |
| Station radius `r` | `max(0.75w, n·w / 2)`, `n` = widest bundle touching the station. Stored for hit testing and rings. |
| Dot stroke | 1.5 px at zoom ≥ 12, otherwise 1 px |
| Rings | selection `r + 4`; build anchor `r + 4` (`r + 8` when it is also selected); hover `r + 3` |

### Parallel lanes

For a segment with `n` colors, color `i` gets the **slot** `i − (n − 1) / 2` (`0`; `±0.5`; `−1, 0, +1`). `layoutLane` projects both ends to pixels, offsets them along the unit normal by `slot × w`, and unprojects. The offset is per segment, so bends can show small seams; round caps and joins hide most of them. Offsets update on `zoomend` only, so lanes snap into place after a zoom animation.

### Tooltip

`tooltipHtml(stop)`: the name with the ADA icon if accessible, then the bullets (`bulletsHtml`), or "No trains stop here" / "Not on any line". **Every string from the document goes through `escapeHtml`**, because uploaded files can contain anything.

---

## Route bullets

[src/lib/bullets.js](src/lib/bullets.js). A bullet is `{ label, hex }`.

- `bulletImage(bullet)` returns the official PNG (`/a.png`…) **only when the label has one and the line still has its official color** (a table of label → MTA hex, plus T and IBX). Otherwise `null`.
- Without an image, the bullet is **drawn**: a circle in the line color with the label in bold, dark text on light colors (`bulletTextColor`, e.g. the yellow lines) and white otherwise, smaller text for 2–3 letter labels (`bulletFontScale`). So new lines and recolored lines get correct bullets with no image files.
- React panels use [`<RouteBullet label hex size>`](src/components/editor/RouteBullet.js) (`next/image` for PNGs). Leaflet tooltips use `bulletHtml` / `bulletsHtml` (plain `<img>` or a `<span class="route-bullet-drawn">`).
- The lines list groups routes by color (in `colors` order), like the old legend.

---

## Styling

[src/app/globals.css](src/app/globals.css)

- `@import "tailwindcss";` (Tailwind v4, configured with CSS only; there is no `tailwind.config.js`).
- `:root` tokens `--background` / `--foreground`, with dark values under `prefers-color-scheme: dark`. `@theme inline` maps them to `bg-background` / `text-foreground` and the fonts to `font-sans` / `font-mono`.
- The landing page follows dark mode. The **editor's panels are always light** (`panelClass` in [ui.js](src/components/editor/ui.js): white 95%, blur, rounded-2xl, soft shadow), and so are the tooltips, because they sit on a light basemap.
- Switches (`Switch` in `ui.js`) are iPhone-style: green `#34C759` when on, `neutral-300` gray when off.
- Hand-written classes: `.route-bullet` / `.route-bullet-drawn`, `.ada-icon`, `.leaflet-tooltip.station-tip` (+ `-name`, `-routes`, `-empty`), the map cursors `.leaflet-container.map-cursor-{crosshair,pointer,grab,grabbing}` (two classes, to beat Leaflet's `.leaflet-grab`), and the `hint-in` / `toast-in` entrance animations (off with `prefers-reduced-motion`).

---

## Build, config, and tooling

| File | What it does |
|---|---|
| [package.json](package.json) | `dev` → `next dev`, `build` → `next build`, `start` → `next start`, `lint` → `eslint`. |
| [next.config.mjs](next.config.mjs) | `cacheComponents: true` and `partialPrefetching: true`. Next 16's docs say to set the two together; leaving `partialPrefetching` unset logs a warning. Also routes every `*.css` through the `@tailwindcss/turbopack` loader. No page uses `"use cache"` yet; the flags just opt the app into the new caching model. |
| [jsconfig.json](jsconfig.json) | Import alias `@/*` → `src/*`. |
| [eslint.config.mjs](eslint.config.mjs) | `eslint-config-next/core-web-vitals`, plus ignores for `.next/`, `out/`, `build/`, `next-env.d.ts`. |
| [AGENTS.md](AGENTS.md) | Rewritten by `next dev`. Tells AI agents to read `node_modules/next/dist/docs/` before writing Next code, because APIs differ from older versions. |

**Running locally:**

```bash
npm install
npm run dev       # http://localhost:3000
npm run build && npm start
npm run lint
```

**External network dependency at runtime:** only the Esri tile servers. Everything else (data, bullets, fonts after build) is served by the app.

**Checking changes:** there is no test suite. The editing logic in `src/lib` is plain ES modules and can be exercised from a Node script (copy the files and rewrite the `@/lib/` imports), and the UI can be driven headlessly with Playwright against `npm run build && npx next start -p 3100`. Both were used when the editor was built (Dec 2026): every proposal round-trips (on → off gives back `map.json`), and create line → place stations → drag → undo, branch building, transfers, proposal switches, and autosave across reload were driven in Chromium with no console errors.

---

## Current state and gaps

| Area | State |
|---|---|
| View the current subway, hover info, ADA, transfers | ✅ Done |
| Draw new lines, extend and branch lines, insert stations on track | ✅ Done |
| Move (drag), rename, delete stations; borough set automatically | ✅ Done |
| Stop / skip (express) per line per station; remove a station from a line | ✅ Done |
| Add / remove transfers | ✅ Done |
| Line bullet, name, color; delete line | ✅ Done |
| Undo / redo, autosave, download / open / drag-and-drop `.json`, blank map | ✅ Done |
| Two maps: read-only default map + My map, reset My map, edit a copy of the default | ✅ Done |
| Station search, keyboard shortcuts, first-visit help | ✅ Done |
| Proposed lines (`proposed.json`) | ✅ Switch each one on/off; merged into the editable map. **Second Avenue Subway**, **IBX**, **Utica**, **Redhook**, **Nostrand**, **Flatbush**, **Tenth Avenue** have data. Queenslink is still `{}` (its switch is disabled). |
| Share by link, export as an image | ❌ Not built. Maps are shared as `.json` files. |
| Ridership / cost estimates (jpwright/subway has these) | ❌ Not built. |
| Reorder lanes (`colors` order) or lines from the UI | ❌ Not built. New colors are appended, so new lines sit on the outside of shared track. |
| Curved track | ❌ Segments are straight lines between stations. |
| Touch dragging of stations | 🟡 Clicks work on touch screens; dragging a station needs a mouse. The panels are laid out for desktop; on narrow screens the lines list hides while an inspector is open. |
| Tests | None (see [Checking changes](#build-config-and-tooling)). |

---

## Gotchas and invariants

1. **`stop.routes` and `route.paths` are independent.** `stop.routes` controls the **bullets shown** at a stop (where the line stops). `route.paths` controls the **lines drawn**. A route on a path without the stop's `routes` entry runs express through it, which is intended. The operations in `lib/editor.js` keep the two in step; edit documents through them rather than by hand.
2. **Lanes are per color, not per route.** Two routes of the same color on the same segment are drawn as **one** line. To show them separately, give them different color ids.
3. **The order of `colors` is visual.** Reordering it changes which side of a shared-track bundle each line sits on, and the order of the lines list.
4. **Segment direction comes from whichever path first creates the segment** (route order, then path order). Reordering `routes` can flip which side lanes appear on for some segments.
5. **Every stop must be in exactly one station** for transfers to work. A stop in no station gets `transfers: []` and no connectors. A stop listed in two stations would only be found in the last one, because `stationOf` keeps the last match.
6. **Bullet images are optional.** A PNG in `/public` is used only for an official label in its official color (table in `lib/bullets.js`); anything else is drawn. Adding a PNG for a new label also needs an entry in that table.
7. **Escape document strings in HTML.** Leaflet tooltips take HTML strings, and documents can come from uploaded files. `tooltipHtml` and `bulletHtml` pass every value through `escapeHtml`; keep doing that for anything new. React panels escape automatically.
8. **Leaflet must stay browser-only.** Keep the dynamic `import("leaflet")` inside `useEffect`. A top-level `import L from "leaflet"` in any module that is rendered on the server will crash, because Leaflet reads `window`.
9. **Overlay z-index:** anything floating over the map needs `z-index > ~800` (the project uses `1000`), or Leaflet panes will cover it.
10. **The borough name mismatch** (`"The Bronx"` in stops vs `"Bronx"` in GeoJSON) is handled in `makeBoroughLocator`; anything else that joins the two must map it too.
11. **Offsets update only on `zoomend`.** During the zoom animation, lanes are scaled with the old offsets, then snap into place. This is expected.
12. **Big payload:** the raw `map.json` (~145 KB), `proposed.json`, and `boroughs.json` (~164 KB) are all serialized into the page's RSC payload as `Editor` props. If these grow, consider simplifying the GeoJSON further or loading it from `/public`.
13. **Proposal paths must list only the stops served** (see the service rule in [`proposed.json`](#proposedjson-and-applyproposals)). Putting a stop in a proposal path adds that route's bullet to the stop, even if it's an existing stop.
14. **Proposal stop ids must not collide** with base stop ids (or each other). A duplicate id is silently skipped, and the route's path would then point at the existing stop. SAS uses `T01`–`T16`, IBX `X01`–`X18`, Utica `U01`–`U07`, Red Hook `W01`–`W03`, Nostrand `V01`–`V06` (`N` is taken by base stops), Flatbush `K01`–`K04`, and Tenth Avenue `Y02`–`Y06` (`Y01` is unused); pick a distinct prefix for each new proposal.
15. **Proposals are added in the order they are switched on.** A proposal that extends another proposal's route or stop only works once that one is on; cross-proposal *transfers* and `sameAs` work in either order (see [Proposals in the editor](#proposals-in-the-editor)). A station merge a proposal made is undone by splitting the listed stop back out, which is exact for today's data (one stop per merged station).
16. **The map never edits the document.** `SubwayMap` reports clicks and drags; `Editor` decides what they mean and commits. Keep it that way so undo covers everything.
17. **Don't trust ids held in editor state.** Undo can remove the selected station or the active line. Look things up in the current `doc` each render, as `EditorScreen` does, rather than storing objects.
18. **Leaflet listeners are registered once.** They read props through the `live` ref. A new prop that handlers need must be added to the object assigned in the `useLayoutEffect`.
19. **Saved projects live in one browser.** Clearing site data deletes the map; the help dialog points users to *Download map file*. `normalizeDocument` runs on every load, so a corrupt save falls back to the current subway instead of crashing.
20. **Pages stay alive after you leave them.** Next.js (Cache Components) hides pages with `<Activity>` instead of unmounting them, so component state survives navigation. Anything that replaces My map must go through `replaceProject` (new revision), never `saveProject`, or an editor in the background will bring the old map back.

---

## How to extend

### Edit the map

Use the editor: everything below can be done from the UI, and *Download map file* produces a `.json` in this exact shape. To change the **default** map that every new project starts from, edit `src/data/map.json` directly:

1. Stop: add to `stops[]` with a unique `id`, `lat`/`lng`, `borough`, `routes` (lines that stop there), and `accessibility`; put it in a station in `stations[]`; insert its id in each relevant `route.paths`.
2. Route: add `{ id, bullet, color, paths }` (add a color to `colors[]` where its lane should sit if needed) and its id to `routes` on every stop it serves. A bullet PNG is optional (see gotcha 6).

### Add an editing feature

1. Write the change as a pure `doc → doc` function in `src/lib/editor.js` that never mutates its input (copy the arrays/objects you change). Keep `paths` and `stop.routes` in step.
2. Call it from `Editor.js` with `commit(op(doc, …), "short label")`; the label shows in the undo toast and button titles. Pass a `key` if repeated calls (typing) should merge into one undo step, and `seal` on blur.
3. If it needs a new kind of map input, add it to `SubwayMap` as a reported event (hit test + callback), not as an edit.
4. Check it against the real data with a Node script, then in the browser.

### Add a proposed line

Fill in (or add) its entry in `proposed.json` using the [merge rules](#proposedjson-and-applyproposals):

1. If it is a new service, add a color to `colors` and a route with `id`, `bullet`, `color`, and `paths`. Add `public/<bullet>.png` if that bullet doesn't exist yet.
2. To add a stop **in the middle** of an existing service, add a route with the existing `id` and `"infill": [[stopBefore, newStop, stopAfter]]` (the two outer stops must be adjacent today).
3. To extend an existing service, add a route with only the existing `id` and the new `paths`. Each path must connect to an existing stop so the line joins up (e.g. the Q extension ends at `Q05`).
4. Add new stops with a unique id prefix. Leave out `routes`; they come from the paths.
5. If a new stop is **the same station** as another proposal's stop (one stop serving both lines when both are on), give it `"sameAs": "<that stop id>"` instead of a transfer.
6. For transfers, add `{ "id": "<existing station id>", "stops": [<new stop ids>] }` to `stations`. Find station ids by searching `map.json` for the stop you want to connect to. If the new stop should connect two stations that are separate today, also list a stop from the second station; that station is merged in. To connect to **another proposal's** new stop, create a new station listing both stop ids; it only takes effect when both proposals are on.
7. Reuse existing stop ids in paths where the proposal serves an existing station, instead of creating duplicates.

No code changes are needed: the Lines panel lists the key with a switch, and switching it on merges the line into the map. Check that switching it off again gives back the map you started from.

---

## Project history

From `git log`, oldest first:

| Commit | Change |
|---|---|
| `1c63c18` | Initial commit from Create Next App |
| `ea82642` | Initial commit |
| `92a0cb4` | Simple landing page |
| `0be0b3d` | Created the current subway map |
| `340b8d5` | Click a station to see its borough and available transfers |
| `b391024` | Visible outline for each borough |
| `92b4dfa` | Removed unneeded info |
| `8e4e36c` | ADA symbol for every accessible station |
| `64b3cef` | Limit how far the map can be dragged outside NYC |
| `ad76c1d` | Merged all station and route information into a single `map.json` |
| _(later)_ | Proposed lines: SAS, IBX, Utica, Red Hook, Nostrand, Flatbush, Tenth Avenue (see `git log`) |
| _(Dec 2026)_ | The map editor: build/select/transfer tools, inspectors, undo/redo, autosave, file open/download, search, drawn bullets, proposals merged into the editable map |
| _(Dec 2026)_ | Two maps (read-only default map + My map), revision-keyed editor so a reset can't be undone by a page Next.js kept in the background, green switches |
