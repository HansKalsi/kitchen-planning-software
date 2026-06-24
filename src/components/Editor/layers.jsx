import { memo } from 'react';
import { fixtureGeometry } from '../../store/useStore';
import { segmentLength, projectPointOnSegment, deg2rad, offsetPolygonOutward, excessOf, trimAmounts, computeUnitGaps } from '../../utils/geometry';

const WALL_T_2D = 8; // wall thickness in cm (drawn outside the inner polygon)

// is a hex colour blue-ish? (used to pick a contrasting swing-area colour)
function isBlueish(hex) {
  if (!hex || hex[0] !== '#' || hex.length < 7) return false;
  const r = parseInt(hex.slice(1, 3), 16);
  const g = parseInt(hex.slice(3, 5), 16);
  const b = parseInt(hex.slice(5, 7), 16);
  return b > 120 && b >= r + 25 && b >= g - 10;
}

const WALL = '#2c3036';
const C_PIPE = '#f59f00';
const C_PIPE_HIT = '#e03131';
const C_SEL = '#12b886';
const C_BAD = '#e03131';
const C_EXCESS = '#41557a'; // deep bluey-grey for trimmable excess
const C_FINISH = '#e8a33d'; // amber accent for finished edges

function centroid(points) {
  const n = points.length;
  return {
    x: points.reduce((a, p) => a + p.x, 0) / n,
    y: points.reduce((a, p) => a + p.y, 0) / n,
  };
}

// =================== ROOM (walls, vertices, fixtures) ===================
export function RoomLayer({
  room,
  fixtures,
  ui,
  selected,
  px,
  select,
  onVertexDown,
  onEdgeAdd,
  onFixtureDown,
  toWorld,
}) {
  const pts = room.points;
  const c = centroid(pts);

  const polyStr = pts.map((p) => `${p.x},${p.y}`).join(' ');
  // wall band: outer edge offset outward; inner edge = room polygon (exact dims).
  // Walls thicken to fit any door/window inset (ledge / reveal depth).
  const wallT2d = Math.max(WALL_T_2D, ...fixtures.filter((f) => f.type !== 'slope').map((f) => f.inset || 0));
  const outer = offsetPolygonOutward(pts, wallT2d);
  const toPath = (poly) => poly.map((p, i) => `${i ? 'L' : 'M'}${p.x} ${p.y}`).join(' ') + ' Z';
  const wallBand = `${toPath(outer)} ${toPath(pts)}`;

  return (
    <g>
      {/* floor fill */}
      <polygon points={polyStr} fill="#ffffff" stroke="none" />

      {/* grid — cell size follows the snap step */}
      <RoomGrid points={pts} scale={1 / px(1)} step={ui.snapStep} show={ui.showGrid} />

      {/* walls — a band sitting OUTSIDE the inner dimensions */}
      <path d={wallBand} fill={WALL} fillRule="evenodd" stroke={WALL} strokeWidth={px(0.5)} strokeLinejoin="round" />

      {/* wall length labels */}
      {ui.measure?.wallLengths !== false && pts.map((a, i) => {
        const b = pts[(i + 1) % pts.length];
        const len = segmentLength(a, b);
        const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
        // outward normal (away from centroid)
        let nx = -(b.y - a.y);
        let ny = b.x - a.x;
        const nlen = Math.hypot(nx, ny) || 1;
        nx /= nlen;
        ny /= nlen;
        if ((mid.x + nx - c.x) ** 2 + (mid.y + ny - c.y) ** 2 < (mid.x - c.x) ** 2 + (mid.y - c.y) ** 2) {
          nx = -nx;
          ny = -ny;
        }
        const off = px(14) + wallT2d + 6; // clear of the wall band
        return (
          <text
            key={`len-${i}`}
            x={mid.x + nx * off}
            y={mid.y + ny * off}
            fontSize={px(12)}
            fill="#868e96"
            textAnchor="middle"
            dominantBaseline="middle"
          >
            {len.toFixed(0)} cm
          </text>
        );
      })}

      {/* doors & windows (slopes are rendered free-positioned in the editor) */}
      {fixtures.filter((f) => f.type !== 'slope').map((f) => (
        <FixtureShape
          key={f.id}
          room={room}
          fixture={f}
          fixtures={fixtures}
          measure={ui.measure}
          px={px}
          selected={selected?.type === 'fixture' && selected.id === f.id}
          onDown={(e) => onFixtureDown(f, e)}
        />
      ))}

      {/* room edit mode: vertices + edge add buttons */}
      {ui.roomEditMode && (
        <g>
          {pts.map((a, i) => {
            const b = pts[(i + 1) % pts.length];
            const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
            return (
              <g key={`edge-${i}`}>
                {/* invisible thick hit line for adding a point via double-click */}
                <line
                  className="edge-hit"
                  x1={a.x}
                  y1={a.y}
                  x2={b.x}
                  y2={b.y}
                  stroke="transparent"
                  strokeWidth={px(16)}
                  onDoubleClick={(e) => {
                    e.stopPropagation();
                    const w = toWorld(e.clientX, e.clientY);
                    const { proj } = projectPointOnSegment(w, a, b);
                    onEdgeAdd(i, proj);
                  }}
                />
                {/* + button at midpoint */}
                <g
                  className="handle edge-add"
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    onEdgeAdd(i, mid);
                  }}
                >
                  <circle cx={mid.x} cy={mid.y} r={px(9)} fill="#fff" stroke={C_SEL} strokeWidth={px(1.5)} />
                  <line x1={mid.x - px(4)} y1={mid.y} x2={mid.x + px(4)} y2={mid.y} stroke={C_SEL} strokeWidth={px(1.5)} />
                  <line x1={mid.x} y1={mid.y - px(4)} x2={mid.x} y2={mid.y + px(4)} stroke={C_SEL} strokeWidth={px(1.5)} />
                </g>
              </g>
            );
          })}
          {pts.map((p, i) => {
            const isSel = selected?.type === 'vertex' && selected.index === i;
            return (
              <circle
                key={`v-${i}`}
                className="vertex-handle"
                cx={p.x}
                cy={p.y}
                r={px(7)}
                fill={isSel ? C_SEL : '#fff'}
                stroke={C_SEL}
                strokeWidth={px(2)}
                onPointerDown={(e) => {
                  e.stopPropagation();
                  select({ type: 'vertex', index: i });
                  onVertexDown(i, e);
                }}
              />
            );
          })}
        </g>
      )}
    </g>
  );
}

