import { describe, it, expect } from 'vitest';
import { shuffleLayout } from './shuffle';
import { obbInsidePolygon, obbCorners } from './geometry';

const rect = (w, h) => ({
  points: [
    { x: 0, y: 0 },
    { x: w, y: 0 },
    { x: w, y: h },
    { x: 0, y: h },
  ],
  wallHeight: 240,
});
const unit = (o) => ({ width: 60, depth: 60, height: 85, layer: 'floor', kind: 'cabinet', excess: 0, ...o });

describe('shuffleLayout', () => {
  it('places loose units against the walls, inside the room', () => {
    const room = rect(400, 300);
    const objects = Array.from({ length: 4 }, (_, i) => unit({ id: 'u' + i, x: 200, y: 150 }));
    const { updates, placed } = shuffleLayout({ room, objects, pipes: [], fixtures: [] });
    expect(placed).toBe(4);
    for (const u of updates) {
      const corners = obbCorners({ x: u.x, y: u.y, width: 60, depth: 60, rotation: u.rotation });
      expect(obbInsidePolygon(corners, room.points)).toBe(true);
    }
  });

  it('prioritises REQUIRED units when space is scarce', () => {
    const room = rect(120, 65); // only one wall run fits a 100-wide unit
    const objects = [
      unit({ id: 'a', width: 100 }),
      unit({ id: 'b', width: 100 }),
      unit({ id: 'c', width: 100, required: true }),
    ];
    const { updates, requiredMissing } = shuffleLayout({ room, objects, pipes: [], fixtures: [] });
    expect(requiredMissing).toBe(0);
    expect(updates.some((u) => u.id === 'c')).toBe(true);
  });

  it('trims excess only when needed (shallow room), mixing and matching', () => {
    const room = rect(400, 55);
    const objects = [
      unit({ id: 'deep', width: 60, depth: 60, excess: 15 }),
      unit({ id: 'ok', width: 60, depth: 50, excess: 0 }),
    ];
    const { updates } = shuffleLayout({ room, objects, pipes: [], fixtures: [] });
    const deep = updates.find((u) => u.id === 'deep');
    const ok = updates.find((u) => u.id === 'ok');
    expect(deep.trimExcess).toBe(true);
    expect(ok.trimExcess).toBe(false);
  });

  it('preferTrim trims even when it would fit untrimmed', () => {
    const room = rect(400, 300);
    const objects = [unit({ id: 'u', width: 60, depth: 60, excess: 15 })];
    const keep = shuffleLayout({ room, objects, pipes: [], fixtures: [], preferTrim: false });
    const trim = shuffleLayout({ room, objects, pipes: [], fixtures: [], preferTrim: true });
    expect(keep.updates[0].trimExcess).toBe(false);
    expect(trim.updates[0].trimExcess).toBe(true);
  });

  it('prefers placing a finished-left edge at the exposed run start', () => {
    const room = rect(200, 300); // top wall fits two 100-wide units
    const objects = [
      unit({ id: 'plain', width: 100 }),
      unit({ id: 'finL', width: 100, finishedEdges: { front: true, left: true, back: false, right: false } }),
    ];
    const { updates } = shuffleLayout({ room, objects, pipes: [], fixtures: [] });
    const finL = updates.find((u) => u.id === 'finL');
    const plain = updates.find((u) => u.id === 'plain');
    expect(finL).toBeDefined();
    expect(plain).toBeDefined();
    // the finished-left unit takes the left (exposed) end of the run
    expect(finL.x).toBeLessThan(plain.x);
  });

  it('trims a surface (worktop) when the room is too shallow', () => {
    const room = rect(400, 55);
    const objects = [unit({ id: 'wt', width: 60, depth: 60, excess: 15, kind: 'surface', layer: 'worktop', elevation: 85, height: 4 })];
    const { updates } = shuffleLayout({ room, objects, pipes: [], fixtures: [] });
    const wt = updates.find((u) => u.id === 'wt');
    expect(wt).toBeDefined();
    expect(wt.trimExcess).toBe(true);
  });

  it('keeps tall units out of low-headroom areas under a slope', () => {
    const room = rect(400, 300);
    // a slope covering the top-left region with only 80cm of headroom
    const fixtures = [{ id: 's', type: 'slope', x: 100, y: 75, width: 200, length: 150, lowHeight: 80, rotation: 0 }];
    const tall = unit({ id: 'tall', width: 60, depth: 60, height: 200 });
    const { updates } = shuffleLayout({ room, objects: [tall], pipes: [], fixtures });
    const t = updates.find((u) => u.id === 'tall');
    if (t) {
      // wherever it landed, it must not sit under the low slope (x 0..200, y 0..150)
      const inSlope = t.x > 0 && t.x < 200 && t.y > 0 && t.y < 150;
      expect(inSlope).toBe(false);
    }
  });

  it('keeps units clear of a door swing (not just the opening)', () => {
    const room = rect(400, 300);
    // door on the top wall, hinged left, swings into the room — its quarter-disc
    // (radius 80) reaches ~80cm down the left wall from the corner.
    const fixtures = [{ id: 'd', type: 'door', wallIndex: 0, offset: 0, width: 80, height: 200, sill: 0, swing: 'in', hinge: 'left' }];
    const objects = [unit({ id: 'u', width: 60, depth: 60 })];
    const { updates } = shuffleLayout({ room, objects, pipes: [], fixtures });
    const u = updates.find((x) => x.id === 'u');
    expect(u).toBeDefined();
    const corners = obbCorners({ x: u.x, y: u.y, width: 60, depth: 60, rotation: u.rotation });
    // no corner falls inside the swept quarter-disc centred on the hinge (0,0)
    const inSwing = corners.some((c) => Math.hypot(c.x, c.y) < 80 - 0.5);
    expect(inSwing).toBe(false);
  });

  it('rotates a unit 90° to fit a gap too narrow for its width', () => {
    // a stub wall 40cm long: a 70×35 unit only fits if turned so its 35 side runs along it
    const room = rect(40, 300);
    const objects = [unit({ id: 'u', width: 70, depth: 35 })];
    const { updates, placed } = shuffleLayout({ room, objects, pipes: [], fixtures: [] });
    expect(placed).toBe(1);
    // rotated off the natural top/bottom-wall angle (0°/180°)
    const r = ((updates[0].rotation % 180) + 180) % 180;
    expect(Math.abs(r - 90)).toBeLessThan(0.5);
  });

  it('leaves locked units alone but arranges worktops/wall units too', () => {
    const room = rect(400, 300);
    const objects = [
      unit({ id: 'locked', x: 350, y: 60, locked: true }),
      unit({ id: 'surface', x: 100, y: 100, kind: 'surface', layer: 'worktop', elevation: 85, height: 4 }),
      unit({ id: 'wallunit', x: 100, y: 100, layer: 'wall', elevation: 145, height: 72, depth: 35 }),
      unit({ id: 'free', x: 200, y: 150 }),
    ];
    const { updates } = shuffleLayout({ room, objects, pipes: [], fixtures: [] });
    expect(updates.find((u) => u.id === 'locked')).toBeUndefined();
    expect(updates.find((u) => u.id === 'free')).toBeDefined();
    // worktops and wall units are now arranged too (own layers)
    expect(updates.find((u) => u.id === 'surface')).toBeDefined();
    expect(updates.find((u) => u.id === 'wallunit')).toBeDefined();
  });
});
