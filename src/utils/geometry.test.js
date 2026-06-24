import { describe, it, expect } from 'vitest';
import {
  obbCorners,
  aabbOfPoints,
  polygonsOverlap,
  pointInPolygon,
  obbInsidePolygon,
  projectPointOnSegment,
  segmentLength,
  snap,
  effectiveObb,
  effectiveDepth,
  wallPlacement,
  snapObjectToWall,
  offsetPolygonOutward,
  centroidOfPoints,
  computeUnitGaps,
  offcutPieces,
} from './geometry';

const ROOM = [
  { x: 0, y: 0 },
  { x: 400, y: 0 },
  { x: 400, y: 300 },
  { x: 0, y: 300 },
];

describe('obbCorners', () => {
  it('gives centred corners with no rotation', () => {
    const c = obbCorners({ x: 100, y: 100, width: 60, depth: 40, rotation: 0 });
    expect(c).toContainEqual({ x: 70, y: 80 });
    expect(c).toContainEqual({ x: 130, y: 120 });
  });
  it('rotates 90° swapping extents', () => {
    const c = obbCorners({ x: 0, y: 0, width: 60, depth: 20, rotation: 90 });
    const box = aabbOfPoints(c);
    expect(box.width).toBeCloseTo(20, 5);
    expect(box.height).toBeCloseTo(60, 5);
  });
});

describe('polygonsOverlap (SAT)', () => {
  const a = obbCorners({ x: 0, y: 0, width: 40, depth: 40, rotation: 0 });
  it('detects overlap', () => {
    const b = obbCorners({ x: 20, y: 0, width: 40, depth: 40, rotation: 0 });
    expect(polygonsOverlap(a, b)).toBe(true);
  });
  it('detects separation', () => {
    const b = obbCorners({ x: 100, y: 0, width: 40, depth: 40, rotation: 0 });
    expect(polygonsOverlap(a, b)).toBe(false);
  });
});

describe('point/obb in polygon', () => {
  it('point inside / outside', () => {
    expect(pointInPolygon({ x: 200, y: 150 }, ROOM)).toBe(true);
    expect(pointInPolygon({ x: -10, y: 150 }, ROOM)).toBe(false);
  });
  it('obb fully inside vs poking out', () => {
    expect(obbInsidePolygon(obbCorners({ x: 200, y: 150, width: 60, depth: 60, rotation: 0 }), ROOM)).toBe(true);
    expect(obbInsidePolygon(obbCorners({ x: 390, y: 150, width: 60, depth: 60, rotation: 0 }), ROOM)).toBe(false);
  });
});

describe('segment helpers', () => {
  it('segmentLength', () => {
    expect(segmentLength({ x: 0, y: 0 }, { x: 3, y: 4 })).toBe(5);
  });
  it('projectPointOnSegment clamps to ends', () => {
    const r = projectPointOnSegment({ x: -50, y: 10 }, { x: 0, y: 0 }, { x: 100, y: 0 });
    expect(r.t).toBe(0);
    expect(r.proj).toEqual({ x: 0, y: 0 });
  });
  it('snap rounds to step', () => {
    expect(snap(13, 5)).toBe(15);
    expect(snap(13, 0.5)).toBe(13);
    expect(snap(12.7, 0.5)).toBe(12.5);
  });
});

