// Geometry helpers. All world coordinates are in centimetres (cm).
// Objects/pipes are oriented bounding boxes (OBB) centred on (x, y).

export const deg2rad = (d) => (d * Math.PI) / 180;

// Return the 4 world-space corners of an OBB centred on (x, y).
// width runs along the local X axis, depth along local Y, rotation in degrees.
export function obbCorners({ x, y, width, depth, rotation = 0 }) {
  const hw = width / 2;
  const hd = depth / 2;
  const a = deg2rad(rotation);
  const cos = Math.cos(a);
  const sin = Math.sin(a);
  const local = [
    [-hw, -hd],
    [hw, -hd],
    [hw, hd],
    [-hw, hd],
  ];
  return local.map(([lx, ly]) => ({
    x: x + lx * cos - ly * sin,
    y: y + lx * sin + ly * cos,
  }));
}

// Axis-aligned bounding box of a set of points.
export function aabbOfPoints(points) {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const p of points) {
    if (p.x < minX) minX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.x > maxX) maxX = p.x;
    if (p.y > maxY) maxY = p.y;
  }
  return { minX, minY, maxX, maxY, width: maxX - minX, height: maxY - minY };
}

// Separating Axis Theorem overlap test for two convex polygons (corner arrays).
// Uses `<=` so edges that merely TOUCH (sit flush) are treated as separated —
// only a real overlap (penetration) counts. `eps` adds a tiny float guard.
export function polygonsOverlap(cornersA, cornersB, eps = 0.01) {
  const polys = [cornersA, cornersB];
  for (const poly of polys) {
    for (let i = 0; i < poly.length; i++) {
      const p1 = poly[i];
      const p2 = poly[(i + 1) % poly.length];
      // axis = normal of the edge
      const axis = { x: -(p2.y - p1.y), y: p2.x - p1.x };
      const len = Math.hypot(axis.x, axis.y) || 1;
      axis.x /= len;
      axis.y /= len;

      let [minA, maxA] = project(cornersA, axis);
      let [minB, maxB] = project(cornersB, axis);
      if (maxA <= minB + eps || maxB <= minA + eps) return false; // touching counts as separated
    }
  }
  return true;
}

function project(corners, axis) {
  let min = Infinity;
  let max = -Infinity;
  for (const c of corners) {
    const dot = c.x * axis.x + c.y * axis.y;
    if (dot < min) min = dot;
    if (dot > max) max = dot;
  }
  return [min, max];
}

