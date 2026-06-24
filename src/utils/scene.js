import { obbCorners, polygonsOverlap, obbInsidePolygon, effectiveObb } from './geometry';

// tiny inset (cm) so a box sitting flush ON the room boundary still reads as
// "inside" (ray-casting is unreliable exactly on an edge). Not a real tolerance.
const ROOM_EPS = 0.1;

// pull a polygon's corners slightly toward a centre point (cm).
function shrink(corners, c, d) {
  return corners.map((p) => {
    const dx = c.x - p.x;
    const dy = c.y - p.y;
    const len = Math.hypot(dx, dy) || 1;
    const t = Math.min(1, d / len);
    return { x: p.x + dx * t, y: p.y + dy * t };
  });
}

// Do two vertical ranges [bottom, top] overlap?
function vOverlap(aEl, aH, bEl, bH) {
  const aBottom = aEl ?? 0;
  const aTop = aBottom + (aH ?? 0);
  const bBottom = bEl ?? 0;
  const bTop = bBottom + (bH ?? 0);
  return aBottom < bTop && bBottom < aTop;
}

// Given the scene, compute:
//  - pipeHits: Set of pipe ids that have an object on top of them
//  - badObjects: Set of object ids that don't fit (outside room OR overlapping another object)
//  - objectPipeHits: Set of object ids sitting on a pipe (for info)
export function computeCollisions({ objects, pipes, room, visibleLayers }) {
  const objCorners = objects
    // bucketed units aren't in the room; hidden layers aren't considered either
    .filter((o) => !o.unused && (!visibleLayers || visibleLayers[o.layer || 'floor'] !== false))
    .map((o) => {
      const eff = effectiveObb(o);
      return { id: o.id, corners: obbCorners(eff), center: { x: eff.x, y: eff.y }, o };
    });
  // expand multi-section pipes into one OBB per segment
  const pipeCorners = [];
  for (const p of pipes) {
    if (Array.isArray(p.path) && p.path.length >= 2) {
      for (let i = 0; i < p.path.length - 1; i++) {
        const a = p.path[i];
        const b = p.path[i + 1];
        const len = Math.hypot(b.x - a.x, b.y - a.y);
        if (len < 0.5) continue;
        pipeCorners.push({
          id: p.id,
          // length runs ALONG the segment (local X), thickness across it (local Y)
          corners: obbCorners({
            x: (a.x + b.x) / 2,
            y: (a.y + b.y) / 2,
            width: len,
            depth: p.width,
            rotation: (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI,
          }),
          p,
        });
      }
    } else {
      pipeCorners.push({ id: p.id, corners: obbCorners(p), p });
    }
  }

  const pipeHits = new Set();
  const badObjects = new Set();
  const objectPipeHits = new Set();

  // object vs room boundary (corners pulled in a hair so flush-to-wall is OK)
  for (const o of objCorners) {
    if (!obbInsidePolygon(shrink(o.corners, o.center, ROOM_EPS), room.points)) {
      badObjects.add(o.id);
    }
  }

  // object vs object — only a real clash if they share a layer AND overlap in
  // footprint AND in height. Different layers (e.g. a worktop on top of a base
  // unit, or a wall unit above) are MEANT to stack, so they never clash.
  for (let i = 0; i < objCorners.length; i++) {
    for (let j = i + 1; j < objCorners.length; j++) {
      const a = objCorners[i];
      const b = objCorners[j];
      const sameLayer = (a.o.layer || 'floor') === (b.o.layer || 'floor');
      if (
        sameLayer &&
        polygonsOverlap(a.corners, b.corners) &&
        vOverlap(a.o.elevation, a.o.height, b.o.elevation, b.o.height)
      ) {
        badObjects.add(a.id);
        badObjects.add(b.id);
      }
    }
  }

  // object vs pipe — highlight the PIPE. A real clash needs the unit's footprint
  // to overlap the pipe in plan (xy) AND their height bands to overlap, so e.g. a
  // worktop above a low pipe (or a base unit under a high pipe) does NOT flag.
  for (const o of objCorners) {
    for (const p of pipeCorners) {
      if (
        polygonsOverlap(o.corners, p.corners) &&
        vOverlap(o.o.elevation, o.o.height, p.p.elevation, p.p.height)
      ) {
        pipeHits.add(p.id);
        objectPipeHits.add(o.id);
      }
    }
  }

  return { pipeHits, badObjects, objectPipeHits };
}
