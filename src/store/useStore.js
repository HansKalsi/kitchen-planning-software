import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { nanoid } from 'nanoid';
import { pointAlongSegment, segmentLength, snap, trimAmounts, effectiveObb, excessOf, offcutPieces } from '../utils/geometry';
import { shuffleLayout } from '../utils/shuffle';

let shuffleSnapshot = null; // last pre-shuffle object positions (for undo)

export const DEFAULT_WALL_HEIGHT = 240; // cm, floor to ceiling

// Default room: 400cm x 300cm rectangle (a 4m x 3m kitchen).
const defaultRoom = {
  points: [
    { x: 0, y: 0 },
    { x: 400, y: 0 },
    { x: 400, y: 300 },
    { x: 0, y: 300 },
  ],
  wallHeight: DEFAULT_WALL_HEIGHT,
};

const palette = ['#74c0fc', '#63e6be', '#ffd43b', '#ffa8a8', '#b197fc', '#ffc078'];

let colorIdx = 0;
const nextColor = () => palette[colorIdx++ % palette.length];

// ---- normalisers: backfill 3D fields (height/elevation/etc) on older/loaded data ----
export function normalizeObject(o) {
  return {
    elevation: 0, // cm above floor (e.g. wall units sit higher)
    height: 85, // cm tall (worktop height for base units)
    // trimmable excess (cm) per side — never the front face. `excess` (legacy) = back.
    excessBack: o.excessBack ?? o.excess ?? 0,
    excessLeft: 0,
    excessRight: 0,
    trimExcess: false, // legacy: trim every side that has excess
    // per-side trim — which trimmable faces are cut off. Migrates legacy trimExcess.
    trim: o.trim ?? (o.trimExcess ? { back: true, left: true, right: true } : { back: false, left: false, right: false }),
    rotation: 0,
    layer: 'floor', // stacking layer: 'floor' | 'worktop' | 'wall'
    kind: 'cabinet', // 'cabinet' | 'surface'
    // fixed fittings in/on the unit (sink, hob…). Migrates the old `sink` boolean.
    fittings: (o.fittings ?? (o.sink ? [{ type: 'sink' }] : [])).map(normalizeFitting),
    // which edges are finished (preferably shown exposed). front is finished by default.
    finishedEdges: o.finishedEdges ?? { front: true, back: false, left: false, right: false },
    locked: false, // locked units stay put and are obstacles for shuffle
    required: false, // "I need this in the room" — shuffle prioritises placing it
    unused: false, // set aside (didn't fit in the shuffle) — shown in the bucket
    ...o,
  };
}

// Draw / stacking order for layers (lower drawn first, higher on top).
export const LAYER_RANK = { floor: 0, worktop: 1, wall: 2 };
export function normalizePipe(p) {
  return {
    orientation: 'vertical', // 'vertical' riser | 'horizontal' run along wall
    elevation: 0, // cm above floor to the bottom of the pipe
    height: DEFAULT_WALL_HEIGHT, // vertical extent in cm
    rotation: 0,
    ...p,
  };
}
export function normalizeFixture(f) {
  if (f.type === 'slope') {
    // an under-stairs slope: a free rectangle that rises from `lowHeight` to the
    // ceiling over its `length`. A fixed feature of the room, not movable like a unit.
    return {
      id: f.id || nanoid(6),
      type: 'slope',
      x: 0,
      y: 0,
      width: 100, // across the slope (cm)
      length: 100, // up the slope (cm)
      rotation: 0,
      lowHeight: 120, // floor to the start (low edge) of the slope (cm)
      color: '#868e96',
      locked: false, // locked slopes can't be dragged or nudged
      ...f,
    };
  }
  const isWindow = f.type === 'window';
  return {
    height: isWindow ? 120 : 200, // opening height in cm
    sill: isWindow ? 90 : 0, // cm above floor to bottom of opening
    color: isWindow ? '#4dabf7' : '#9b6b3f',
    swing: 'in', // door: 'in' (into room) | 'out'
    hinge: 'left', // door: 'left' | 'right' (hinge side along the wall)
    inset: 0, // depth set into the wall — window ledge / door reveal (cm)
    ...f,
  };
}
export function normalizeRoom(r) {
  return { wallHeight: DEFAULT_WALL_HEIGHT, ...r };
}