// Ray-casting point-in-polygon test.
export function pointInPolygon(pt, polygon) {
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const xi = polygon[i].x;
    const yi = polygon[i].y;
    const xj = polygon[j].x;
    const yj = polygon[j].y;
    const intersect =
      yi > pt.y !== yj > pt.y &&
      pt.x < ((xj - xi) * (pt.y - yi)) / (yj - yi) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

// True if every corner of the OBB lies inside the polygon (object fully fits).
export function obbInsidePolygon(corners, polygon) {
  return corners.every((c) => pointInPolygon(c, polygon));
}

// Distance from point to segment, plus the projected point and parameter t [0,1].
export function projectPointOnSegment(p, a, b) {
  const abx = b.x - a.x;
  const aby = b.y - a.y;
  const lenSq = abx * abx + aby * aby || 1;
  let t = ((p.x - a.x) * abx + (p.y - a.y) * aby) / lenSq;
  t = Math.max(0, Math.min(1, t));
  const proj = { x: a.x + t * abx, y: a.y + t * aby };
  const dist = Math.hypot(p.x - proj.x, p.y - proj.y);
  return { t, proj, dist };
}

// Point a given distance along a wall segment, offset perpendicular (into room).
export function pointAlongSegment(a, b, distance) {
  const len = Math.hypot(b.x - a.x, b.y - a.y) || 1;
  const t = distance / len;
  return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
}

export function segmentLength(a, b) {
  return Math.hypot(b.x - a.x, b.y - a.y);
}

export function segmentAngleDeg(a, b) {
  return (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI;
}

// Signed area; >0 means counter-clockwise in screen coords (y-down).
export function polygonSignedArea(points) {
  let area = 0;
  for (let i = 0; i < points.length; i++) {
    const a = points[i];
    const b = points[(i + 1) % points.length];
    area += a.x * b.y - b.x * a.y;
  }
  return area / 2;
}

export const round = (n, dp = 0) => {
  const f = 10 ** dp;
  return Math.round(n * f) / f;
};

export const snap = (value, step) => (step > 0 ? Math.round(value / step) * step : value);

// ---- excess-aware footprint ----------------------------------------------
// Trimmable excess can sit on the BACK (local -Y), LEFT (-X) and RIGHT (+X)
// — never the front face. `excess` (legacy single number) is treated as back.
export function excessOf(o) {
  return {
    back: Math.max(0, Math.min(o.excessBack ?? o.excess ?? 0, o.depth || 0)),
    left: Math.max(0, o.excessLeft ?? 0),
    right: Math.max(0, o.excessRight ?? 0),
  };
}

// How much (cm) is cut off each trimmable side. `o.trim = { back, left, right }`
// holds per-side amounts; each is clamped to that side's available excess.
// Back-compat: a boolean true means "cut the whole excess"; the legacy
// `o.trimExcess` boolean means "cut every side's whole excess".
export function trimAmounts(o) {
  const ex = excessOf(o);
  const t = o.trim;
  const one = (side) => {
    if (t && typeof t === 'object' && t[side] !== undefined) {
      const v = t[side];
      const n = typeof v === 'boolean' ? (v ? ex[side] : 0) : Number(v) || 0;
      return Math.max(0, Math.min(n, ex[side]));
    }
    return o.trimExcess ? ex[side] : 0;
  };
  return { back: one('back'), left: one('left'), right: one('right') };
}

// Which trimmable sides have any cut (derived boolean view).
export function trimmedSides(o) {
  const c = trimAmounts(o);
  return { back: c.back > 0, left: c.left > 0, right: c.right > 0 };
}

// The physical footprint with the cut amounts removed.
// (x,y) stays the centre of the FULL box; the effective box shrinks and its
// centre shifts toward the front / away from trimmed sides.
export function effectiveObb(o) {
  const { back, left, right } = trimAmounts(o);
  if (!back && !left && !right) {
    return { x: o.x, y: o.y, width: o.width, depth: o.depth, rotation: o.rotation || 0 };
  }
  const dxLocal = (left - right) / 2; // removing left shifts centre +X; right shifts -X
  const dyLocal = back / 2; // removing back shifts centre toward front (+Y)
  const a = deg2rad(o.rotation || 0);
  return {
    x: o.x + dxLocal * Math.cos(a) - dyLocal * Math.sin(a),
    y: o.y + dxLocal * Math.sin(a) + dyLocal * Math.cos(a),
    width: Math.max(1, o.width - left - right),
    depth: Math.max(1, o.depth - back),
    rotation: o.rotation || 0,
  };
}

// Clear gaps between neighbouring units on the same stacking layer. Returns a
// dimension segment per facing pair (horizontal + vertical), skipping pairs
// that have another unit between them. Uses each unit's effective footprint.
export function computeUnitGaps(objects, { maxGap = 250, minOverlap = 5 } = {}) {
  const boxes = objects.map((o) => ({ id: o.id, layer: o.layer || 'floor', ...aabbOfPoints(obbCorners(effectiveObb(o))) }));
  const same = (a, b) => a.layer === b.layer;
  const segs = [];
  for (let i = 0; i < boxes.length; i++) {
    for (let j = 0; j < boxes.length; j++) {
      if (i === j) continue;
      const a = boxes[i];
      const b = boxes[j];
      if (!same(a, b)) continue;
      // horizontal: B to the right of A, y-ranges overlap
      const yo = Math.min(a.maxY, b.maxY) - Math.max(a.minY, b.minY);
      const xgap = b.minX - a.maxX;
      if (yo >= minOverlap && xgap > 0.5 && xgap <= maxGap) {
        const between = boxes.some((c) => c !== a && c !== b && same(a, c) &&
          Math.min(a.maxY, c.maxY) - Math.max(a.minY, c.minY) > minOverlap && c.maxX > a.maxX + 0.5 && c.minX < b.minX - 0.5);
        if (!between) {
          const y = (Math.max(a.minY, b.minY) + Math.min(a.maxY, b.maxY)) / 2;
          segs.push({ x1: a.maxX, x2: b.minX, y1: y, y2: y, val: xgap, horiz: true });
        }
      }
      // vertical: B below A, x-ranges overlap
      const xo = Math.min(a.maxX, b.maxX) - Math.max(a.minX, b.minX);
      const ygap = b.minY - a.maxY;
      if (xo >= minOverlap && ygap > 0.5 && ygap <= maxGap) {
        const between = boxes.some((c) => c !== a && c !== b && same(a, c) &&
          Math.min(a.maxX, c.maxX) - Math.max(a.minX, c.minX) > minOverlap && c.maxY > a.maxY + 0.5 && c.minY < b.minY - 0.5);
        if (!between) {
          const x = (Math.max(a.minX, b.minX) + Math.min(a.maxX, b.maxX)) / 2;
          segs.push({ x1: x, x2: x, y1: a.maxY, y2: b.minY, val: ygap, horiz: false });
        }
      }
    }
  }
  return segs;
}

export function effectiveDepth(o) {
  return o.depth - trimAmounts(o).back;
}

// The slivers removed when the current cuts are detached — one piece per cut
// side, partitioned so corners aren't double-counted (back takes the corners).
export function offcutPieces(o) {
  const c = trimAmounts(o);
  const pieces = [];
  if (c.back > 0) pieces.push({ side: 'back', width: o.width, depth: c.back });
  if (c.left > 0) pieces.push({ side: 'left', width: c.left, depth: Math.max(1, o.depth - c.back) });
  if (c.right > 0) pieces.push({ side: 'right', width: c.right, depth: Math.max(1, o.depth - c.back) });
  return pieces;
}

export function centroidOfPoints(points) {
  return {
    x: points.reduce((s, p) => s + p.x, 0) / points.length,
    y: points.reduce((s, p) => s + p.y, 0) / points.length,
  };
}

// Offset a simple polygon OUTWARD (away from its centroid) by `dist`, using a
// mitre join at each vertex. Used to build wall thickness while keeping the
// original polygon as the exact inner face.
export function offsetPolygonOutward(points, dist) {
  const n = points.length;
  const c = centroidOfPoints(points);
  const outNormals = [];
  for (let i = 0; i < n; i++) {
    const a = points[i];
    const b = points[(i + 1) % n];
    let nx = -(b.y - a.y);
    let ny = b.x - a.x;
    const len = Math.hypot(nx, ny) || 1;
    nx /= len;
    ny /= len;
    const mx = (a.x + b.x) / 2;
    const my = (a.y + b.y) / 2;
    // ensure the normal points away from the centroid (outward)
    if ((mx + nx - c.x) ** 2 + (my + ny - c.y) ** 2 < (mx - c.x) ** 2 + (my - c.y) ** 2) {
      nx = -nx;
      ny = -ny;
    }
    outNormals.push({ x: nx, y: ny });
  }
  const out = [];
  for (let i = 0; i < n; i++) {
    const n1 = outNormals[(i - 1 + n) % n]; // edge ending at vertex i
    const n2 = outNormals[i]; // edge starting at vertex i
    const denom = 1 + (n1.x * n2.x + n1.y * n2.y);
    const k = denom > 0.1 ? dist / denom : dist; // clamp very sharp corners
    out.push({ x: points[i].x + (n1.x + n2.x) * k, y: points[i].y + (n1.y + n2.y) * k });
  }
  return out;
}

// Inward (room-facing) normal + the rotation that puts a unit's back against
// the wall a->b (front facing into the room).
export function wallPlacement(a, b, centroid) {
  let nx = -(b.y - a.y);
  let ny = b.x - a.x;
  const len = Math.hypot(nx, ny) || 1;
  nx /= len;
  ny /= len;
  const mx = (a.x + b.x) / 2;
  const my = (a.y + b.y) / 2;
  if ((mx + nx - centroid.x) ** 2 + (my + ny - centroid.y) ** 2 > (mx - centroid.x) ** 2 + (my - centroid.y) ** 2) {
    nx = -nx;
    ny = -ny;
  }
  const rotation = (Math.atan2(-nx, ny) * 180) / Math.PI;
  return { nx, ny, rotation };
}

// Snap an object's back flush against the nearest wall to `point`.
// Returns the full-box {x, y, rotation} to store.
export function snapObjectToWall(obj, room, point, inset = 1) {
  const pts = room.points;
  const centroid = centroidOfPoints(pts);
  let best = null;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % pts.length];
    const { proj, dist } = projectPointOnSegment(point, a, b);
    if (!best || dist < best.dist) best = { a, b, proj, dist };
  }
  const { nx, ny, rotation } = wallPlacement(best.a, best.b, centroid);
  const trimmedExcess = trimAmounts(obj).back;
  const effDepth = obj.depth - trimmedExcess;
  const cx = best.proj.x + nx * (effDepth / 2 + inset);
  const cy = best.proj.y + ny * (effDepth / 2 + inset);
  const a = deg2rad(rotation);
  // convert effective centre back to the stored full-box centre
  const x = trimmedExcess ? cx + (trimmedExcess / 2) * Math.sin(a) : cx;
  const y = trimmedExcess ? cy - (trimmedExcess / 2) * Math.cos(a) : cy;
  return { x, y, rotation };
}
