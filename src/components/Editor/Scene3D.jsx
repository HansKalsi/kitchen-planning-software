import { useMemo, useRef, useEffect, useState } from 'react';
import { Canvas, useThree, useFrame } from '@react-three/fiber';
import { OrbitControls, Grid, Edges, OrthographicCamera, PerspectiveCamera, SoftShadows } from '@react-three/drei';
import * as THREE from 'three';
import { SegmentedControl, Paper, Text, Group, Kbd, Button, Popover, Slider, Switch, ActionIcon } from '@mantine/core';
import { IconWalk, IconRotate360, IconCube3dSphere, IconSun, IconPlayerPlay, IconPlayerPause } from '@tabler/icons-react';
import { useStore, fixtureGeometry } from '../../store/useStore';
import { computeCollisions } from '../../utils/scene';
import { aabbOfPoints, segmentLength, deg2rad, offsetPolygonOutward, centroidOfPoints, excessOf, trimAmounts } from '../../utils/geometry';

const EYE = 160; // standing eye height in cm
const WALL_T = 8; // wall thickness in cm

// plan (x,y) -> world (x, 0, y); vertical is +Y
function centroidOf(points) {
  return {
    x: points.reduce((a, p) => a + p.x, 0) / points.length,
    y: points.reduce((a, p) => a + p.y, 0) / points.length,
  };
}

// rotation about world Y so a box's local +X aligns with the plan edge a->b
function wallYaw(a, b) {
  return Math.atan2(-(b.y - a.y), b.x - a.x);
}

