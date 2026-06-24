// Auto-arrange ("shuffle"): place unlocked units back-to-wall around the room,
// fitting as many as possible. Each stacking layer (floor / worktop / wall) is
// packed independently — they don't collide with each other — so worktops sit
// over the base run and wall units run up high. Avoids:
//   - door openings AND the quarter-disc each door sweeps through (swing)
//   - windows where the unit's height band overlaps the window
//   - pipes and locked units (vertical-aware)
// A unit may be rotated 90° to fit a tighter gap, and may eat into its own
// trimmable back excess. Locked units are never moved; finished edges preferred exposed.
import {
  obbCorners,
  polygonsOverlap,
  obbInsidePolygon,
  segmentLength,
  wallPlacement,
  centroidOfPoints,
  deg2rad,
} from './geometry';

const DOOR_CLEARANCE = 15;
const STEP = 5;
const GAP = 0;
const WALL_INSET = 1;
const LAYER_ORDER = ['floor', 'worktop', 'wall'];

const vOverlap = (e1, h1, e2, h2) => (e1 ?? 0) < (e2 ?? 0) + (h2 ?? 0) && (e2 ?? 0) < (e1 ?? 0) + (h1 ?? 0);

// fixed obstacle pieces (same-layer locked units + pipes), each with a height band
function obstacleParts(objects, pipes, layer, wallHeight) {
  const parts = [];
  for (const o of objects) {
    if (o.locked && (o.layer || 'floor') === layer) {
      parts.push({ corners: obbCorners(o), e: o.elevation || 0, h: o.height || 0 });
    }
  }
  for (const p of pipes) {
    const e = p.elevation || 0;
    const h = p.height ?? wallHeight;
    if (Array.isArray(p.path) && p.path.length >= 2) {
      for (let i = 0; i < p.path.length - 1; i++) {
        const a = p.path[i];
        const b = p.path[i + 1];
        const len = Math.hypot(b.x - a.x, b.y - a.y);
        if (len < 0.5) continue;
        parts.push({
          // length ALONG the segment (local X), thickness across it (local Y)
          corners: obbCorners({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, width: len, depth: p.width, rotation: (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI }),
          e,
          h,
        });
      }
    } else {
      parts.push({ corners: obbCorners(p), e, h });
    }
  }
  return parts;
}

// The quarter-disc each in-swinging door sweeps through, as a convex fan polygon
// (centred on the hinge, radius = door width). Units must keep clear of it.
function doorSwingParts(fixtures, room) {
  const pts = room.points;
  const cen = centroidOfPoints(pts);
  const parts = [];
  for (const f of fixtures) {
    if (f.type !== 'door' || f.swing === 'out') continue;
    const a = pts[f.wallIndex];
    const b = pts[(f.wallIndex + 1) % pts.length];
    const L = segmentLength(a, b) || 1;
    const tx = (b.x - a.x) / L;
    const ty = (b.y - a.y) / L; // unit vector along the wall a->b
    let nx = -ty;
    let ny = tx; // wall normal, flipped to point into the room
    const mx = (a.x + b.x) / 2;
    const my = (a.y + b.y) / 2;
    if ((mx + nx - cen.x) ** 2 + (my + ny - cen.y) ** 2 > (mx - cen.x) ** 2 + (my - cen.y) ** 2) {
      nx = -nx;
      ny = -ny;
    }
    const off = Math.min(f.offset, Math.max(0, L - f.width));
    const hingeAlong = f.hinge === 'right' ? off + f.width : off;
    const latchSign = f.hinge === 'right' ? -1 : 1; // hinge -> latch direction along wall
    const H = { x: a.x + tx * hingeAlong, y: a.y + ty * hingeAlong };
    const r = f.width;
    const poly = [H];
    const N = 6;
    for (let k = 0; k <= N; k++) {
      const th = (Math.PI / 2) * (k / N); // 0 = closed (along wall), 90° = open (into room)
      const dx = Math.cos(th) * latchSign * tx + Math.sin(th) * nx;
      const dy = Math.cos(th) * latchSign * ty + Math.sin(th) * ny;
      poly.push({ x: H.x + r * dx, y: H.y + r * dy });
    }
    parts.push({ corners: poly, e: f.sill ?? 0, h: f.height ?? 200 });
  }
  return parts;
}

function packLayer(units, { pts, centroid, fixtures, parts, preferTrim, wallHeight = 240, slopes = [] }) {
  const queue = [...units];
  const updates = [];
  const placedCorners = [];

  for (let i = 0; i < pts.length && queue.length; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % pts.length];
    const L = segmentLength(a, b);
    const { nx, ny, rotation } = wallPlacement(a, b, centroid);
    const ra = deg2rad(rotation);

    const doorIntervals = fixtures
      .filter((f) => f.type === 'door' && f.wallIndex === i)
      .map((f) => [f.offset - DOOR_CLEARANCE, f.offset + f.width + DOOR_CLEARANCE]);
    const windows = fixtures
      .filter((f) => f.type === 'window' && f.wallIndex === i)
      .map((f) => ({ s: f.offset, e: f.offset + f.width, sill: f.sill ?? 90, top: (f.sill ?? 90) + (f.height ?? 120) }));

    const blocked = (s, w) => doorIntervals.some(([ds, de]) => s < de && s + w > ds);
    const overWindow = (s, w, u) =>
      windows.some((win) => s < win.e && s + w > win.s && vOverlap(u.elevation || 0, u.height || 0, win.sill, win.top - win.sill));

    // Placement candidates for a unit against this wall, in preference order:
    // its natural back-to-wall pose (optionally trimmed to its effective
    // footprint), then a 90°-rotated pose so it can be turned to fit a tighter
    // gap. Trimming removes ALL trimmable sides (back/left/right) and is offered
    // for EVERY unit — cabinets and surfaces alike.
    const candidatesFor = (u) => {
      const W = u.width;
      const D = u.depth;
      const exB = Math.max(0, Math.min(u.excessBack ?? u.excess ?? 0, D));
      const exL = Math.max(0, u.excessLeft ?? 0);
      const exR = Math.max(0, u.excessRight ?? 0);
      const anyExcess = exB > 0 || exL > 0 || exR > 0;
      const list = [];
      const natTries = anyExcess ? (preferTrim ? [true, false] : [false, true]) : [false];
      for (const trim of natTries) {
        list.push({
          rot: rotation,
          along: trim ? Math.max(1, W - exL - exR) : W,
          into: trim ? Math.max(1, D - exB) : D,
          trim,
          // which faces get cut off (only sides that actually have excess)
          trimSides: trim
            ? { back: exB > 0, left: exL > 0, right: exR > 0 }
            : { back: false, left: false, right: false },
          rotated: false,
          // local offset of the effective centre from the full-box centre
          shift: trim ? { dx: (exL - exR) / 2, dy: exB / 2 } : { dx: 0, dy: 0 },
        });
      }
      if (Math.abs(W - D) > 0.5)
        list.push({ rot: rotation + 90, along: D, into: W, trim: false, trimSides: { back: false, left: false, right: false }, rotated: true, shift: { dx: 0, dy: 0 } });
      return list;
    };
    const fitsHere = (u, cursor, c) =>
      cursor + c.along <= L && !blocked(cursor, c.along) && !overWindow(cursor, c.along, u);

    let cursor = 0;
    let guard = 0;
    let placedOnWall = 0;
    while (queue.length && cursor < L && guard++ < 1000) {
      const isStart = placedOnWall === 0;
      const reqRemain = queue.some((u) => u.required);
      const eligible = queue.filter((u, qi) => {
        u._qi = qi;
        if (reqRemain && !u.required) return false;
        return candidatesFor(u).some((c) => fitsHere(u, cursor, c));
      });
      if (!eligible.length) {
        if (!queue.some((u) => cursor + Math.min(u.width, u.depth) <= L)) break;
        cursor += STEP;
        continue;
      }
      const penalty = (u) => {
        const fe = u.finishedEdges || {};
        const willEnd = L - (cursor + u.width) < 30;
        return (isStart && !fe.left ? 1 : 0) + (willEnd && !fe.right ? 1 : 0);
      };
      eligible.sort((x, y2) => penalty(x) - penalty(y2) || x._qi - y2._qi);
      const unit = eligible[0];
      const top = (unit.elevation || 0) + (unit.height || 0);

      let committed = false;
      for (const c of candidatesFor(unit)) {
        if (committed) break;
        if (!fitsHere(unit, cursor, c)) continue;
        const s = cursor + c.along / 2;
        const wallX = a.x + (b.x - a.x) * (s / L);
        const wallY = a.y + (b.y - a.y) * (s / L);
        const effCx = wallX + nx * (c.into / 2 + WALL_INSET);
        const effCy = wallY + ny * (c.into / 2 + WALL_INSET);
        const corners = c.rotated
          ? obbCorners({ x: effCx, y: effCy, width: unit.width, depth: unit.depth, rotation: c.rot })
          : obbCorners({ x: effCx, y: effCy, width: c.along, depth: c.into, rotation: c.rot });

        const insideRoom = obbInsidePolygon(corners, pts);
        const hitsFixed = parts.some(
          (pt) => vOverlap(unit.elevation || 0, unit.height || 0, pt.e, pt.h) && polygonsOverlap(corners, pt.corners)
        );
        const hitsPlaced = placedCorners.some((cc) => polygonsOverlap(corners, cc));
        // enough headroom (height dimension): the unit must fit under the wall
        // height, and under any sloped ceiling it would sit beneath.
        const headOK =
          top <= wallHeight + 0.5 &&
          slopes.every((sl) => !polygonsOverlap(corners, sl.corners) || top <= sl.lowHeight + 0.5);
        if (!insideRoom || hitsFixed || hitsPlaced || !headOK) continue;

        // store the FULL-box centre (effective centre minus the trim shift)
        const fx = effCx - (c.shift.dx * Math.cos(ra) - c.shift.dy * Math.sin(ra));
        const fy = effCy - (c.shift.dx * Math.sin(ra) + c.shift.dy * Math.cos(ra));
        updates.push({ id: unit.id, x: fx, y: fy, rotation: c.rot, trimExcess: c.trim, trim: c.trimSides });
        placedCorners.push(corners);
        queue.splice(queue.indexOf(unit), 1);
        placedOnWall += 1;
        cursor += c.along + GAP;
        committed = true;
        break;
      }
      if (!committed) cursor += STEP;
    }
  }

  return { updates, unplaced: queue.map((u) => u.id) };
}