// fixed fittings that sit in/on a unit (sink, hob, tap, socket…)
export const FITTING_TYPES = ['sink', 'hob', 'tap', 'socket'];
export function fittingSize(type) {
  return (
    { sink: { width: 50, depth: 40 }, hob: { width: 60, depth: 52 }, tap: { width: 8, depth: 8 }, socket: { width: 10, depth: 10 } }[
      type
    ] || { width: 30, depth: 30 }
  );
}
function normalizeFitting(f) {
  return { id: f.id || nanoid(6), type: f.type || 'sink', dx: f.dx ?? 0, dy: f.dy ?? 0, ...fittingSize(f.type), ...f };
}
export function normalizeLight(l) {
  return {
    id: l.id || nanoid(6),
    name: 'Light',
    x: 0,
    y: 0,
    elevation: 230, // cm above floor (near the ceiling by default)
    intensity: 0.9,
    color: '#fff5e0', // warm white
    ...l,
  };
}

// Rectangular room points for the given INTERNAL width x height (cm).
export function rectPoints(width, height) {
  return [
    { x: 0, y: 0 },
    { x: width, y: 0 },
    { x: width, y: height },
    { x: 0, y: height },
  ];
}

// Normalise a whole room "project" entry (geometry + its contents).
function normalizeRoomEntry(r, i = 0) {
  return {
    id: r.id || nanoid(6),
    name: r.name || `Room ${i + 1}`,
    room: normalizeRoom(r.room || defaultRoom),
    objects: (r.objects || []).map(normalizeObject),
    pipes: (r.pipes || []).map(normalizePipe),
    fixtures: (r.fixtures || []).map(normalizeFixture),
    lights: (r.lights || []).map(normalizeLight),
  };
}

function blankRoom(name, width = 300, height = 300) {
  return {
    id: nanoid(6),
    name: name || 'Room',
    room: { points: rectPoints(width, height), wallHeight: DEFAULT_WALL_HEIGHT },
    objects: [],
    pipes: [],
    fixtures: [],
    lights: [],
  };
}

// ---- seed: one example kitchen so the first launch isn't empty ----
const seedObjects = [
  { id: nanoid(6), name: 'Base cabinet', x: 200, y: 60, width: 60, depth: 60, height: 85, elevation: 0, excess: 0, rotation: 0, color: '#74c0fc' },
];
const seedFixtures = [
  { id: nanoid(6), type: 'door', wallIndex: 3, offset: 60, width: 80, height: 200, sill: 0 },
];
const seedPipes = [
  { id: nanoid(6), label: 'Waste pipe', x: 380, y: 150, width: 12, depth: 60, rotation: 0, orientation: 'vertical', elevation: 0, height: DEFAULT_WALL_HEIGHT },
];
const seedLights = [
  { id: nanoid(6), name: 'Ceiling light', x: 200, y: 150, elevation: 230, intensity: 0.9, color: '#fff5e0' },
];
const firstRoomId = nanoid(6);
const seedRooms = [
  { id: firstRoomId, name: 'Kitchen', room: defaultRoom, objects: seedObjects, pipes: seedPipes, fixtures: seedFixtures, lights: seedLights },
];