// Grid drawn across the room bounding box. Cell size follows the snap step
// (so the visible grid matches what dragging snaps to). Memoised on primitive
// props so it doesn't re-render as the cursor moves.
const RoomGrid = memo(function RoomGrid({ points, scale, step, show }) {
  if (!show) return null;
  const pxv = (v) => v / scale;
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const p of points) {
    minX = Math.min(minX, p.x);
    minY = Math.min(minY, p.y);
    maxX = Math.max(maxX, p.x);
    maxY = Math.max(maxY, p.y);
  }
  // base cell on the snap step; keep the line count sane for very fine snaps
  let minor = step > 0 ? step : 10;
  while ((maxX - minX) / minor + (maxY - minY) / minor > 1200) minor *= 2;
  const major = minor < 100 ? Math.round(100 / minor) * minor || 100 : minor;
  const lines = [];
  for (let x = Math.ceil(minX / minor) * minor; x <= maxX; x += minor) {
    const isMajor = Math.abs(x % major) < 0.001;
    lines.push(
      <line key={`gx${x}`} x1={x} y1={minY} x2={x} y2={maxY}
        stroke={isMajor ? '#d8dee3' : '#eef1f3'} strokeWidth={pxv(isMajor ? 1 : 0.6)} />
    );
  }
  for (let y = Math.ceil(minY / minor) * minor; y <= maxY; y += minor) {
    const isMajor = Math.abs(y % major) < 0.001;
    lines.push(
      <line key={`gy${y}`} x1={minX} y1={y} x2={maxX} y2={y}
        stroke={isMajor ? '#d8dee3' : '#eef1f3'} strokeWidth={pxv(isMajor ? 1 : 0.6)} />
    );
  }
  return <g>{lines}</g>;
});