export function shuffleLayout({ room, objects, pipes, fixtures, preferTrim = false }) {
  const pts = room.points;
  const centroid = centroidOfPoints(pts);
  const wallHeight = room.wallHeight ?? 240;

  const sortUnits = (arr) =>
    [...arr].sort(
      (u, v) =>
        (v.required ? 1 : 0) - (u.required ? 1 : 0) ||
        (u.height || 0) - (v.height || 0) ||
        v.width - u.width
    );

  let updates = [];
  let unplaced = [];
  let total = 0;

  const swing = doorSwingParts(fixtures, room);
  // sloped ceilings (e.g. under a staircase) — reduce available headroom
  const slopes = fixtures
    .filter((f) => f.type === 'slope')
    .map((sl) => ({
      corners: obbCorners({ x: sl.x, y: sl.y, width: sl.width, depth: sl.length ?? sl.depth ?? sl.width, rotation: sl.rotation || 0 }),
      lowHeight: sl.lowHeight ?? sl.height ?? wallHeight,
    }));

  for (const layer of LAYER_ORDER) {
    const units = sortUnits(objects.filter((o) => !o.locked && (o.layer || 'floor') === layer));
    if (!units.length) continue;
    total += units.length;
    const parts = obstacleParts(objects, pipes, layer, wallHeight).concat(swing);
    const res = packLayer(units, { pts, centroid, fixtures, parts, preferTrim, wallHeight, slopes });
    updates = updates.concat(res.updates);
    unplaced = unplaced.concat(res.unplaced);
  }

  const placedIds = new Set(updates.map((u) => u.id));
  const requiredMissing = objects.filter((o) => !o.locked && o.required && !placedIds.has(o.id)).length;
  return { updates, placed: updates.length, total, requiredMissing, unplaced };
}