export default function Scene3D() {
  const room = useStore((s) => s.room);
  const objects = useStore((s) => s.objects);
  const pipes = useStore((s) => s.pipes);
  const fixtures = useStore((s) => s.fixtures);
  const lights = useStore((s) => s.lights);
  const ui = useStore((s) => s.ui);
  const setUi = useStore((s) => s.setUi);
  const select = useStore((s) => s.select);
  const selected = useStore((s) => s.selected);
  const updateObject = useStore((s) => s.updateObject);
  const updatePipe = useStore((s) => s.updatePipe);
  const updateLight = useStore((s) => s.updateLight);
  const updateFixture = useStore((s) => s.updateFixture);

  const [mode, setMode] = useState('orbit'); // 'orbit' | 'iso' | 'walk'
  const [sun, setSun] = useState({ azimuth: 135, elevation: 55, playing: false, daySeconds: 3 });

  const wallHeight = room.wallHeight ?? 240;
  const c = centroidOf(room.points);
  const box = aabbOfPoints(room.points);
  const span = Math.max(box.width, box.height);
  const wallThickness = Math.max(WALL_T, ...fixtures.map((f) => f.inset || 0));

  const collisions = useMemo(
    () => computeCollisions({ objects, pipes, room, visibleLayers: ui.visibleLayers }),
    [objects, pipes, room, ui.visibleLayers]
  );

  // arrow keys nudge the selected item by 1cm (10 with Shift) — not in walk
  // mode, where arrows drive the camera.
  useEffect(() => {
    const onKey = (e) => {
      if (mode === 'walk' || !ui.nudgeEnabled) return;
      if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA') return;
      if (!selected || !e.key.startsWith('Arrow')) return;
      const step = e.shiftKey ? 10 : 1;
      const dx = e.key === 'ArrowLeft' ? -step : e.key === 'ArrowRight' ? step : 0;
      const dy = e.key === 'ArrowUp' ? -step : e.key === 'ArrowDown' ? step : 0;
      if (!dx && !dy) return;
      if (selected.type === 'object') {
        const o = objects.find((x) => x.id === selected.id);
        if (!o || o.locked) return;
        e.preventDefault();
        updateObject(o.id, { x: o.x + dx, y: o.y + dy });
      } else if (selected.type === 'pipe') {
        const p = pipes.find((x) => x.id === selected.id);
        if (!p) return;
        e.preventDefault();
        if (p.path) updatePipe(p.id, { path: p.path.map((pt) => ({ x: pt.x + dx, y: pt.y + dy })) });
        else updatePipe(p.id, { x: p.x + dx, y: p.y + dy });
      } else if (selected.type === 'light') {
        const l = lights.find((x) => x.id === selected.id);
        if (!l) return;
        e.preventDefault();
        updateLight(l.id, { x: l.x + dx, y: l.y + dy });
      } else if (selected.type === 'fixture') {
        const f = fixtures.find((x) => x.id === selected.id);
        if (!f || f.type !== 'slope') return;
        e.preventDefault();
        updateFixture(f.id, { x: f.x + dx, y: f.y + dy });
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [mode, selected, objects, pipes, lights, fixtures, updateObject, updatePipe, updateLight, updateFixture, ui.nudgeEnabled]);

  // initial camera placement for each mode
  const orbitCam = [c.x + span * 0.9, span * 0.9, c.y + span * 1.1];
  const isoCam = [c.x + span, span * 1.1, c.y + span];
  const isoZoom = Math.max(0.3, Math.min(4, 480 / (span || 400)));
  // stand just inside the far wall, looking across the room
  const walkStart = { x: c.x, y: EYE, z: box.maxY - 50, yaw: 0 };
  const target = [c.x, wallHeight * 0.3, c.y];

  return (
    <div className="editor">
      <Canvas
        key={mode}
        shadows
        dpr={[1, 2]}
        style={{ background: 'linear-gradient(#dfe7ef, #f4f6f8)' }}
      >
        {mode === 'iso' ? (
          <OrthographicCamera makeDefault position={isoCam} zoom={isoZoom} near={-100000} far={100000} />
        ) : (
          <PerspectiveCamera
            makeDefault
            position={mode === 'walk' ? [walkStart.x, walkStart.y, walkStart.z] : orbitCam}
            fov={55}
            near={1}
            far={100000}
          />
        )}
        <SoftShadows size={28} samples={12} focus={0.9} />
        <hemisphereLight args={['#ffffff', '#9aa7b3', 0.5]} />
        <ambientLight intensity={0.32} />
        <SunLight azimuth={sun.azimuth} elevation={sun.elevation} playing={sun.playing} daySeconds={sun.daySeconds} center={c} span={span} />
        {/* user-placed lights (e.g. ceiling lights) */}
        {lights.map((l) => (
          <Light3D
            key={l.id}
            light={l}
            selected={selected?.type === 'light' && selected.id === l.id}
            onSelect={() => select({ type: 'light', id: l.id })}
          />
        ))}
        {/* gentle fill so shadowed corners aren't pure black */}
        <directionalLight position={[c.x - span, span, c.y + span]} intensity={0.18} />

        <Floor room={room} />
        <Grid
          args={[span * 6, span * 6]}
          position={[c.x, 0.4, c.y]}
          cellSize={10}
          cellThickness={0.5}
          cellColor="#c5ced6"
          sectionSize={100}
          sectionThickness={1}
          sectionColor="#9aa7b3"
          fadeDistance={span * 6}
          infiniteGrid={false}
        />

        <Walls room={room} wallHeight={wallHeight} fixtures={fixtures} thickness={wallThickness} translucent={mode !== 'walk'} />
        <Ceiling room={room} wallHeight={wallHeight} translucent={mode !== 'walk'} />

        {fixtures.map((f) =>
          f.type === 'slope' ? (
            <Slope3D key={f.id} slope={f} wallHeight={wallHeight} />
          ) : (
            <Fixture key={f.id} room={room} fixture={f} centroid={c} ajar={ui.doorsAjar} thickness={wallThickness} />
          )
        )}

        {ui.showPipes &&
          pipes.map((p) => {
            const color = collisions.pipeHits.has(p.id) ? '#e03131' : '#f59f00';
            const onSelect = () => select({ type: 'pipe', id: p.id });
            if (Array.isArray(p.path) && p.path.length >= 2) {
              return <PipeRun3D key={p.id} pipe={p} wallHeight={wallHeight} color={color} onSelect={onSelect} />;
            }
            return (
              <Box3D
                key={p.id}
                x={p.x}
                y={p.y}
                width={p.width}
                depth={p.depth}
                height={p.height ?? wallHeight}
                elevation={p.elevation ?? 0}
                rotation={p.rotation}
                color={color}
                opacity={0.85}
                selected={selected?.type === 'pipe' && selected.id === p.id}
                onSelect={onSelect}
              />
            );
          })}

        {objects
          .filter((o) => !o.unused && ui.visibleLayers?.[o.layer || 'floor'] !== false)
          .map((o) => (
          <Box3D
            key={o.id}
            x={o.x}
            y={o.y}
            width={o.width}
            depth={o.depth}
            height={o.height ?? 85}
            elevation={o.elevation ?? 0}
            excess={excessOf(o)}
            trim={trimAmounts(o)}
            showExcess={ui.showExcess}
            fittings={o.fittings}
            rotation={o.rotation}
            color={collisions.badObjects.has(o.id) ? '#e03131' : o.color}
            opacity={1}
            selected={selected?.type === 'object' && selected.id === o.id}
            onSelect={() => select({ type: 'object', id: o.id })}
          />
        ))}

        {mode === 'orbit' && (
          <OrbitControls makeDefault target={target} maxPolarAngle={Math.PI / 2.05} />
        )}
        {mode === 'iso' && <OrbitControls makeDefault target={target} />}
        {mode === 'walk' && <FirstPersonControls start={walkStart} />}
      </Canvas>

      {/* view controls overlay */}
      <div className="editor__toolbar">
        <SegmentedControl
          size="xs"
          value={mode}
          onChange={setMode}
          data={[
            { value: 'orbit', label: (<Group gap={4} wrap="nowrap"><IconRotate360 size={14} /> Orbit</Group>) },
            { value: 'iso', label: (<Group gap={4} wrap="nowrap"><IconCube3dSphere size={14} /> Iso</Group>) },
            { value: 'walk', label: (<Group gap={4} wrap="nowrap"><IconWalk size={14} /> Walk</Group>) },
          ]}
        />
        <Switch
          size="xs"
          label="Doors ajar"
          checked={ui.doorsAjar}
          onChange={(e) => setUi({ doorsAjar: e.currentTarget.checked })}
        />
        <Switch
          size="xs"
          label="Trimmable"
          checked={ui.showExcess !== false}
          onChange={(e) => setUi({ showExcess: e.currentTarget.checked })}
        />
        <Popover width={240} position="bottom" withArrow shadow="md">
          <Popover.Target>
            <Button
              size="xs"
              variant={sun.playing ? 'filled' : 'default'}
              color="yellow"
              leftSection={<IconSun size={14} />}
            >
              Sun
            </Button>
          </Popover.Target>
          <Popover.Dropdown>
            <Text size="xs" fw={600} mb={6}>
              Sunlight
            </Text>
            <Text size="xs" c="dimmed" mb={2}>
              Direction (compass): {Math.round(sun.azimuth)}°
            </Text>
            <Slider
              size="xs"
              min={0}
              max={360}
              value={sun.azimuth}
              onChange={(v) => setSun((s) => ({ ...s, azimuth: v, playing: false }))}
              mb={10}
            />
            <Text size="xs" c="dimmed" mb={2}>
              Height: {Math.round(sun.elevation)}°
            </Text>
            <Slider
              size="xs"
              min={5}
              max={90}
              value={sun.elevation}
              onChange={(v) => setSun((s) => ({ ...s, elevation: v, playing: false }))}
              mb={10}
            />
            <Text size="xs" c="dimmed" mb={2}>
              Roll speed: {sun.daySeconds}s per cycle
            </Text>
            <Slider
              size="xs"
              min={1}
              max={30}
              step={1}
              value={sun.daySeconds}
              onChange={(v) => setSun((s) => ({ ...s, daySeconds: v }))}
              mb={10}
            />
            <Button
              size="xs"
              fullWidth
              variant={sun.playing ? 'filled' : 'light'}
              color="yellow"
              leftSection={sun.playing ? <IconPlayerPause size={14} /> : <IconPlayerPlay size={14} />}
              onClick={() => setSun((s) => ({ ...s, playing: !s.playing }))}
            >
              {sun.playing ? 'Stop rolling sun' : 'Roll the sun'}
            </Button>
            <Text size="10px" c="dimmed" mt={6}>
              Light enters only through windows — not doors or the ceiling.
            </Text>
          </Popover.Dropdown>
        </Popover>
      </div>

      <Paper className="editor__statusbar" shadow="xs" style={{ maxWidth: 520 }}>
        {mode === 'walk' ? (
          <Text size="xs">
            <Kbd>W</Kbd><Kbd>A</Kbd><Kbd>S</Kbd><Kbd>D</Kbd> move · <b>click + drag</b> to
            look · <Kbd>Shift</Kbd> run · <Kbd>Space</Kbd>/<Kbd>F</Kbd> up/down · eye height {EYE} cm
          </Text>
        ) : mode === 'iso' ? (
          <Text size="xs">
            <b>Isometric</b> — true-scale, great for seeing stacked units · drag to
            rotate · scroll to zoom
          </Text>
        ) : (
          <Text size="xs">
            <b>Drag</b> to orbit · <b>right-drag</b> to pan · scroll to zoom · walls go
            see-through · switch to <b>Walk</b> to stand inside
          </Text>
        )}
      </Paper>
    </div>
  );
}

// ---------------- sun (positionable + rolling) ----------------
// A directional light placed by azimuth/elevation. When `playing`, it rolls
// across a realistic day arc (east -> high south -> west). Light is blocked by
// the walls/ceiling, entering the room only through the window holes.
function SunLight({ azimuth, elevation, playing, daySeconds = 3, center, span }) {
  const light = useRef();
  const target = useRef();
  const tRef = useRef(0.5);
  useFrame((_, dt) => {
    let az = azimuth;
    let el = elevation;
    if (playing) {
      tRef.current = (tRef.current + Math.min(dt, 0.1) / Math.max(0.5, daySeconds)) % 1;
      az = -90 + 180 * tRef.current;
      el = Math.max(6, 72 * Math.sin(Math.PI * tRef.current));
    }
    const ar = (az * Math.PI) / 180;
    const er = (el * Math.PI) / 180;
    const d = span * 3;
    if (light.current) {
      light.current.position.set(
        center.x + Math.cos(er) * Math.sin(ar) * d,
        Math.sin(er) * d,
        center.y + Math.cos(er) * Math.cos(ar) * d
      );
      light.current.intensity = 0.45 + 1.15 * Math.max(0, Math.sin(er));
      if (target.current) {
        light.current.target = target.current;
        target.current.updateMatrixWorld();
      }
    }
  });
  const s = Math.max(span, 100) * 1.1;
  return (
    <>
      <directionalLight
        ref={light}
        castShadow
        shadow-mapSize={[2048, 2048]}
        shadow-bias={-0.0004}
        shadow-normalBias={1.5}
        shadow-camera-near={1}
        shadow-camera-far={span * 9}
        shadow-camera-left={-s}
        shadow-camera-right={s}
        shadow-camera-top={s}
        shadow-camera-bottom={-s}
      />
      <object3D ref={target} position={[center.x, 0, center.y]} />
    </>
  );
}

// ---------------- user-placed light (e.g. ceiling light) ----------------
function Light3D({ light, selected, onSelect }) {
  return (
    <group position={[light.x, light.elevation, light.y]}>
      <pointLight color={light.color} intensity={light.intensity} decay={0} distance={0} />
      <mesh
        onClick={(e) => {
          e.stopPropagation();
          onSelect?.();
        }}
      >
        <sphereGeometry args={[6, 16, 16]} />
        <meshStandardMaterial
          color={light.color}
          emissive={light.color}
          emissiveIntensity={selected ? 1.8 : 0.9}
        />
      </mesh>
    </group>
  );
}

// ---------------- floor ----------------
function Floor({ room }) {
  const geom = useMemo(() => {
    const shape = new THREE.Shape();
    room.points.forEach((p, i) => (i === 0 ? shape.moveTo(p.x, p.y) : shape.lineTo(p.x, p.y)));
    shape.closePath();
    const g = new THREE.ShapeGeometry(shape);
    g.rotateX(Math.PI / 2); // XY shape -> XZ floor (plan y -> world z)
    return g;
  }, [room.points]);
  return (
    <mesh geometry={geom} receiveShadow position={[0, 0, 0]}>
      <meshStandardMaterial color="#eef1f4" side={THREE.DoubleSide} />
    </mesh>
  );
}

// ---------------- walls ----------------
// One vertical panel per wall, the room polygon as the exact INNER face and the
// thickness extending outward. WINDOW openings are cut as real holes so sunlight
// passes through them; doors stay solid (they don't let light in).
function Walls({ room, wallHeight, fixtures, thickness = WALL_T, translucent }) {
  const pts = room.points;
  const cen = centroidOfPoints(pts);
  return (
    <group>
      {pts.map((a, i) => (
        <WallPanel
          key={i}
          a={a}
          b={pts[(i + 1) % pts.length]}
          wallHeight={wallHeight}
          thickness={thickness}
          openings={fixtures.filter((f) => (f.type === 'window' || f.type === 'door') && f.wallIndex === i)}
          centroid={cen}
          translucent={translucent}
        />
      ))}
    </group>
  );
}

function WallPanel({ a, b, wallHeight, thickness = WALL_T, openings, centroid, translucent }) {
  const T = thickness;
  const geom = useMemo(() => {
    const L = Math.hypot(b.x - a.x, b.y - a.y);
    const shape = new THREE.Shape();
    shape.moveTo(0, 0);
    shape.lineTo(L, 0);
    shape.lineTo(L, wallHeight);
    shape.lineTo(0, wallHeight);
    shape.closePath();
    // opening rectangles in (u, v) wall coordinates
    const rects = openings
      .map((w) => {
        const isDoor = w.type === 'door';
        const u0 = Math.max(0, Math.min(w.offset, L));
        const u1 = Math.max(0, Math.min(w.offset + w.width, L));
        const v0 = isDoor ? 0 : Math.max(0, w.sill ?? 90);
        const v1 = Math.min(wallHeight, (isDoor ? 0 : w.sill ?? 90) + (w.height ?? (isDoor ? 200 : 120)));
        return { u0, u1, v0, v1 };
      })
      .filter((r) => r.u1 - r.u0 > 1 && r.v1 - r.v0 > 1)
      .sort((a2, b2) => a2.u0 - b2.u0);
    // merge openings that touch/overlap horizontally and share a height band,
    // so no thin wall sliver is left between adjacent items
    const merged = [];
    for (const r of rects) {
      const last = merged[merged.length - 1];
      if (last && r.u0 <= last.u1 + 2 && Math.abs(r.v0 - last.v0) < 2 && Math.abs(r.v1 - last.v1) < 2) {
        last.u1 = Math.max(last.u1, r.u1);
      } else {
        merged.push({ ...r });
      }
    }
    merged.forEach(({ u0, u1, v0, v1 }) => {
      const h = new THREE.Path();
      h.moveTo(u0, v0);
      h.lineTo(u1, v0);
      h.lineTo(u1, v1);
      h.lineTo(u0, v1);
      h.closePath();
      shape.holes.push(h);
    });
    const g = new THREE.ExtrudeGeometry(shape, { depth: T, bevelEnabled: false });
    const phi = wallYaw(a, b);
    const dZx = Math.sin(phi);
    const dZz = Math.cos(phi);
    // outward normal (away from centroid)
    let nx = -(b.y - a.y);
    let nz = b.x - a.x;
    const nl = Math.hypot(nx, nz) || 1;
    nx /= nl;
    nz /= nl;
    const mx = (a.x + b.x) / 2;
    const mz = (a.y + b.y) / 2;
    if ((mx + nx - centroid.x) ** 2 + (mz + nz - centroid.y) ** 2 < (mx - centroid.x) ** 2 + (mz - centroid.y) ** 2) {
      nx = -nx;
      nz = -nz;
    }
    if (dZx * nx + dZz * nz < 0) g.translate(0, 0, -T); // make thickness extend outward
    g.rotateY(phi);
    g.translate(a.x, 0, a.y);
    return g;
  }, [a.x, a.y, b.x, b.y, wallHeight, T, centroid.x, centroid.y, JSON.stringify(openings)]);

  return (
    <mesh geometry={geom} castShadow receiveShadow>
      <meshStandardMaterial
        color="#d6dde3"
        transparent={translucent}
        opacity={translucent ? 0.3 : 1}
        side={THREE.DoubleSide}
      />
    </mesh>
  );
}

// Ceiling — blocks sunlight from the open top while staying see-through for the
// orbit/iso views (a transparent material still casts a full shadow).
function Ceiling({ room, wallHeight, translucent }) {
  const geom = useMemo(() => {
    const shape = new THREE.Shape(room.points.map((p) => new THREE.Vector2(p.x, p.y)));
    const g = new THREE.ShapeGeometry(shape);
    g.rotateX(Math.PI / 2);
    g.translate(0, wallHeight, 0);
    return g;
  }, [room.points, wallHeight]);
  return (
    <mesh geometry={geom} castShadow receiveShadow>
      <meshStandardMaterial color="#e9edf1" transparent opacity={translucent ? 0.1 : 1} side={THREE.DoubleSide} />
    </mesh>
  );
}

// ---------------- multi-section pipe run ----------------
function PipeRun3D({ pipe, wallHeight, color, onSelect }) {
  const pts = pipe.path;
  const r = (pipe.width || 8) / 2;
  const h = pipe.height ?? wallHeight;
  const yc = (pipe.elevation ?? 0) + h / 2;
  const handle = (e) => {
    e.stopPropagation();
    onSelect?.();
  };
  return (
    <group onClick={handle}>
      {pts.slice(0, -1).map((a, i) => {
        const b = pts[i + 1];
        const len = Math.hypot(b.x - a.x, b.y - a.y);
        if (len < 0.5) return null;
        const yaw = Math.atan2(-(b.y - a.y), b.x - a.x);
        return (
          <mesh key={i} position={[(a.x + b.x) / 2, yc, (a.y + b.y) / 2]} rotation={[0, yaw, 0]} castShadow>
            <boxGeometry args={[len, h, pipe.width || 8]} />
            <meshStandardMaterial color={color} transparent opacity={0.85} />
          </mesh>
        );
      })}
      {/* rounded joints */}
      {pts.map((p, i) => (
        <mesh key={`j${i}`} position={[p.x, yc, p.y]}>
          <sphereGeometry args={[r, 12, 12]} />
          <meshStandardMaterial color={color} transparent opacity={0.85} />
        </mesh>
      ))}
    </group>
  );
}

// ---------------- fitting (sink / hob / tap / socket) ----------------
function Fitting3D({ f, top, basinDepth }) {
  const fw = f.width;
  const fd = f.depth;
  const px = f.dx || 0;
  const pz = f.dy || 0;
  if (f.type === 'sink') {
    return (
      <mesh position={[px, top - basinDepth / 2 + 0.2, pz]}>
        <boxGeometry args={[Math.max(2, fw), basinDepth, Math.max(2, fd)]} />
        <meshStandardMaterial color="#ced4da" metalness={0.4} roughness={0.5} />
      </mesh>
    );
  }
  if (f.type === 'hob') {
    return (
      <group position={[px, top + 1, pz]}>
        <mesh>
          <boxGeometry args={[fw, 3, fd]} />
          <meshStandardMaterial color="#343a40" />
        </mesh>
        {[[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([sx, sz], i) => (
          <mesh key={i} position={[sx * fw * 0.25, 2.5, sz * fd * 0.25]}>
            {/* axis stays vertical (Y) so the burner is a flat disc on the hob */}
            <cylinderGeometry args={[Math.min(fw, fd) * 0.13, Math.min(fw, fd) * 0.13, 1, 16]} />
            <meshStandardMaterial color="#868e96" />
          </mesh>
        ))}
      </group>
    );
  }
  if (f.type === 'tap') {
    return (
      <mesh position={[px, top + 6, pz]}>
        <cylinderGeometry args={[fw / 2, fw / 2, 12, 12]} />
        <meshStandardMaterial color="#adb5bd" metalness={0.6} roughness={0.3} />
      </mesh>
    );
  }
  return (
    <mesh position={[px, top + 2, pz]}>
      <boxGeometry args={[fw, 4, fd]} />
      <meshStandardMaterial color="#495057" />
    </mesh>
  );
}

// ---------------- generic box (cabinet / pipe) ----------------
function Box3D({ x, y, width, depth, height, elevation, rotation, color, opacity, selected, onSelect, excess = 0, trim = {}, fittings = [], showExcess = true }) {
  // excess: back (-Z local), left (-X), right (+X)
  const ex =
    typeof excess === 'number'
      ? { back: Math.max(0, excess), left: 0, right: 0 }
      : { back: Math.max(0, excess.back || 0), left: Math.max(0, excess.left || 0), right: Math.max(0, excess.right || 0) };
  // per-side cut amounts (cm), clamped to the available excess
  const cb = Math.max(0, Math.min(typeof trim.back === 'boolean' ? (trim.back ? ex.back : 0) : trim.back || 0, ex.back));
  const cl = Math.max(0, Math.min(typeof trim.left === 'boolean' ? (trim.left ? ex.left : 0) : trim.left || 0, ex.left));
  const cr = Math.max(0, Math.min(typeof trim.right === 'boolean' ? (trim.right ? ex.right : 0) : trim.right || 0, ex.right));
  const effW = Math.max(1, width - cl - cr);
  const effD = Math.max(1, depth - cb);
  const xShift = (cl - cr) / 2;
  const zShift = cb / 2;
  const basinDepth = Math.min(18, Math.max(8, height + 14));
  // each side: the cut sliver (outer, wireframe) and kept excess (inner, solid)
  const sideBands = [];
  if (ex.back > 0) {
    if (cb > 0) sideBands.push({ pos: [0, 0, -depth / 2 + cb / 2], args: [width + 0.6, height + 0.6, cb], cut: true });
    if (ex.back - cb > 0.01) sideBands.push({ pos: [0, 0, -depth / 2 + cb + (ex.back - cb) / 2], args: [width + 0.6, height + 0.6, ex.back - cb], cut: false });
  }
  if (ex.left > 0) {
    if (cl > 0) sideBands.push({ pos: [-width / 2 + cl / 2, 0, 0], args: [cl, height + 0.6, depth + 0.6], cut: true });
    if (ex.left - cl > 0.01) sideBands.push({ pos: [-width / 2 + cl + (ex.left - cl) / 2, 0, 0], args: [ex.left - cl, height + 0.6, depth + 0.6], cut: false });
  }
  if (ex.right > 0) {
    if (cr > 0) sideBands.push({ pos: [width / 2 - cr / 2, 0, 0], args: [cr, height + 0.6, depth + 0.6], cut: true });
    if (ex.right - cr > 0.01) sideBands.push({ pos: [width / 2 - cr - (ex.right - cr) / 2, 0, 0], args: [ex.right - cr, height + 0.6, depth + 0.6], cut: false });
  }
  return (
    <group
      position={[x, elevation + height / 2, y]}
      rotation={[0, -deg2rad(rotation), 0]}
      onClick={(e) => {
        e.stopPropagation();
        onSelect?.();
      }}
    >
      <mesh position={[xShift, 0, zShift]} castShadow receiveShadow>
        <boxGeometry args={[effW, height, effD]} />
        <meshStandardMaterial color={color} transparent={opacity < 1} opacity={opacity} />
        <Edges threshold={15} color={selected ? '#12b886' : '#00000022'} />
      </mesh>
      {/* fixed fittings on top of the unit */}
      {fittings.map((f) => (
        <Fitting3D key={f.id} f={f} top={height / 2} basinDepth={basinDepth} />
      ))}
      {/* excess bands: solid bluey-grey when kept, faint wireframe when trimmed off */}
      {showExcess && sideBands.map((bd, i) =>
        !bd.cut ? (
          <mesh key={i} position={bd.pos}>
            <boxGeometry args={bd.args} />
            <meshStandardMaterial color="#41557a" transparent opacity={0.4} />
            <Edges threshold={15} color="#41557a" />
          </mesh>
        ) : (
          <mesh key={i} position={bd.pos}>
            <boxGeometry args={bd.args} />
            <meshBasicMaterial color="#adb5bd" wireframe transparent opacity={0.5} />
          </mesh>
        )
      )}
    </group>
  );
}

// ---------------- door / window panel on a wall ----------------
function Fixture({ room, fixture, centroid, ajar = true, thickness = WALL_T }) {
  const geo = fixtureGeometry(room, fixture);
  const { start, end } = geo;
  const mx = (start.x + end.x) / 2;
  const mz = (start.y + end.y) / 2;
  const a = room.points[fixture.wallIndex];
  const b = room.points[(fixture.wallIndex + 1) % room.points.length];
  const yaw = wallYaw(a, b);
  const w = fixture.width;
  const h = fixture.height ?? (fixture.type === 'window' ? 120 : 200);
  const sill = fixture.sill ?? (fixture.type === 'window' ? 90 : 0);

  // nudge slightly toward room interior to avoid z-fighting with the wall
  let nx = -(b.y - a.y);
  let nz = b.x - a.x;
  const nl = Math.hypot(nx, nz) || 1;
  nx /= nl;
  nz /= nl;
  if ((mx + nx - centroid.x) ** 2 + (mz + nz - centroid.y) ** 2 > (mx - centroid.x) ** 2 + (mz - centroid.y) ** 2) {
    nx = -nx;
    nz = -nz;
  }
  const isWindow = fixture.type === 'window';
  const color = fixture.color || (isWindow ? '#4dabf7' : '#9b6b3f');

  if (isWindow) {
    const inset = fixture.inset || 0;
    // the glazing is recessed INTO the wall by `inset` (outward = -inward normal)
    return (
      <group>
        <mesh position={[mx - nx * inset, sill + h / 2, mz - nz * inset]} rotation={[0, yaw, 0]}>
          <planeGeometry args={[w, h]} />
          <meshStandardMaterial color={color} transparent opacity={0.5} side={THREE.DoubleSide} />
        </mesh>
        {inset > 0 && (
          // sill ledge: sits within the wall recess, from the inner face back to the glazing
          <mesh position={[mx - nx * (inset / 2), sill + 2, mz - nz * (inset / 2)]} rotation={[0, yaw, 0]} castShadow receiveShadow>
            <boxGeometry args={[w, 4, inset]} />
            <meshStandardMaterial color="#e9edf1" />
          </mesh>
        )}
      </group>
    );
  }

  // doors are recessed INTO the wall by their inset (toward outside = -inward normal)
  const inset = fixture.inset || 0;
  // for a RAISED door (sill > 0) fill the gap beneath it with a block that
  // spans the wall thickness (so there's no see-through under the door)
  const underBlock =
    sill > 0 ? (
      <mesh position={[mx - nx * (thickness / 2), sill / 2, mz - nz * (thickness / 2)]} rotation={[0, yaw, 0]} castShadow receiveShadow>
        <boxGeometry args={[w, sill, thickness]} />
        <meshStandardMaterial color="#d6dde3" />
      </mesh>
    ) : null;

  // DOOR — closed flat panel when ajar is off
  if (!ajar) {
    return (
      <group>
        <mesh position={[mx - nx * inset, sill + h / 2, mz - nz * inset]} rotation={[0, yaw, 0]} castShadow>
          <planeGeometry args={[w, h]} />
          <meshStandardMaterial color={color} transparent opacity={0.95} side={THREE.DoubleSide} />
        </mesh>
        {underBlock}
      </group>
    );
  }
  // hinged leaf, slightly ajar, opening to the correct side
  const hinge = fixture.hinge === 'right' ? end : start;
  const Hx = hinge.x - nx * inset;
  const Hz = hinge.y - nz * inset;
  const baseTheta = fixture.hinge === 'right' ? yaw + Math.PI : yaw;
  const ajarAngle = (20 * Math.PI) / 180;
  const score = (th) => {
    const fx = Hx + w * Math.cos(th);
    const fz = Hz - w * Math.sin(th);
    return (fx - centroid.x) ** 2 + (fz - centroid.y) ** 2;
  };
  const inSide = fixture.swing !== 'out';
  const t1 = baseTheta + ajarAngle;
  const t2 = baseTheta - ajarAngle;
  const theta = (inSide ? score(t1) < score(t2) : score(t1) > score(t2)) ? t1 : t2;
  return (
    <group>
      <group position={[Hx, sill + h / 2, Hz]} rotation={[0, theta, 0]}>
        <mesh position={[w / 2, 0, 0]} castShadow>
          <planeGeometry args={[w, h]} />
          <meshStandardMaterial color={color} transparent opacity={0.95} side={THREE.DoubleSide} />
        </mesh>
      </group>
      {underBlock}
    </group>
  );
}

// ---------------- slope (under-stairs etc.) ----------------
// A filled, translucent wedge: the solid volume between the sloped soffit (low
// edge at `lowHeight`, rising to the ceiling) and the ceiling above it.
function Slope3D({ slope, wallHeight }) {
  const geom = useMemo(() => {
    const { x, y, width, length, rotation, lowHeight } = slope;
    const hw = width / 2;
    const hl = length / 2;
    const a = deg2rad(rotation || 0);
    const cos = Math.cos(a);
    const sin = Math.sin(a);
    const top = wallHeight;
    const lo = Math.min(lowHeight, top);
    const P = (lx, hy, ly) => [x + lx * cos - ly * sin, hy, y + lx * sin + ly * cos];
    // right-triangle cross-section (low end tall, high end zero), extruded across width
    const LA = P(-hw, lo, -hl);
    const LB = P(-hw, top, -hl);
    const LC = P(-hw, top, hl);
    const RA = P(hw, lo, -hl);
    const RB = P(hw, top, -hl);
    const RC = P(hw, top, hl);
    const pos = [...LA, ...LB, ...LC, ...RA, ...RB, ...RC]; // 0..5
    const idx = [
      0, 1, 2, // left side
      3, 5, 4, // right side
      0, 3, 4, 0, 4, 1, // low end (vertical)
      0, 3, 5, 0, 5, 2, // sloped soffit (underside)
      1, 4, 5, 1, 5, 2, // top (against ceiling)
    ];
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    return g;
  }, [slope, wallHeight]);
  return (
    <mesh geometry={geom} castShadow>
      <meshStandardMaterial color={slope.color || '#868e96'} transparent opacity={0.35} side={THREE.DoubleSide} />
    </mesh>
  );
}

// ---------------- first-person controls: WASD + right-drag look ----------------
function FirstPersonControls({ start }) {
  const { camera, gl } = useThree();
  const keys = useRef({});
  const look = useRef({ yaw: start.yaw ?? 0, pitch: 0 });
  const dragging = useRef(false);
  const last = useRef({ x: 0, y: 0 });

  useEffect(() => {
    camera.position.set(start.x, start.y, start.z);
    look.current = { yaw: start.yaw ?? 0, pitch: 0 };

    const dom = gl.domElement;
    const onKeyDown = (e) => {
      keys.current[e.code] = true;
    };
    const onKeyUp = (e) => {
      keys.current[e.code] = false;
    };
    const onContext = (e) => e.preventDefault();
    const onDown = (e) => {
      // left-click drag (or right) to look around
      if (e.button === 0 || e.button === 2) {
        dragging.current = true;
        last.current = { x: e.clientX, y: e.clientY };
      }
    };
    const onUp = (e) => {
      if (e.button === 0 || e.button === 2) dragging.current = false;
    };
    const onMove = (e) => {
      if (!dragging.current) return;
      const dx = e.clientX - last.current.x;
      const dy = e.clientY - last.current.y;
      last.current = { x: e.clientX, y: e.clientY };
      look.current.yaw -= dx * 0.0035;
      look.current.pitch = Math.max(-1.3, Math.min(1.3, look.current.pitch - dy * 0.0035));
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    dom.addEventListener('contextmenu', onContext);
    dom.addEventListener('pointerdown', onDown);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointermove', onMove);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      dom.removeEventListener('contextmenu', onContext);
      dom.removeEventListener('pointerdown', onDown);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointermove', onMove);
      keys.current = {};
    };
  }, [camera, gl, start]);

  useFrame((_, dt) => {
    const { yaw, pitch } = look.current;
    camera.rotation.set(pitch, yaw, 0, 'YXZ');
    const fast = keys.current['ShiftLeft'] || keys.current['ShiftRight'];
    const speed = (fast ? 420 : 170) * Math.min(dt, 0.1); // cm per frame
    const forward = new THREE.Vector3(-Math.sin(yaw), 0, -Math.cos(yaw));
    const right = new THREE.Vector3(Math.cos(yaw), 0, -Math.sin(yaw));
    const move = new THREE.Vector3();
    if (keys.current['KeyW'] || keys.current['ArrowUp']) move.add(forward);
    if (keys.current['KeyS'] || keys.current['ArrowDown']) move.sub(forward);
    if (keys.current['KeyD'] || keys.current['ArrowRight']) move.add(right);
    if (keys.current['KeyA'] || keys.current['ArrowLeft']) move.sub(right);
    if (keys.current['Space']) move.y += 1;
    if (keys.current['KeyF']) move.y -= 1;
    if (move.lengthSq() > 0) {
      move.normalize().multiplyScalar(speed);
      camera.position.add(move);
      camera.position.y = Math.max(20, camera.position.y); // don't sink through floor
    }
  });

  return null;
}