// =================== DOOR / WINDOW ===================
export function FixtureShape({ room, fixture, fixtures, measure = {}, px, selected, onDown }) {
  const geo = fixtureGeometry(room, fixture);
  const { start, end, angle, wallLen } = geo;
  const isDoor = fixture.type === 'door';
  const w = fixture.width;
  // clearance on each side — to the nearest neighbouring door/window on the same
  // wall if there is one, otherwise to the wall corner.
  const spanOf = (f) => {
    const off = Math.min(f.offset, Math.max(0, wallLen - f.width));
    return [off, off + Math.min(f.width, wallLen)];
  };
  const [myS, myE] = spanOf(fixture);
  let leftRef = 0;
  let rightRef = wallLen;
  (fixtures || []).forEach((f) => {
    if (f.id === fixture.id || f.wallIndex !== fixture.wallIndex) return;
    const [s, e] = spanOf(f);
    if (e <= myS + 0.5 && e > leftRef) leftRef = e;
    if (s >= myE - 0.5 && s < rightRef) rightRef = s;
  });
  const leftGap = myS - leftRef;
  const rightGap = rightRef - myE;
  const color = fixture.color || (isDoor ? '#9b6b3f' : '#4dabf7');
  const stroke = selected ? C_SEL : color;

  // which local-Y side is INSIDE the room (for swing direction)
  const rad = (angle * Math.PI) / 180;
  const cen = centroid(room.points);
  const mid = { x: (start.x + end.x) / 2, y: (start.y + end.y) / 2 };
  const localY = { x: -Math.sin(rad), y: Math.cos(rad) };
  const insideSign = (cen.x - mid.x) * localY.x + (cen.y - mid.y) * localY.y > 0 ? 1 : -1;
  const s = (fixture.swing === 'out' ? -1 : 1) * insideSign; // +Y(local) multiplier of the swing
  const hingeX = fixture.hinge === 'right' ? w : 0;
  const otherX = w - hingeX;
  // sample a quarter-circle (radius w, centred on the hinge) from open to closed
  const aOpen = (s * Math.PI) / 2;
  const aClosed = hingeX === 0 ? 0 : Math.PI;
  // sweep the SHORTER way (the real 90° quarter, never the long way round)
  const delta = Math.atan2(Math.sin(aClosed - aOpen), Math.cos(aClosed - aOpen));
  const N = 12;
  const arc = Array.from({ length: N + 1 }, (_, k) => {
    const th = aOpen + (delta * k) / N;
    return `${k ? 'L' : 'M'}${hingeX + w * Math.cos(th)} ${w * Math.sin(th)}`;
  }).join(' ');
  // swing-area highlight: blue, or orange when the door itself is blue
  const swingColor = isBlueish(color) ? '#e8590c' : '#4dabf7';
  const sectorPath = `M ${hingeX} 0 ${arc.replace(/^M/, 'L')} Z`;
  const rIn = Math.max(2, w - px(7));
  const arcInset = Array.from({ length: N + 1 }, (_, k) => {
    const th = aOpen + (delta * k) / N;
    return `${k ? 'L' : 'M'}${hingeX + rIn * Math.cos(th)} ${rIn * Math.sin(th)}`;
  }).join(' ');

  // local frame at `start`, rotated by wall angle
  return (
    <g
      transform={`translate(${start.x},${start.y}) rotate(${angle})`}
      className="handle"
      onPointerDown={onDown}
    >
      {/* gap in wall (white) */}
      <rect x={0} y={-px(5)} width={w} height={px(10)} fill="#fff" />
      {isDoor ? (
        <>
          {/* swing area highlight (filled sector + inset outline) */}
          <path d={sectorPath} fill={swingColor} fillOpacity={0.12} stroke="none" pointerEvents="none" />
          <path d={arcInset} fill="none" stroke={swingColor} strokeWidth={px(1.25)} pointerEvents="none" />
          {/* open leaf from the hinge, swing arc to the latch */}
          <line x1={hingeX} y1={0} x2={hingeX} y2={s * w} stroke={stroke} strokeWidth={px(3)} />
          <path d={arc} fill="none" stroke={stroke} strokeWidth={px(1.5)} strokeDasharray={`${px(4)} ${px(4)}`} />
        </>
      ) : (
        <>
          {/* window: double line */}
          <line x1={0} y1={-px(2.5)} x2={w} y2={-px(2.5)} stroke={stroke} strokeWidth={px(2)} />
          <line x1={0} y1={px(2.5)} x2={w} y2={px(2.5)} stroke={stroke} strokeWidth={px(2)} />
        </>
      )}
      <text x={w / 2} y={px(18)} fontSize={px(11)} fill="#868e96" textAnchor="middle">
        {fixture.type} {w}cm
      </text>

      {/* inset (ledge / reveal) label */}
      {measure.insets !== false && (fixture.inset || 0) > 0 && (
        <text x={w / 2} y={px(30)} fontSize={px(9)} fill="#868e96" textAnchor="middle" pointerEvents="none">
          inset {Math.round(fixture.inset)}cm
        </text>
      )}

      {/* clearance to the wall corners on each side */}
      {measure.fixtureGaps !== false && leftGap > 3 && (
        <g pointerEvents="none">
          <line x1={-leftGap} y1={px(9)} x2={0} y2={px(9)} stroke="#adb5bd" strokeWidth={px(0.75)} />
          <line x1={-leftGap} y1={px(6)} x2={-leftGap} y2={px(12)} stroke="#adb5bd" strokeWidth={px(0.75)} />
          <line x1={0} y1={px(6)} x2={0} y2={px(12)} stroke="#adb5bd" strokeWidth={px(0.75)} />
          <text x={-leftGap / 2} y={px(8)} fontSize={px(9)} fill="#868e96" textAnchor="middle">
            {Math.round(leftGap)}
          </text>
        </g>
      )}
      {measure.fixtureGaps !== false && rightGap > 3 && (
        <g pointerEvents="none">
          <line x1={w} y1={px(9)} x2={w + rightGap} y2={px(9)} stroke="#adb5bd" strokeWidth={px(0.75)} />
          <line x1={w} y1={px(6)} x2={w} y2={px(12)} stroke="#adb5bd" strokeWidth={px(0.75)} />
          <line x1={w + rightGap} y1={px(6)} x2={w + rightGap} y2={px(12)} stroke="#adb5bd" strokeWidth={px(0.75)} />
          <text x={w + rightGap / 2} y={px(8)} fontSize={px(9)} fill="#868e96" textAnchor="middle">
            {Math.round(rightGap)}
          </text>
        </g>
      )}
    </g>
  );
}