export const useStore = create(
  persist(
    (set, get) => ({
  // All rooms ("projects"). The flat room/objects/pipes/fixtures below are the
  // live working copy of the ACTIVE room (mirrored so existing components work).
  rooms: seedRooms,
  activeRoomId: firstRoomId,

  room: defaultRoom,
  objects: seedObjects,
  fixtures: seedFixtures,
  pipes: seedPipes,
  lights: seedLights,

  selected: null, // { type: 'object'|'pipe'|'fixture'|'vertex'|'light', id, index? }

  ui: {
    showPipes: true,
    roomEditMode: false,
    showGrid: true,
    snapStep: 5, // cm grid snap; 0 = off
    viewMode: '2d', // '2d' plan | '3d' walkthrough
    nudgeEnabled: true, // arrow-key nudging of the selected object
    doorsAjar: true, // render doors slightly open in 3D
    showExcess: true, // highlight trimmable excess bits
    showLabels: true, // names on units / pipes in the plan
    visibleLayers: { floor: true, worktop: true, wall: true }, // 2D layer filter
    // which dimension labels to show in the floor plan
    measure: { wallLengths: true, objectDims: true, fixtureGaps: true, excess: true, insets: true, unitGaps: false },
  },

  // ---- selection ----
  select: (selected) => set({ selected }),
  clearSelection: () => set({ selected: null }),

  // ---- ui toggles ----
  setUi: (patch) => set((s) => ({ ui: { ...s.ui, ...patch } })),

  // ---- objects (cabinets) ----
  addObject: (obj) => {
    const id = nanoid(6);
    const room = get().room;
    // place near room centroid by default
    const cx =
      room.points.reduce((a, p) => a + p.x, 0) / room.points.length;
    const cy =
      room.points.reduce((a, p) => a + p.y, 0) / room.points.length;
    const newObj = {
      id,
      name: obj.name || 'Cabinet',
      x: obj.x ?? cx,
      y: obj.y ?? cy,
      width: obj.width ?? 60,
      depth: obj.depth ?? 60,
      height: obj.height ?? 85,
      elevation: obj.elevation ?? 0,
      excessBack: obj.excessBack ?? obj.excess ?? 0,
      excessLeft: obj.excessLeft ?? 0,
      excessRight: obj.excessRight ?? 0,
      trimExcess: obj.trimExcess ?? false,
      trim: obj.trim ?? (obj.trimExcess ? { back: true, left: true, right: true } : { back: false, left: false, right: false }),
      rotation: obj.rotation ?? 0,
      layer: obj.layer ?? 'floor',
      kind: obj.kind ?? 'cabinet',
      fittings: (obj.fittings ?? (obj.sink ? [{ type: 'sink' }] : [])).map(normalizeFitting),
      finishedEdges: obj.finishedEdges ?? { front: true, back: false, left: false, right: false },
      locked: obj.locked ?? false,
      required: obj.required ?? false,
      unused: obj.unused ?? false,
      color: obj.color || nextColor(),
    };
    set((s) => ({ objects: [...s.objects, newObj], selected: { type: 'object', id } }));
    return id;
  },
  updateObject: (id, patch) =>
    set((s) => ({
      objects: s.objects.map((o) => (o.id === id ? { ...o, ...patch } : o)),
    })),
  removeObject: (id) =>
    set((s) => ({
      objects: s.objects.filter((o) => o.id !== id),
      selected: s.selected?.id === id ? null : s.selected,
    })),
  duplicateObject: (id) => {
    const o = get().objects.find((x) => x.id === id);
    if (!o) return;
    const nid = nanoid(6);
    set((s) => ({
      objects: [...s.objects, { ...o, id: nid, x: o.x + 20, y: o.y + 20, name: o.name + ' copy' }],
      selected: { type: 'object', id: nid },
    }));
  },
  // Bake the current cut amounts into the unit's real size and spawn the removed
  // slivers as separate "offcut" units (dropped in the unused bucket to place).
  detachOffcut: (id) => {
    const o = get().objects.find((x) => x.id === id);
    if (!o) return 0;
    const pieces = offcutPieces(o);
    if (!pieces.length) return 0;
    const eff = effectiveObb(o);
    const ex = excessOf(o);
    const c = trimAmounts(o);
    const baked = {
      ...o,
      x: eff.x,
      y: eff.y,
      width: eff.width,
      depth: eff.depth,
      excessBack: Math.max(0, ex.back - c.back),
      excessLeft: Math.max(0, ex.left - c.left),
      excessRight: Math.max(0, ex.right - c.right),
      trim: { back: 0, left: 0, right: 0 },
      trimExcess: false,
    };
    const offcuts = pieces.map((p) => ({
      ...o,
      id: nanoid(6),
      name: `${o.name} offcut`,
      width: p.width,
      depth: p.depth,
      rotation: 0,
      excessBack: 0,
      excessLeft: 0,
      excessRight: 0,
      trim: { back: 0, left: 0, right: 0 },
      trimExcess: false,
      fittings: [], // a bare piece of material
      required: false,
      locked: false,
      unused: true, // sits in the bucket until placed
    }));
    set((s) => ({
      objects: [...s.objects.map((x) => (x.id === id ? baked : x)), ...offcuts],
    }));
    return offcuts.length;
  },

  // ---- fittings on a unit (sink / hob / …) ----
  addFitting: (objId, type) =>
    set((s) => ({
      objects: s.objects.map((o) =>
        o.id === objId ? { ...o, fittings: [...(o.fittings || []), normalizeFitting({ type })] } : o
      ),
    })),
  updateFitting: (objId, fid, patch) =>
    set((s) => ({
      objects: s.objects.map((o) =>
        o.id === objId
          ? { ...o, fittings: (o.fittings || []).map((f) => (f.id === fid ? { ...f, ...patch } : f)) }
          : o
      ),
    })),
  removeFitting: (objId, fid) =>
    set((s) => ({
      objects: s.objects.map((o) =>
        o.id === objId ? { ...o, fittings: (o.fittings || []).filter((f) => f.id !== fid) } : o
      ),
    })),

  // ---- pipes / fixed obstacles ----
  addPipe: (pipe) => {
    const id = nanoid(6);
    set((s) => ({
      pipes: [
        ...s.pipes,
        {
          id,
          label: pipe.label || 'Pipe',
          x: pipe.x ?? 50,
          y: pipe.y ?? 50,
          width: pipe.width ?? 10,
          depth: pipe.depth ?? 50,
          rotation: pipe.rotation ?? 0,
          orientation: pipe.orientation ?? 'vertical',
          elevation: pipe.elevation ?? 0,
          height: pipe.height ?? DEFAULT_WALL_HEIGHT,
          // optional multi-section centreline (turning run). undefined = single box.
          ...(pipe.path ? { path: pipe.path } : {}),
          ...(pipe.parentId ? { parentId: pipe.parentId } : {}),
        },
      ],
      selected: { type: 'pipe', id },
    }));
    return id;
  },
  // add an adjoining pipe section that originates from an existing pipe but has
  // its own dimensions (a branch). Returns the new pipe id.
  addAdjoiningPipe: (parentId) => {
    const parent = get().pipes.find((p) => p.id === parentId);
    if (!parent) return null;
    let ox;
    let oy;
    if (Array.isArray(parent.path) && parent.path.length) {
      const last = parent.path[parent.path.length - 1];
      ox = last.x;
      oy = last.y;
    } else {
      ox = parent.x;
      oy = parent.y;
    }
    return get().addPipe({
      label: `${parent.label || 'Pipe'} branch`,
      width: parent.width,
      elevation: parent.elevation,
      height: parent.height,
      parentId,
      path: [
        { x: ox, y: oy },
        { x: ox + 80, y: oy },
      ],
    });
  },
  // move one bend of a multi-section pipe
  setPipePoint: (id, index, point) =>
    set((s) => ({
      pipes: s.pipes.map((p) =>
        p.id === id && p.path ? { ...p, path: p.path.map((pt, i) => (i === index ? point : pt)) } : p
      ),
    })),
  // insert a bend after `afterIndex`
  insertPipeBend: (id, afterIndex, point) =>
    set((s) => ({
      pipes: s.pipes.map((p) => {
        if (p.id !== id || !p.path) return p;
        const path = [...p.path];
        path.splice(afterIndex + 1, 0, point);
        return { ...p, path };
      }),
    })),
  removePipePoint: (id, index) =>
    set((s) => ({
      pipes: s.pipes.map((p) => {
        if (p.id !== id || !p.path || p.path.length <= 2) return p;
        return { ...p, path: p.path.filter((_, i) => i !== index) };
      }),
    })),
  updatePipe: (id, patch) =>
    set((s) => ({
      pipes: s.pipes.map((p) => (p.id === id ? { ...p, ...patch } : p)),
    })),
  removePipe: (id) =>
    set((s) => ({
      pipes: s.pipes.filter((p) => p.id !== id),
      selected: s.selected?.id === id ? null : s.selected,
    })),

  // ---- lights ----
  addLight: (light = {}) => {
    const id = nanoid(6);
    const room = get().room;
    const cx = room.points.reduce((a, p) => a + p.x, 0) / room.points.length;
    const cy = room.points.reduce((a, p) => a + p.y, 0) / room.points.length;
    set((s) => ({
      lights: [
        ...s.lights,
        normalizeLight({
          id,
          name: light.name || 'Ceiling light',
          x: light.x ?? cx,
          y: light.y ?? cy,
          elevation: light.elevation ?? Math.max(0, (room.wallHeight ?? DEFAULT_WALL_HEIGHT) - 10),
          intensity: light.intensity ?? 0.9,
          color: light.color || '#fff5e0',
        }),
      ],
      selected: { type: 'light', id },
    }));
    return id;
  },
  updateLight: (id, patch) =>
    set((s) => ({ lights: s.lights.map((l) => (l.id === id ? { ...l, ...patch } : l)) })),
  removeLight: (id) =>
    set((s) => ({
      lights: s.lights.filter((l) => l.id !== id),
      selected: s.selected?.id === id ? null : s.selected,
    })),

  // ---- doors / windows / slopes ----
  addFixture: (fixture) => {
    const id = nanoid(6);
    let entry;
    if (fixture.type === 'slope') {
      const room = get().room;
      const cx = room.points.reduce((a, p) => a + p.x, 0) / room.points.length;
      const cy = room.points.reduce((a, p) => a + p.y, 0) / room.points.length;
      entry = normalizeFixture({
        id,
        type: 'slope',
        x: fixture.x ?? cx,
        y: fixture.y ?? cy,
        width: fixture.width ?? 100,
        length: fixture.length ?? 100,
        rotation: fixture.rotation ?? 0,
        lowHeight: fixture.lowHeight ?? 120,
        color: fixture.color ?? '#868e96',
      });
    } else {
      entry = {
        id,
        type: fixture.type || 'door',
        wallIndex: fixture.wallIndex ?? 0,
        offset: fixture.offset ?? 40,
        width: fixture.width ?? (fixture.type === 'window' ? 100 : 80),
        height: fixture.height ?? (fixture.type === 'window' ? 120 : 200),
        sill: fixture.sill ?? (fixture.type === 'window' ? 90 : 0),
        color: fixture.color ?? (fixture.type === 'window' ? '#4dabf7' : '#9b6b3f'),
        swing: fixture.swing ?? 'in',
        hinge: fixture.hinge ?? 'left',
        inset: fixture.inset ?? 0,
      };
    }
    set((s) => ({ fixtures: [...s.fixtures, entry], selected: { type: 'fixture', id } }));
    return id;
  },
  updateFixture: (id, patch) =>
    set((s) => ({
      fixtures: s.fixtures.map((f) => (f.id === id ? { ...f, ...patch } : f)),
    })),
  removeFixture: (id) =>
    set((s) => ({
      fixtures: s.fixtures.filter((f) => f.id !== id),
      selected: s.selected?.id === id ? null : s.selected,
    })),

  // ---- room editing ----
  setRoomPoint: (index, point) =>
    set((s) => {
      const points = s.room.points.map((p, i) => (i === index ? point : p));
      return { room: { ...s.room, points } };
    }),
  // Insert a breakpoint on the edge starting at `afterIndex`.
  insertRoomPoint: (afterIndex, point) =>
    set((s) => {
      const points = [...s.room.points];
      points.splice(afterIndex + 1, 0, point);
      return { room: { ...s.room, points } };
    }),
  removeRoomPoint: (index) =>
    set((s) => {
      if (s.room.points.length <= 3) return s; // keep at least a triangle
      const points = s.room.points.filter((_, i) => i !== index);
      // clamp fixtures referencing removed walls
      const fixtures = s.fixtures.map((f) =>
        f.wallIndex >= points.length ? { ...f, wallIndex: points.length - 1 } : f
      );
      return { room: { ...s.room, points }, fixtures, selected: null };
    }),
  setRoomRect: (width, height) =>
    set((s) => ({
      room: {
        points: [
          { x: 0, y: 0 },
          { x: width, y: 0 },
          { x: width, y: height },
          { x: 0, y: height },
        ],
        wallHeight: s.room.wallHeight ?? DEFAULT_WALL_HEIGHT,
      },
    })),
  setWallHeight: (wallHeight) =>
    set((s) => ({ room: { ...s.room, wallHeight } })),
  resetRoom: () => set({ room: defaultRoom }),

  // ---- multiple rooms ("projects") ----
  // snapshot the active room's live working copy back into the rooms array
  _syncActive: (s) =>
    s.rooms.map((r) =>
      r.id === s.activeRoomId
        ? { ...r, room: s.room, objects: s.objects, pipes: s.pipes, fixtures: s.fixtures, lights: s.lights }
        : r
    ),
  newRoom: ({ name, width, height } = {}) =>
    set((s) => {
      const rooms = get()._syncActive(s);
      const entry = blankRoom(name || `Room ${rooms.length + 1}`, width || 300, height || 300);
      return {
        rooms: [...rooms, entry],
        activeRoomId: entry.id,
        room: entry.room,
        objects: entry.objects,
        pipes: entry.pipes,
        fixtures: entry.fixtures,
        lights: entry.lights,
        selected: null,
      };
    }),
  switchRoom: (id) =>
    set((s) => {
      if (id === s.activeRoomId) return {};
      const rooms = get()._syncActive(s);
      const target = rooms.find((r) => r.id === id);
      if (!target) return {};
      return {
        rooms,
        activeRoomId: id,
        room: target.room,
        objects: target.objects,
        pipes: target.pipes,
        fixtures: target.fixtures,
        lights: target.lights,
        selected: null,
      };
    }),
  renameRoom: (id, name) =>
    set((s) => ({ rooms: s.rooms.map((r) => (r.id === id ? { ...r, name } : r)) })),
  deleteRoom: (id) =>
    set((s) => {
      let rooms = get()._syncActive(s).filter((r) => r.id !== id);
      if (id !== s.activeRoomId) return { rooms };
      // active room was removed — fall back to the first remaining (or a fresh one)
      if (!rooms.length) rooms = [blankRoom('Room 1')];
      const target = rooms[0];
      return {
        rooms,
        activeRoomId: target.id,
        room: target.room,
        objects: target.objects,
        pipes: target.pipes,
        fixtures: target.fixtures,
        lights: target.lights,
        selected: null,
      };
    }),

  // ---- auto-arrange ("shuffle") ----
  shuffle: (opts = {}) => {
    const { room, objects, pipes, fixtures } = get();
    shuffleSnapshot = objects.map((o) => ({ id: o.id, x: o.x, y: o.y, rotation: o.rotation, trimExcess: o.trimExcess, trim: o.trim, unused: o.unused }));
    const { updates, placed, total, requiredMissing, unplaced } = shuffleLayout({ room, objects, pipes, fixtures, preferTrim: !!opts.preferTrim });
    const byId = new Map(updates.map((u) => [u.id, u]));
    const unplacedSet = new Set(unplaced);
    set((s) => ({
      objects: s.objects.map((o) => {
        if (byId.has(o.id)) return { ...o, ...byId.get(o.id), unused: false };
        if (unplacedSet.has(o.id)) return { ...o, unused: true }; // set aside in the bucket
        return o;
      }),
      selected: null,
    }));
    return { placed, total, requiredMissing, unused: unplaced.length };
  },
  canUndoShuffle: () => !!shuffleSnapshot,
  undoShuffle: () => {
    if (!shuffleSnapshot) return;
    const byId = new Map(shuffleSnapshot.map((u) => [u.id, u]));
    set((s) => ({
      objects: s.objects.map((o) => (byId.has(o.id) ? { ...o, ...byId.get(o.id) } : o)),
    }));
    shuffleSnapshot = null;
  },
  // bring an unused (bucketed) unit back into the room
  placeObject: (id) =>
    set((s) => {
      const cx = s.room.points.reduce((a, p) => a + p.x, 0) / s.room.points.length;
      const cy = s.room.points.reduce((a, p) => a + p.y, 0) / s.room.points.length;
      return {
        objects: s.objects.map((o) => (o.id === id ? { ...o, unused: false, x: cx, y: cy } : o)),
        selected: { type: 'object', id },
      };
    }),

  // Replace the whole persisted plan (server file, localStorage, or a saved layout).
  // Accepts the new multi-room format OR the old single-room format (migrated).
  loadPlan: (plan) =>
    set((s) => {
      let rooms;
      let activeRoomId;
      if (Array.isArray(plan.rooms) && plan.rooms.length) {
        rooms = plan.rooms.map((r, i) => normalizeRoomEntry(r, i));
        activeRoomId = rooms.find((r) => r.id === plan.activeRoomId) ? plan.activeRoomId : rooms[0].id;
      } else {
        // legacy single-room plan -> wrap into one room
        rooms = [
          normalizeRoomEntry(
            { id: nanoid(6), name: 'Room 1', room: plan.room, objects: plan.objects, pipes: plan.pipes, fixtures: plan.fixtures, lights: plan.lights },
            0
          ),
        ];
        activeRoomId = rooms[0].id;
      }
      const active = rooms.find((r) => r.id === activeRoomId);
      return {
        rooms,
        activeRoomId,
        room: active.room,
        objects: active.objects,
        pipes: active.pipes,
        fixtures: active.fixtures,
        lights: active.lights,
        ui: { ...s.ui, ...(plan.ui ?? {}) },
        selected: null,
      };
    }),
    }),
    {
      name: 'kitchen-planner', // localStorage key (instant-load cache / offline fallback)
      version: 2,
      partialize: persistableSlice,
      // On rehydrate, sync the flat working copy from the active room so the
      // canvas matches the selected room (persist only stores rooms/activeRoomId).
      merge: (persisted, current) => {
        const p = persisted || {};
        const rooms = Array.isArray(p.rooms) && p.rooms.length ? p.rooms : current.rooms;
        const activeRoomId = rooms.find((r) => r.id === p.activeRoomId) ? p.activeRoomId : rooms[0].id;
        const active = rooms.find((r) => r.id === activeRoomId) || rooms[0];
        return {
          ...current,
          ...p,
          rooms,
          activeRoomId,
          room: active.room,
          objects: active.objects,
          pipes: active.pipes,
          fixtures: active.fixtures,
          lights: active.lights || [],
        };
      },
    }
  )
);

// The fields that make up a saved plan — shared by localStorage and the server file.
// The active room's live working copy is merged back into its rooms entry.
export function persistableSlice(s) {
  const rooms = s.rooms.map((r) =>
    r.id === s.activeRoomId
      ? { ...r, room: s.room, objects: s.objects, pipes: s.pipes, fixtures: s.fixtures, lights: s.lights }
      : r
  );
  return { rooms, activeRoomId: s.activeRoomId, ui: s.ui };
}

// ---- derived helpers (not part of the store to avoid re-render churn) ----

// Compute the position + angle of a wall fixture from the room geometry.
export function fixtureGeometry(room, fixture) {
  const pts = room.points;
  const a = pts[fixture.wallIndex];
  const b = pts[(fixture.wallIndex + 1) % pts.length];
  const wallLen = segmentLength(a, b);
  const offset = Math.min(fixture.offset, Math.max(0, wallLen - fixture.width));
  const start = pointAlongSegment(a, b, offset);
  const end = pointAlongSegment(a, b, offset + Math.min(fixture.width, wallLen));
  const angle = (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI;
  return { a, b, start, end, angle, wallLen };
}

export const maybeSnap = (value, ui) => snap(value, ui.snapStep);