describe('effectiveObb (trimmable excess)', () => {
  const o = { x: 100, y: 100, width: 60, depth: 60, excess: 20, rotation: 0 };
  it('untrimmed = full box', () => {
    expect(effectiveObb({ ...o, trimExcess: false })).toMatchObject({ x: 100, y: 100, depth: 60 });
    expect(effectiveDepth({ ...o, trimExcess: false })).toBe(60);
  });
  it('trimmed shrinks depth and shifts toward front (+Y)', () => {
    const e = effectiveObb({ ...o, trimExcess: true });
    expect(e.depth).toBe(40);
    expect(e.y).toBeCloseTo(110, 5); // +excess/2
    expect(e.x).toBeCloseTo(100, 5);
    expect(effectiveDepth({ ...o, trimExcess: true })).toBe(40);
  });
  it('trims side excess: shrinks width and shifts off the trimmed sides', () => {
    const e = effectiveObb({ x: 100, y: 100, width: 60, depth: 60, rotation: 0, excessLeft: 10, excessRight: 4, trimExcess: true });
    expect(e.width).toBe(46); // 60 - 10 - 4
    expect(e.x).toBeCloseTo(103, 5); // (left - right)/2 = +3
    expect(e.depth).toBe(60); // no back excess
  });
  it('partial cut: removes only the specified amount, clamped to the excess', () => {
    const base = { x: 100, y: 100, width: 60, depth: 60, rotation: 0, excessLeft: 10, excessBack: 6 };
    // cut 4cm off the left (of 10 available) -> width 56, centre shifts +2
    const e = effectiveObb({ ...base, trim: { left: 4 } });
    expect(e.width).toBe(56);
    expect(e.x).toBeCloseTo(102, 5); // +4/2
    expect(e.depth).toBe(60);
    // asking for more than the excess clamps to the excess
    const over = effectiveObb({ ...base, trim: { left: 99 } });
    expect(over.width).toBe(50); // 60 - 10
    // a numeric back cut shrinks depth by that amount
    const back = effectiveObb({ ...base, trim: { back: 2 } });
    expect(back.depth).toBe(58);
  });
  it('offcutPieces returns one sliver per cut side', () => {
    const o = { width: 200, depth: 60, excessLeft: 100, excessBack: 6, trim: { left: 30, back: 4 } };
    const pieces = offcutPieces(o);
    const left = pieces.find((p) => p.side === 'left');
    const back = pieces.find((p) => p.side === 'back');
    expect(left).toMatchObject({ width: 30, depth: 56 }); // depth minus the back cut
    expect(back).toMatchObject({ width: 200, depth: 4 });
  });
  it('per-side trim: trims ONLY the chosen faces', () => {
    const base = { x: 100, y: 100, width: 60, depth: 60, rotation: 0, excessBack: 6, excessLeft: 8 };
    // trim back only — depth shrinks, width untouched
    const backOnly = effectiveObb({ ...base, trim: { back: true, left: false, right: false } });
    expect(backOnly.depth).toBe(54);
    expect(backOnly.width).toBe(60);
    expect(backOnly.y).toBeCloseTo(103, 5);
    // trim left only — width shrinks, depth untouched
    const leftOnly = effectiveObb({ ...base, trim: { back: false, left: true, right: false } });
    expect(leftOnly.width).toBe(52);
    expect(leftOnly.depth).toBe(60);
    expect(leftOnly.x).toBeCloseTo(104, 5); // +left/2
    // a side with no excess can't be trimmed
    const noRight = effectiveObb({ ...base, trim: { back: false, left: false, right: true } });
    expect(noRight.width).toBe(60);
    expect(noRight.depth).toBe(60);
  });
});

describe('computeUnitGaps', () => {
  const u = (o) => ({ width: 60, depth: 60, rotation: 0, layer: 'floor', ...o });
  it('measures the clear gap between two side-by-side units', () => {
    // A at x=100 (right edge 130), B at x=200 (left edge 170) -> 40cm gap
    const segs = computeUnitGaps([u({ id: 'a', x: 100, y: 100 }), u({ id: 'b', x: 200, y: 100 })]);
    expect(segs.length).toBe(1);
    expect(segs[0].val).toBeCloseTo(40, 5);
    expect(segs[0].horiz).toBe(true);
  });
  it('skips a pair with another unit between them', () => {
    // three in a row: A | M | B — only A–M and M–B gaps, never A–B
    const segs = computeUnitGaps([
      u({ id: 'a', x: 100, y: 100 }),
      u({ id: 'm', x: 200, y: 100 }),
      u({ id: 'b', x: 300, y: 100 }),
    ]);
    expect(segs.length).toBe(2);
    expect(segs.every((s) => Math.abs(s.val - 40) < 1e-6)).toBe(true);
  });
  it('ignores units on different layers and units too far apart', () => {
    const far = computeUnitGaps([u({ id: 'a', x: 50, y: 100 }), u({ id: 'b', x: 400, y: 100 })]);
    expect(far.length).toBe(0); // 290cm > maxGap
    const layered = computeUnitGaps([
      u({ id: 'a', x: 100, y: 100, layer: 'floor' }),
      u({ id: 'b', x: 200, y: 100, layer: 'wall' }),
    ]);
    expect(layered.length).toBe(0);
  });
});

describe('offsetPolygonOutward', () => {
  it('offsets a rectangle outward by the distance', () => {
    const out = offsetPolygonOutward(ROOM, 8);
    expect(out).toContainEqual({ x: -8, y: -8 });
    expect(out).toContainEqual({ x: 408, y: -8 });
    expect(out).toContainEqual({ x: 408, y: 308 });
  });
});

describe('wallPlacement + snapObjectToWall', () => {
  it('inward normal points into the room for the top wall', () => {
    const { nx, ny } = wallPlacement(ROOM[0], ROOM[1], centroidOfPoints(ROOM));
    expect(nx).toBeCloseTo(0, 5);
    expect(ny).toBeCloseTo(1, 5); // into the room (down)
  });
  it('snaps an object back to the nearest wall', () => {
    const obj = { x: 200, y: 30, width: 60, depth: 60, rotation: 0, excess: 0 };
    const snapped = snapObjectToWall(obj, { points: ROOM }, { x: 200, y: 10 });
    // top wall: centre at depth/2 + inset = 31, rotation 0
    expect(snapped.y).toBeCloseTo(31, 1);
    expect(snapped.rotation).toBeCloseTo(0, 5);
  });
});
