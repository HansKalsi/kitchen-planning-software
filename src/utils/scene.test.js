import { describe, it, expect } from 'vitest';
import { computeCollisions } from './scene';

const ROOM = {
  points: [
    { x: 0, y: 0 },
    { x: 400, y: 0 },
    { x: 400, y: 300 },
    { x: 0, y: 300 },
  ],
};

const obj = (o) => ({ width: 60, depth: 60, height: 85, elevation: 0, rotation: 0, layer: 'floor', ...o });

describe('computeCollisions', () => {
  it('flags an object poking out of the room', () => {
    const { badObjects } = computeCollisions({
      objects: [obj({ id: 'a', x: 390, y: 150 })],
      pipes: [],
      room: ROOM,
    });
    expect(badObjects.has('a')).toBe(true);
  });

  it('allows units sitting flush (touching), but flags real overlap', () => {
    // two 60-wide units exactly edge-to-edge at x=200 — flush, allowed
    const flush = computeCollisions({
      objects: [obj({ id: 'a', x: 170, y: 150 }), obj({ id: 'b', x: 230, y: 150 })],
      pipes: [],
      room: ROOM,
    });
    expect(flush.badObjects.size).toBe(0);
    // overlap by 1cm — flagged (no tolerance)
    const over = computeCollisions({
      objects: [obj({ id: 'a', x: 170, y: 150 }), obj({ id: 'b', x: 229, y: 150 })],
      pipes: [],
      room: ROOM,
    });
    expect(over.badObjects.size).toBe(2);
  });

  it('does NOT flag a unit sitting flush against a wall', () => {
    // 60-deep unit, back exactly on the top wall (y=0)
    const { badObjects } = computeCollisions({
      objects: [obj({ id: 'a', x: 200, y: 30 })],
      pipes: [],
      room: ROOM,
    });
    expect(badObjects.size).toBe(0);
  });

  it('flags two overlapping same-layer units', () => {
    const { badObjects } = computeCollisions({
      objects: [obj({ id: 'a', x: 200, y: 150 }), obj({ id: 'b', x: 220, y: 150 })],
      pipes: [],
      room: ROOM,
    });
    expect(badObjects.has('a')).toBe(true);
    expect(badObjects.has('b')).toBe(true);
  });

  it('does NOT flag overlapping units on different layers (stacking)', () => {
    const { badObjects } = computeCollisions({
      objects: [
        obj({ id: 'base', x: 200, y: 150, layer: 'floor' }),
        obj({ id: 'top', x: 200, y: 150, layer: 'worktop', elevation: 85, height: 4 }),
      ],
      pipes: [],
      room: ROOM,
    });
    expect(badObjects.size).toBe(0);
  });

  it('marks a pipe red when a unit overlaps it in plan AND height', () => {
    const { pipeHits } = computeCollisions({
      objects: [obj({ id: 'a', x: 200, y: 150, height: 85 })],
      // a floor-to-ceiling riser passes through the base unit's band
      pipes: [{ id: 'p', x: 200, y: 150, width: 12, depth: 12, rotation: 0, elevation: 0, height: 240 }],
      room: ROOM,
    });
    expect(pipeHits.has('p')).toBe(true);
  });

  it('does NOT flag a pipe the unit clears vertically', () => {
    // worktop (85–89cm) directly above a low under-counter pipe (0–30cm): same
    // plan footprint, but they never meet in height → no clash
    const worktopOverLowPipe = computeCollisions({
      objects: [obj({ id: 'wt', x: 200, y: 150, layer: 'worktop', elevation: 85, height: 4 })],
      pipes: [{ id: 'p', x: 200, y: 150, width: 12, depth: 12, rotation: 0, elevation: 0, height: 30 }],
      room: ROOM,
    });
    expect(worktopOverLowPipe.pipeHits.has('p')).toBe(false);
    // base unit (0–85) under a high soil pipe (200–208): also clears
    const baseUnderHigh = computeCollisions({
      objects: [obj({ id: 'a', x: 200, y: 150, height: 85 })],
      pipes: [{ id: 'p', x: 200, y: 150, width: 12, depth: 100, rotation: 0, elevation: 200, height: 8 }],
      room: ROOM,
    });
    expect(baseUnderHigh.pipeHits.has('p')).toBe(false);
    // a tall larder (0–205) that DOES reach the high pipe → flagged
    const larderReaches = computeCollisions({
      objects: [obj({ id: 'a', x: 200, y: 150, height: 205 })],
      pipes: [{ id: 'p', x: 200, y: 150, width: 12, depth: 100, rotation: 0, elevation: 200, height: 8 }],
      room: ROOM,
    });
    expect(larderReaches.pipeHits.has('p')).toBe(true);
  });

  it('flags a multi-section pipe when a unit overlaps any segment', () => {
    const pipe = {
      id: 'run',
      width: 10,
      elevation: 0,
      height: 240,
      path: [
        { x: 50, y: 50 },
        { x: 350, y: 50 }, // horizontal segment across the top
        { x: 350, y: 250 }, // turn, down the right
      ],
    };
    // unit under the second (vertical) segment
    const hit = computeCollisions({ objects: [obj({ id: 'a', x: 350, y: 150, height: 200 })], pipes: [pipe], room: ROOM });
    expect(hit.pipeHits.has('run')).toBe(true);
    // unit far from any segment
    const miss = computeCollisions({ objects: [obj({ id: 'a', x: 150, y: 200, height: 200 })], pipes: [pipe], room: ROOM });
    expect(miss.pipeHits.has('run')).toBe(false);
  });

  it('builds a path-pipe segment ALONG its run, not across it', () => {
    // a vertical run at x=4 (y 177->247). A unit beside it (x~34) must NOT flag
    // (the old bug rotated the segment 90°, creating a phantom horizontal bar).
    const pipe = { id: 'riser', width: 8, elevation: 0, height: 240, path: [{ x: 4, y: 247 }, { x: 4, y: 177 }] };
    const beside = computeCollisions({
      objects: [obj({ id: 'a', x: 34, y: 212, width: 10, depth: 10, height: 240 })],
      pipes: [pipe],
      room: ROOM,
    });
    expect(beside.pipeHits.has('riser')).toBe(false);
    // a unit actually on the run is flagged
    const onit = computeCollisions({
      objects: [obj({ id: 'a', x: 4, y: 200, width: 10, depth: 10, height: 240 })],
      pipes: [pipe],
      room: ROOM,
    });
    expect(onit.pipeHits.has('riser')).toBe(true);
  });

  it('trimming excess can clear an overlap (effective footprint)', () => {
    const a = obj({ id: 'a', x: 200, y: 150, excess: 20 });
    const b = obj({ id: 'b', x: 200, y: 95, excess: 20 });
    const before = computeCollisions({ objects: [a, b], pipes: [], room: ROOM });
    expect(before.badObjects.size).toBe(2);
    const after = computeCollisions({ objects: [{ ...a, trimExcess: true }, b], pipes: [], room: ROOM });
    expect(after.badObjects.size).toBe(0);
  });
});