// =================== PIPE (fixed obstacle) ===================
export function PipeShape({ pipe, px, hit, selected, onDown, onRotateDown, onPointDown, onAddBend, showLabel = true }) {
  const { x, y, width, depth, rotation } = pipe;
  const hw = width / 2;
  const hd = depth / 2;
  const color = hit ? C_PIPE_HIT : C_PIPE;

  // ---- multi-section pipe (turning run) ----
  if (Array.isArray(pipe.path) && pipe.path.length >= 2) {
    const pts = pipe.path;
    const d = pts.map((p, i) => `${i ? 'L' : 'M'}${p.x} ${p.y}`).join(' ');
    return (
      <g>
        <path
          className="obj-rect"
          d={d}
          fill="none"
          stroke={color}
          strokeWidth={Math.max(width, px(3))}
          strokeOpacity={hit ? 0.7 : 0.5}
          strokeLinecap="round"
          strokeLinejoin="round"
          onPointerDown={onDown}
        />
        {(showLabel || selected) && (
          <text x={pts[0].x} y={pts[0].y - px(8)} fontSize={px(10)} fill={hit ? C_PIPE_HIT : '#b8860b'} textAnchor="middle" pointerEvents="none">
            {pipe.label}
          </text>
        )}
        {selected && (
          <g>
            {/* add-bend buttons at segment midpoints */}
            {pts.slice(0, -1).map((p, i) => {
              const b = pts[i + 1];
              const mid = { x: (p.x + b.x) / 2, y: (p.y + b.y) / 2 };
              return (
                <g key={`ab${i}`} className="handle edge-add" onPointerDown={(e) => { e.stopPropagation(); onAddBend(i, mid); }}>
                  <circle cx={mid.x} cy={mid.y} r={px(7)} fill="#fff" stroke={C_SEL} strokeWidth={px(1.5)} />
                  <line x1={mid.x - px(4)} y1={mid.y} x2={mid.x + px(4)} y2={mid.y} stroke={C_SEL} strokeWidth={px(1.5)} />
                  <line x1={mid.x} y1={mid.y - px(4)} x2={mid.x} y2={mid.y + px(4)} stroke={C_SEL} strokeWidth={px(1.5)} />
                </g>
              );
            })}
            {/* draggable bends */}
            {pts.map((p, i) => (
              <circle
                key={`pt${i}`}
                className="vertex-handle"
                cx={p.x}
                cy={p.y}
                r={px(6)}
                fill="#fff"
                stroke={C_SEL}
                strokeWidth={px(2)}
                onPointerDown={(e) => { e.stopPropagation(); onPointDown(i, e); }}
              />
            ))}
          </g>
        )}
      </g>
    );
  }

  return (
    <g>
      <g transform={`translate(${x},${y}) rotate(${rotation})`}>
        <rect
          className="obj-rect"
          x={-hw}
          y={-hd}
          width={width}
          height={depth}
          fill={color}
          fillOpacity={hit ? 0.55 : 0.4}
          stroke={color}
          strokeWidth={px(selected ? 2.5 : 1.5)}
          strokeDasharray={`${px(5)} ${px(3)}`}
          onPointerDown={onDown}
        />
        {selected && (
          <RotateHandle hd={hd} px={px} onDown={onRotateDown} />
        )}
      </g>
      {(showLabel || selected) && (
        <text x={x} y={y} fontSize={px(10)} fill={hit ? C_PIPE_HIT : '#b8860b'} textAnchor="middle" dominantBaseline="middle" pointerEvents="none">
          {pipe.label}
        </text>
      )}
    </g>
  );
}

