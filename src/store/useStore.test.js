import { describe, it, expect, beforeEach } from 'vitest';
import {
  useStore,
  normalizeObject,
  normalizePipe,
  normalizeFixture,
  normalizeLight,
  persistableSlice,
  rectPoints,
} from './useStore';

const ROOM = { points: rectPoints(400, 300), wallHeight: 240 };

// reset to a known single-room plan before each test
beforeEach(() => {
  useStore.getState().loadPlan({
    rooms: [{ id: 'r1', name: 'Test', room: ROOM, objects: [], pipes: [], fixtures: [], lights: [] }],
    activeRoomId: 'r1',
  });
});

describe('normalizers', () => {
  it('object defaults', () => {
    const o = normalizeObject({ id: 'x', width: 60, depth: 60 });
    expect(o).toMatchObject({ height: 85, elevation: 0, excessBack: 0, excessLeft: 0, excessRight: 0, trimExcess: false, layer: 'floor', kind: 'cabinet', locked: false, required: false });
  });
  it('pipe defaults', () => {
    expect(normalizePipe({ id: 'p' })).toMatchObject({ orientation: 'vertical', elevation: 0, height: 240 });
  });
  it('window vs door fixture defaults', () => {
    expect(normalizeFixture({ id: 'f', type: 'window' })).toMatchObject({ height: 120, sill: 90, inset: 0, color: '#4dabf7' });
    expect(normalizeFixture({ id: 'f', type: 'door' })).toMatchObject({ height: 200, sill: 0, swing: 'in', hinge: 'left' });
  });
  it('slope fixture defaults', () => {
    expect(normalizeFixture({ id: 's', type: 'slope' })).toMatchObject({ type: 'slope', width: 100, length: 100, lowHeight: 120 });
  });
  it('light defaults', () => {
    expect(normalizeLight({ id: 'l' })).toMatchObject({ elevation: 230, intensity: 0.9, color: '#fff5e0' });
  });
});

describe('object actions', () => {
  it('addObject appends with defaults and selects it', () => {
    const id = useStore.getState().addObject({ name: 'Base', width: 60, depth: 60 });
    const st = useStore.getState();
    expect(st.objects.find((o) => o.id === id)).toBeTruthy();
    expect(st.selected).toEqual({ type: 'object', id });
  });
  it('updateObject + removeObject', () => {
    const id = useStore.getState().addObject({ name: 'Base' });
    useStore.getState().updateObject(id, { x: 123 });
    expect(useStore.getState().objects.find((o) => o.id === id).x).toBe(123);
    useStore.getState().removeObject(id);
    expect(useStore.getState().objects.find((o) => o.id === id)).toBeUndefined();
  });
  it('detachOffcut bakes the cut and spawns a placeable offcut', () => {
    const id = useStore.getState().addObject({ name: 'Worktop', kind: 'surface', layer: 'worktop', width: 200, depth: 60, excessLeft: 100 });
    useStore.getState().updateObject(id, { trim: { back: 0, left: 30, right: 0 } });
    const n = useStore.getState().detachOffcut(id);
    expect(n).toBe(1);
    const st = useStore.getState();
    const baked = st.objects.find((o) => o.id === id);
    // worktop is now 30cm narrower, with its left excess reduced and trim cleared
    expect(baked.width).toBe(170);
    expect(baked.excessLeft).toBe(70);
    expect(baked.trim).toMatchObject({ left: 0 });
    // a 30 x 60 offcut sits in the unused bucket, ready to place
    const off = st.objects.find((o) => o.name === 'Worktop offcut');
    expect(off).toMatchObject({ width: 30, depth: 60, unused: true });
  });
});

describe('fittings (sink / hob / …)', () => {
  it('migrates legacy sink:true to a sink fitting', () => {
    const o = normalizeObject({ id: 'x', width: 60, depth: 60, sink: true });
    expect(o.fittings.length).toBe(1);
    expect(o.fittings[0]).toMatchObject({ type: 'sink', width: 50, depth: 40 });
  });
  it('addFitting / removeFitting on an object', () => {
    const id = useStore.getState().addObject({ name: 'Worktop', kind: 'surface', layer: 'worktop' });
    useStore.getState().addFitting(id, 'hob');
    let o = useStore.getState().objects.find((x) => x.id === id);
    expect(o.fittings.some((f) => f.type === 'hob')).toBe(true);
    const fid = o.fittings[0].id;
    useStore.getState().removeFitting(id, fid);
    o = useStore.getState().objects.find((x) => x.id === id);
    expect(o.fittings.find((f) => f.id === fid)).toBeUndefined();
  });
});

