# Room Planner

A single-screen visual room layout planner (kitchens, utility rooms, anything)
with **2D plan** and **3D walkthrough** views. Build **multiple rooms**, each with
its own contents. Built with **React + Vite + Mantine + SCSS**, a **Zustand**
store, and **three.js / react-three-fiber** for 3D. Everything is saved durably to
a JSON file on disk via a tiny Node API embedded in Vite.

### Multiple rooms
- The room switcher (top-left, next to the title) lists your rooms and lets you
  switch between them, rename, or delete.
- **New room…** asks for the room’s **internal width × length** first (so the
  usable floor space is known), then drops you into a fresh room to add units,
  doors, windows and reshape as needed.
- Each room keeps its **own** cabinets, pipes and doors/windows; all rooms are
  saved together.

## Run it

```bash
npm install
npm run dev      # http://localhost:5173
npm run build    # production build into dist/
npm test         # run the unit test suite (Vitest)
npm run test:watch
```

## Tests

A Vitest suite covers the core logic so refactors don't silently break things:

- `src/utils/geometry.test.js` — OBB corners, SAT overlap, point/obb-in-polygon,
  trimmable-excess `effectiveObb`, polygon offset, wall placement & snap-to-wall.
- `src/utils/scene.test.js` — collision rules: out-of-room, same-layer overlap,
  layer stacking (no clash), vertical-aware pipe clashes, trim clearing overlaps.
- `src/utils/shuffle.test.js` — wall packing, required-first priority, trim
  mix-and-match, `preferTrim`, leaving locked/surface units alone.
- `src/store/useStore.test.js` — normalizers, object/light/slope actions,
  multi-room isolation, persist round-trip, legacy-plan migration, shuffle action.

Run `npm test` (38 tests). These are pure-logic tests (no browser needed).

## The screen

Everything happens on one screen, with two collapsible side drawers (toggle them
from the header icons, or the floating tabs when collapsed):

- **Left drawer – “Add to plan”**: add cabinets/units (presets or a custom size),
  set the room size, add doors & windows, and add pipes / fixed obstacles.
- **Centre – the editor**: an interactive, pan/zoom canvas drawn to real
  measurements (centimetres).
- **Right drawer – “Plan contents”**: properties of the selected item plus a live
  list of every cabinet, pipe and door/window, with collision warnings.

## What you can do

### Cabinets / units
- Add from presets (base units, corner, larder, fridge, sink, island…) or a
  custom width × depth.
- **Drag** to move, **rotate** via the handle above a selected unit, the rotation
  slider, or press **R** to spin 90°.
- Edit exact width, depth, X/Y and rotation in the right-hand properties panel.
- Duplicate or delete; **Delete/Backspace** removes the selection.

### The room (any shape, not just a rectangle)
- Set a quick rectangular room (width × height).
- Toggle **Edit room** on the canvas toolbar to:
  - **drag corners** to reshape,
  - **add breakpoints** — click the **+** button on any wall (or double-click a
    wall) to insert a corner, then drag it. This lets you build L-shapes,
    alcoves, angled walls, etc.
  - remove a corner (select it → Delete, or use the properties panel).
- Each wall is labelled with its real length.

### Doors & windows
- Attach to any wall; **drag along the wall** to reposition. Doors show a swing
  arc, windows a glazing line. Width and offset are editable.

### Pipes & fixed obstacles
- Add pipes (or boilers/meters) as fixed obstacles, drag/rotate/resize them.
- **Direction:** *vertical riser* (floor → ceiling) or *horizontal run* (along a
  wall), each with a **height off the floor** and a **vertical extent**.
- **Hide pipes** toggle on the toolbar.
- **Collision highlight:** when a cabinet clashes with a *visible* pipe — in plan
  **and** in height — the **pipe is highlighted red** (and the cabinet shows a
  “blocked” marker). A high-level pipe won’t flag a short base unit.

### Heights & the “excess” band
- Every unit has a real **height** and an **off-floor** value (so wall units sit
  up high), used to build it in 3D.