// =================== SLOPE (under-stairs etc.) ===================
export function SlopeShape({ slope, px, selected, onDown }) {
  const { x, y, width, length, rotation } = slope;
  const hw = width / 2;
  const hl = length / 2;
  const stroke = selected ? C_SEL : '#495057';
  // arrows pointing up-slope (toward the high/ceiling end, local +Y)
  const arrows = [-0.25, 0.25].map((fx, k) => {
    const ax = fx * width;
    return (
      <g key={k} stroke={stroke} strokeWidth={px(1)} fill="none">
        <line x1={ax} y1={hl * 0.6} x2={ax} y2={-hl * 0.6} />
        <line x1={ax} y1={-hl * 0.6} x2={ax - px(4)} y2={-hl * 0.6 + px(6)} />
        <line x1={ax} y1={-hl * 0.6} x2={ax + px(4)} y2={-hl * 0.6 + px(6)} />
      </g>
    );
  });
  return (
    <g>
      <g transform={`translate(${x},${y}) rotate(${rotation})`}>
        <rect
          className="obj-rect"
          x={-hw}
          y={-hl}
          width={width}
          height={length}
          fill={slope.color || '#868e96'}
          fillOpacity={0.12}
          stroke={stroke}
          strokeWidth={px(selected ? 2 : 1.25)}
          strokeDasharray={`${px(6)} ${px(4)}`}
          onPointerDown={onDown}
        />
        {arrows}
        {slope.locked && (
          <text x={hw - px(8)} y={-hl + px(10)} fontSize={px(12)} textAnchor="middle" pointerEvents="none">
            🔒
          </text>
        )}
      </g>
      <text x={x} y={y} fontSize={px(10)} fill={stroke} textAnchor="middle" dominantBaseline="middle" pointerEvents="none">
        slope
      </text>
    </g>
  );
}