describe('lights and slope fixtures', () => {
  it('addLight works', () => {
    const id = useStore.getState().addLight({ name: 'Ceiling' });
    expect(useStore.getState().lights.find((l) => l.id === id)).toBeTruthy();
  });
  it('addFixture slope stores free-position fields', () => {
    const id = useStore.getState().addFixture({ type: 'slope', width: 120, length: 140, lowHeight: 100 });
    const f = useStore.getState().fixtures.find((x) => x.id === id);
    expect(f).toMatchObject({ type: 'slope', width: 120, length: 140, lowHeight: 100 });
  });
});

describe('multi-room isolation + persistence', () => {
  it('new room is empty and isolated from the first', () => {
    useStore.getState().addObject({ name: 'KitchenUnit' });
    useStore.getState().newRoom({ name: 'Bathroom', width: 250, height: 200 });
    expect(useStore.getState().objects.length).toBe(0);
    expect(useStore.getState().room.points).toEqual(rectPoints(250, 200));
    useStore.getState().addObject({ name: 'Vanity' });
    // back to first room
    const firstId = useStore.getState().rooms.find((r) => r.name === 'Test').id;
    useStore.getState().switchRoom(firstId);
    expect(useStore.getState().objects.some((o) => o.name === 'KitchenUnit')).toBe(true);
    expect(useStore.getState().objects.some((o) => o.name === 'Vanity')).toBe(false);
  });

  it('persistableSlice round-trips through loadPlan', () => {
    useStore.getState().addObject({ name: 'A' });
    useStore.getState().addLight({ name: 'L' });
    useStore.getState().newRoom({ name: 'Two', width: 300, height: 300 });
    const saved = JSON.parse(JSON.stringify(persistableSlice(useStore.getState())));
    expect(saved.rooms.length).toBe(2);
    // wipe + reload
    useStore.getState().loadPlan(saved);
    const st = useStore.getState();
    expect(st.rooms.length).toBe(2);
    const first = st.rooms.find((r) => r.name === 'Test');
    expect(first.objects.some((o) => o.name === 'A')).toBe(true);
    expect(first.lights.some((l) => l.name === 'L')).toBe(true);
  });

  it('migrates a legacy single-room plan', () => {
    useStore.getState().loadPlan({
      room: ROOM,
      objects: [{ id: 'o1', name: 'Legacy', x: 10, y: 10, width: 60, depth: 60 }],
      pipes: [],
      fixtures: [],
    });
    const st = useStore.getState();
    expect(st.rooms.length).toBe(1);
    expect(st.objects[0]).toMatchObject({ name: 'Legacy', height: 85, layer: 'floor' });
  });
});

describe('shuffle action', () => {
  it('returns counts and applies positions', () => {
    useStore.getState().loadPlan({
      rooms: [{ id: 'r', name: 'R', room: ROOM, objects: [
        { id: 'a', name: 'A', x: 200, y: 150, width: 60, depth: 60 },
        { id: 'b', name: 'B', x: 205, y: 150, width: 60, depth: 60 },
      ], pipes: [], fixtures: [], lights: [] }],
      activeRoomId: 'r',
    });
    const res = useStore.getState().shuffle();
    expect(res.placed).toBe(2);
    expect(res.total).toBe(2);
    expect(res.unused).toBe(0);
    // both ended up against a wall (within depth/2 + a little)
    for (const o of useStore.getState().objects) {
      const m = Math.min(o.x, 400 - o.x, o.y, 300 - o.y);
      expect(m).toBeLessThanOrEqual(40);
    }
  });

  it('sets aside units that do not fit, and placeObject brings them back', () => {
    // a shallow room where 60-deep units cannot sit on opposite walls
    useStore.getState().loadPlan({
      rooms: [{ id: 'r', name: 'R', room: { points: rectPoints(120, 65), wallHeight: 240 }, objects: [
        { id: 'a', name: 'A', x: 60, y: 30, width: 100, depth: 60 },
        { id: 'b', name: 'B', x: 60, y: 30, width: 100, depth: 60 },
      ], pipes: [], fixtures: [], lights: [] }],
      activeRoomId: 'r',
    });
    const res = useStore.getState().shuffle();
    expect(res.unused).toBeGreaterThan(0);
    const bucketed = useStore.getState().objects.filter((o) => o.unused);
    expect(bucketed.length).toBe(res.unused);
    // bring one back
    useStore.getState().placeObject(bucketed[0].id);
    expect(useStore.getState().objects.find((o) => o.id === bucketed[0].id).unused).toBe(false);
  });
});