- Each unit can carry a **trimmable “excess”** depth — always at the **back** of
  the unit (never the front face). It’s drawn as a red hatched band with a
  `trim ≤ N cm` label in 2D and a red sub-box in 3D, marking depth you could cut
  off to claw back space.
- **Toggle the excess on/off** per unit (properties → *Trim excess*). When
  trimmed, the unit’s effective footprint shrinks by the excess (the removed band
  shows as a faint ghost), and collision/fit use the trimmed size. **Shuffle**
  decides per-unit whether to trim — it keeps the excess by default and only
  trims where needed to fit, mixing and matching freely.

### Snap to wall
- Hold **Shift while dragging** a unit to snap its back flush against the nearest
  wall, auto-rotated so the front faces into the room (uses the effective depth,
  so trimmed units snap correctly).

### Surfaces & layers (stacking)
- Every unit has a **layer**: `floor` (base units, appliances), `worktop`
  (surfaces), or `wall` (wall units). Items on **different layers can sit on top
  of each other** without being flagged as clashing — so a worktop on a base
  unit, or a wall unit above, is fine. Two things on the **same** layer that
  overlap are still flagged.
- **Surface presets**: Worktop, Sink + worktop (draws a basin), Breakfast bar,
  Hob worktop — they sit at counter height on the worktop layer.

### View modes
- **2D plan** (header) — the interactive top-down floor plan (drag, rotate,
  edit room, etc.).
- **3D view** (header) with three camera modes (toolbar):
  - **Orbit** — drag to orbit, right-drag to pan, scroll to zoom; walls go
    see-through (dollhouse).
  - **Iso** — true-scale isometric, ideal for reading stacked units at a glance.
  - **Walk** — stand inside at eye height: **WASD** move, **click + drag** to
    look around, **Shift** run, **Space / F** up / down.

### Auto-arrange (“Shuffle”) & locking
- **Lock** any unit (in its properties) to pin it in place — locked units don’t
  move and act as obstacles. They show a 🔒 and can’t be dragged.
- **Shuffle** (left panel → *Shuffle & saved layouts*) packs all **unlocked**
  floor units back-to-wall around the room, fitting as many as possible while:
  skipping **door** openings (+ clearance), keeping **tall** units clear of
  **windows** (base units may sit under a window), and avoiding locked units and
  pipes. **Undo** reverts the last shuffle.

### Saved layouts
- Save the current plan under a **name** and reload or delete it later (left
  panel → *Shuffle & saved layouts*). Layouts are stored on disk in
  `data/layouts/*.json`, independent of the current working plan.

### Fit checking (real measurements)
- Because everything is modelled in real centimetres, a cabinet that **sticks out
  past a wall** or **overlaps another cabinet** is outlined red and flagged
  **“don’t fit”** in the right panel — so you can see at a glance whether the
  layout works in reality.

### Saving / persistence
- Your plan auto-saves (debounced) to `data/plan.json` on disk through an API
  embedded in the Vite dev/preview server — so it **survives page reloads,
  dev-server restarts, a localStorage wipe, and even a different browser**.
- localStorage is kept as an instant-load cache and offline fallback: the app
  paints immediately, then reconciles with the file on disk.

## Canvas controls
- **Pan:** drag the empty background.
- **Zoom:** scroll wheel (zooms toward the cursor) or the +/– buttons.
- **Fit to view:** the ⛶ button.
- **Snap:** Off / 1 / 5 / 10 cm grid snapping (toolbar).

## Project structure

```
src/
  store/useStore.js        # Zustand store: room, objects, pipes, fixtures, UI
  utils/
    geometry.js            # OBB corners, SAT overlap, point-in-polygon, etc.
    scene.js               # collision computation (pipe hits / units that don't fit)
  components/
    Editor/                # SVG canvas, pan/zoom, drag/rotate, layers, toolbar
    LeftPanel/             # add cabinets / room / doors-windows / pipes
    RightPanel/            # selected-item properties + contents list
  styles/                  # SCSS (variables + global)
```

Units are centimetres throughout. Objects and pipes are modelled as oriented
bounding boxes centred on their (x, y), so rotation and collision use the real
footprint.