// =================== GAPS BETWEEN UNITS ===================
const C_GAP = '#7048e8';
// Measures the clear gap between neighbouring units on the same stacking layer
// (horizontal and vertical), skipping pairs with another unit between them.
export function UnitGapsLayer({ objects, px }) {
  const segs = computeUnitGaps(objects);
  const tick = px(4);
  return (
    <g pointerEvents="none">
      {segs.map((s, k) => {
        const mx = (s.x1 + s.x2) / 2;
        const my = (s.y1 + s.y2) / 2;
        const label = `${Math.round(s.val)}`;
        return (
          <g key={k} stroke={C_GAP} strokeWidth={px(1)}>
            <line x1={s.x1} y1={s.y1} x2={s.x2} y2={s.y2} />
            {s.horiz ? (
              <>
                <line x1={s.x1} y1={s.y1 - tick} x2={s.x1} y2={s.y1 + tick} />
                <line x1={s.x2} y1={s.y2 - tick} x2={s.x2} y2={s.y2 + tick} />
              </>
            ) : (
              <>
                <line x1={s.x1 - tick} y1={s.y1} x2={s.x1 + tick} y2={s.y1} />
                <line x1={s.x2 - tick} y1={s.y2} x2={s.x2 + tick} y2={s.y2} />
              </>
            )}
            <rect x={mx - px(2) - label.length * px(3.2)} y={my - px(7)} width={label.length * px(6.4) + px(4)} height={px(14)} rx={px(2)} fill="#fff" stroke="none" />
            <text x={mx} y={my} fontSize={px(10)} fill={C_GAP} stroke="none" textAnchor="middle" dominantBaseline="middle">
              {label}
            </text>
          </g>
        );
      })}
    </g>
  );
}

// =================== LIGHT ===================
export function LightShape({ light, px, selected, onDown }) {
  const r = px(7);
  const rays = Array.from({ length: 8 }, (_, k) => {
    const a = (k * Math.PI) / 4;
    return (
      <line
        key={k}
        x1={light.x + Math.cos(a) * r * 1.4}
        y1={light.y + Math.sin(a) * r * 1.4}
        x2={light.x + Math.cos(a) * r * 2.1}
        y2={light.y + Math.sin(a) * r * 2.1}
        stroke={selected ? C_SEL : '#f08c00'}
        strokeWidth={px(1.2)}
      />
    );
  });
  return (
    <g>
      {rays}
      <circle
        className="obj-rect"
        cx={light.x}
        cy={light.y}
        r={r}
        fill={light.color}
        stroke={selected ? C_SEL : '#f08c00'}
        strokeWidth={px(selected ? 2.5 : 1.5)}
        onPointerDown={onDown}
      />
      <text x={light.x} y={light.y + px(20)} fontSize={px(9)} fill="#868e96" textAnchor="middle" pointerEvents="none">
        {light.name}
      </text>
    </g>
  );
}

// =================== FITTING (sink / hob / tap / socket) ===================
function Fitting2D({ f, px, onDown }) {
  const hw = f.width / 2;
  const hd = f.depth / 2;
  return (
    <g transform={`translate(${f.dx || 0},${f.dy || 0})`} pointerEvents={onDown ? 'auto' : 'none'}>
      {onDown && (
        <rect
          className="obj-rect"
          x={-hw}
          y={-hd}
          width={f.width}
          height={f.depth}
          fill="transparent"
          onPointerDown={(e) => {
            e.stopPropagation();
            onDown(e);
          }}
        />
      )}
      {f.type === 'sink' && (
        <>
          <rect x={-hw} y={-hd} width={f.width} height={f.depth} rx={px(3)} fill="#e9ecef" stroke="#868e96" strokeWidth={px(1)} />
          <circle cx={0} cy={-hd + px(3)} r={px(2.5)} fill="#868e96" />
        </>
      )}
      {f.type === 'hob' && (
        <>
          <rect x={-hw} y={-hd} width={f.width} height={f.depth} rx={px(2)} fill="#343a40" stroke="#1a1d20" strokeWidth={px(1)} />
          {[[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([sx, sy], i) => (
            <circle key={i} cx={sx * hw * 0.45} cy={sy * hd * 0.45} r={Math.min(hw, hd) * 0.28} fill="none" stroke="#868e96" strokeWidth={px(1.2)} />
          ))}
        </>
      )}
      {f.type === 'tap' && <circle cx={0} cy={0} r={hw} fill="#adb5bd" stroke="#495057" strokeWidth={px(1)} />}
      {f.type === 'socket' && <rect x={-hw} y={-hd} width={f.width} height={f.depth} rx={px(1)} fill="#495057" />}
    </g>
  );
}

// =================== CABINET / OBJECT ===================
export function ObjectShape({ obj, px, bad, selected, onDown, onRotateDown, onFittingDown, measure = {}, showExcess = true, showLabel = true }) {
  const { x, y, width, depth, rotation, color } = obj;
  const hw = width / 2;
  const hd = depth / 2;
  const exc = excessOf(obj); // { back, left, right } — max trimmable per side
  const cut = trimAmounts(obj); // { back, left, right } — cm actually cut off
  const tb = cut.back;
  const tl = cut.left;
  const tr = cut.right;
  const isSurface = obj.kind === 'surface';
  const stroke = bad ? C_BAD : selected ? C_SEL : isSurface ? '#868e96' : '#1c7ed6';
  // excess bands in local coords: each side splits into the CUT sliver (outer,
  // ghosted) and the KEPT remaining excess (inner, hatched).
  const bands = [];
  if (exc.back > 0) {
    if (cut.back > 0) bands.push({ x: -hw, y: -hd, w: width, h: cut.back, cut: true });
    if (exc.back - cut.back > 0.01) bands.push({ x: -hw, y: -hd + cut.back, w: width, h: exc.back - cut.back, cut: false });
  }
  if (exc.left > 0) {
    if (cut.left > 0) bands.push({ x: -hw, y: -hd, w: cut.left, h: depth, cut: true });
    if (exc.left - cut.left > 0.01) bands.push({ x: -hw + cut.left, y: -hd, w: exc.left - cut.left, h: depth, cut: false });
  }
  if (exc.right > 0) {
    if (cut.right > 0) bands.push({ x: hw - cut.right, y: -hd, w: cut.right, h: depth, cut: true });
    if (exc.right - cut.right > 0.01) bands.push({ x: hw - exc.right, y: -hd, w: exc.right - cut.right, h: depth, cut: false });
  }
  return (
    <g>
      <g transform={`translate(${x},${y}) rotate(${rotation})`}>
        <rect
          className="obj-rect"
          x={-hw + tl}
          y={-hd + tb}
          width={width - tl - tr}
          height={depth - tb}
          rx={px(2)}
          fill={color}
          fillOpacity={isSurface ? 0.4 : 0.55}
          stroke={stroke}
          strokeWidth={px(bad ? 3 : selected ? 2.5 : 1.5)}
          strokeDasharray={isSurface ? `${px(6)} ${px(3)}` : undefined}
          onPointerDown={onDown}
        />
        {/* fixed fittings (sink / hob / …) — draggable when the unit is selected */}
        {(obj.fittings || []).map((f) => (
          <Fitting2D key={f.id} f={f} px={px} onDown={selected && onFittingDown ? (e) => onFittingDown(f, e) : undefined} />
        ))}
        {/* excess bands — kept excess hatched; cut-off slivers ghosted */}
        {showExcess && bands.map((bd, i) =>
          !bd.cut ? (
            <rect
              key={i}
              pointerEvents="none"
              x={bd.x}
              y={bd.y}
              width={bd.w}
              height={bd.h}
              fill="url(#excessHatch)"
              stroke={C_EXCESS}
              strokeWidth={px(1)}
              strokeDasharray={`${px(4)} ${px(3)}`}
            />
          ) : (
            <rect
              key={i}
              pointerEvents="none"
              x={bd.x}
              y={bd.y}
              width={bd.w}
              height={bd.h}
              fill="none"
              stroke="#adb5bd"
              strokeWidth={px(1)}
              strokeDasharray={`${px(2)} ${px(3)}`}
            />
          )
        )}
        {/* front-of-cabinet indicator (local +Y edge) — not for flat surfaces */}
        {!isSurface && <line x1={-hw} y1={hd} x2={hw} y2={hd} stroke={stroke} strokeWidth={px(2.5)} />}
        {/* finished-edge accents (amber) on the visible footprint */}
        {(() => {
          const fe = obj.finishedEdges || {};
          const x0 = -hw + tl;
          const x1 = hw - tr;
          const y0 = -hd + tb;
          const y1 = hd;
          const sw = px(2.5);
          return (
            <g pointerEvents="none">
              {fe.front && <line x1={x0} y1={y1} x2={x1} y2={y1} stroke={C_FINISH} strokeWidth={sw} />}
              {fe.back && <line x1={x0} y1={y0} x2={x1} y2={y0} stroke={C_FINISH} strokeWidth={sw} />}
              {fe.left && <line x1={x0} y1={y0} x2={x0} y2={y1} stroke={C_FINISH} strokeWidth={sw} />}
              {fe.right && <line x1={x1} y1={y0} x2={x1} y2={y1} stroke={C_FINISH} strokeWidth={sw} />}
            </g>
          );
        })()}
        {/* lock badge */}
        {obj.locked && (
          <text x={hw - px(8)} y={-hd + px(10)} fontSize={px(12)} textAnchor="middle" pointerEvents="none">
            🔒
          </text>
        )}
        {selected && !obj.locked && <RotateHandle hd={hd} px={px} onDown={onRotateDown} />}
      </g>

      {/* excess measurement label (upright) — at the back band */}
      {showExcess && exc.back > 0 && measure.excess !== false && (
        <ExcessLabel obj={obj} hd={hd} excess={exc.back} px={px} cut={cut.back} />
      )}

      {/* upright label */}
      {(showLabel || selected) && (
        <text x={x} y={y} fontSize={px(11)} fill="#2c3036" textAnchor="middle" dominantBaseline="middle" pointerEvents="none">
          {obj.name}
        </text>
      )}
      {(selected || measure.objectDims === true) && measure.objectDims !== false && (
        <text x={x} y={y + px(14)} fontSize={px(10)} fill="#495057" textAnchor="middle" pointerEvents="none">
          {width} × {depth} cm{selected ? ` · ${rotation}°` : ''}
        </text>
      )}
    </g>
  );
}

// Upright label for the trimmable excess band, placed at the band centre.
function ExcessLabel({ obj, hd, excess, px, cut = 0 }) {
  const a = deg2rad(obj.rotation);
  const ly = -hd + excess / 2;
  const wx = obj.x - ly * Math.sin(a);
  const wy = obj.y + ly * Math.cos(a);
  const r = (n) => Math.round(n * 10) / 10;
  return (
    <text
      x={wx}
      y={wy}
      fontSize={px(9)}
      fill={cut > 0 ? '#868e96' : C_EXCESS}
      fontWeight="600"
      textAnchor="middle"
      dominantBaseline="middle"
      pointerEvents="none"
    >
      {cut > 0 ? `cut −${r(cut)}cm` : `trim ≤ ${r(excess)}cm`}
    </text>
  );
}

function RotateHandle({ hd, px, onDown }) {
  const gap = px(26);
  return (
    <g>
      <line x1={0} y1={-hd} x2={0} y2={-hd - gap} stroke={C_SEL} strokeWidth={px(1.5)} />
      <circle
        className="rotate-handle"
        cx={0}
        cy={-hd - gap}
        r={px(7)}
        fill="#fff"
        stroke={C_SEL}
        strokeWidth={px(2)}
        onPointerDown={onDown}
      />
    </g>
  );
}
