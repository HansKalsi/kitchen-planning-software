import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useStore, fixtureGeometry, LAYER_RANK } from '../../store/useStore';
import { computeCollisions } from '../../utils/scene';
import {
  obbCorners,
  aabbOfPoints,
  segmentLength,
  projectPointOnSegment,
  snap,
  snapObjectToWall,
} from '../../utils/geometry';
import Toolbar from './Toolbar';
import { RoomLayer, ObjectShape, PipeShape, FixtureShape, LightShape, SlopeShape, UnitGapsLayer } from './layers';
import { ActionIcon, Tooltip } from '@mantine/core';
import { IconPlus, IconMinus, IconMaximize } from '@tabler/icons-react';

const MIN_SCALE = 0.15;
const MAX_SCALE = 6;

export default function Editor() {
  const svgRef = useRef(null);
  const wrapRef = useRef(null);
  const interaction = useRef(null);
  const [size, setSize] = useState({ w: 800, h: 600 });
  const [view, setView] = useState({ scale: 1.2, x: 120, y: 100 });
  const [cursorWorld, setCursorWorld] = useState(null);

  const {
    room,
    objects,
    pipes,
    fixtures,
    lights,
    selected,
    ui,
    select,
    clearSelection,
    updateObject,
    updatePipe,
    updateLight,
    updateFitting,
    setPipePoint,
    insertPipeBend,
    setRoomPoint,
    insertRoomPoint,
    removeRoomPoint,
    updateFixture,
    removeObject,
    removePipe,
    removeFixture,
    removeLight,
  } = useStore();

  // --- measure available size ---
  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const ro = new ResizeObserver((entries) => {
      const r = entries[0].contentRect;
      setSize({ w: r.width, h: r.height });
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // --- fit room to view on first mount ---
  const fitToView = useCallback(() => {
    const box = aabbOfPoints(room.points);
    const pad = 80;
    const sx = (size.w - pad * 2) / (box.width || 1);
    const sy = (size.h - pad * 2) / (box.height || 1);
    const scale = Math.max(MIN_SCALE, Math.min(MAX_SCALE, Math.min(sx, sy)));
    const x = (size.w - box.width * scale) / 2 - box.minX * scale;
    const y = (size.h - box.height * scale) / 2 - box.minY * scale;
    setView({ scale, x, y });
  }, [room.points, size.w, size.h]);

  const didFit = useRef(false);
  useEffect(() => {
    if (!didFit.current && size.w > 100) {
      fitToView();
      didFit.current = true;
    }
  }, [size.w, fitToView]);

  const collisions = useMemo(
    () => computeCollisions({ objects, pipes, room, visibleLayers: ui.visibleLayers }),
    [objects, pipes, room, ui.visibleLayers]
  );

  // --- coordinate conversion ---
  const toWorld = useCallback(
    (clientX, clientY) => {
      const rect = svgRef.current.getBoundingClientRect();
      const sx = clientX - rect.left;
      const sy = clientY - rect.top;
      return { x: (sx - view.x) / view.scale, y: (sy - view.y) / view.scale };
    },
    [view]
  );

  const maybeSnap = useCallback(
    (v) => (ui.snapStep > 0 ? snap(v, ui.snapStep) : Math.round(v * 10) / 10),
    [ui.snapStep]
  );

  // --- wheel zoom (toward cursor) ---
  const onWheel = useCallback(
    (e) => {
      e.preventDefault();
      const rect = svgRef.current.getBoundingClientRect();
      const cx = e.clientX - rect.left;
      const cy = e.clientY - rect.top;
      const factor = Math.exp(-e.deltaY * 0.0015);
      setView((v) => {
        const scale = Math.max(MIN_SCALE, Math.min(MAX_SCALE, v.scale * factor));
        const k = scale / v.scale;
        return { scale, x: cx - (cx - v.x) * k, y: cy - (cy - v.y) * k };
      });
    },
    []
  );

  useEffect(() => {
    const el = svgRef.current;
    if (!el) return;
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [onWheel]);

  // --- gesture handlers ---
  const beginInteraction = (type, e, extra = {}) => {
    e.stopPropagation();
    const w = toWorld(e.clientX, e.clientY);
    interaction.current = {
      type,
      startWorld: w,
      startScreen: { x: e.clientX, y: e.clientY },
      startView: { ...view },
      ...extra,
    };
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
  };

  const onPointerMove = useCallback(
    (e) => {
      const it = interaction.current;
      if (!it) return;
      const w = toWorld(e.clientX, e.clientY);

      if (it.type === 'pan') {
        const dx = e.clientX - it.startScreen.x;
        const dy = e.clientY - it.startScreen.y;
        setView({ ...it.startView, x: it.startView.x + dx, y: it.startView.y + dy });
        return;
      }
      if (it.type === 'move-object' || it.type === 'move-pipe') {
        const dx = w.x - it.startWorld.x;
        const dy = w.y - it.startWorld.y;
        // hold Shift to snap an object's back flush to the nearest wall
        if (it.type === 'move-object' && e.shiftKey) {
          const o = objects.find((x) => x.id === it.id);
          if (o) {
            const desired = { x: it.orig.x + dx, y: it.orig.y + dy };
            updateObject(it.id, snapObjectToWall(o, room, desired));
            return;
          }
        }
        if (it.type === 'move-pipe' && it.origPath) {
          // translate every bend of a multi-section pipe
          updatePipe(it.id, {
            path: it.origPath.map((pt) => ({ x: maybeSnap(pt.x + dx), y: maybeSnap(pt.y + dy) })),
          });
          return;
        }
        const nx = maybeSnap(it.orig.x + dx);
        const ny = maybeSnap(it.orig.y + dy);
        if (it.type === 'move-object') updateObject(it.id, { x: nx, y: ny });
        else updatePipe(it.id, { x: nx, y: ny });
        return;
      }
      if (it.type === 'move-pipe-point') {
        setPipePoint(it.id, it.index, { x: maybeSnap(w.x), y: maybeSnap(w.y) });
        return;
      }
      if (it.type === 'move-light') {
        const dx = w.x - it.startWorld.x;
        const dy = w.y - it.startWorld.y;
        updateLight(it.id, { x: maybeSnap(it.orig.x + dx), y: maybeSnap(it.orig.y + dy) });
        return;
      }
      if (it.type === 'move-slope') {
        const dx = w.x - it.startWorld.x;
        const dy = w.y - it.startWorld.y;
        updateFixture(it.id, { x: maybeSnap(it.orig.x + dx), y: maybeSnap(it.orig.y + dy) });
        return;
      }
      if (it.type === 'move-fitting') {
        // world delta -> the object's local frame (undo its rotation)
        const dwx = w.x - it.startWorld.x;
        const dwy = w.y - it.startWorld.y;
        const a = (it.rotation * Math.PI) / 180;
        const ldx = dwx * Math.cos(a) + dwy * Math.sin(a);
        const ldy = -dwx * Math.sin(a) + dwy * Math.cos(a);
        const maxX = Math.max(0, it.halfW - it.fHalfW);
        const maxY = Math.max(0, it.halfD - it.fHalfD);
        const nx = Math.max(-maxX, Math.min(maxX, maybeSnap(it.orig.dx + ldx)));
        const ny = Math.max(-maxY, Math.min(maxY, maybeSnap(it.orig.dy + ldy)));
        updateFitting(it.objId, it.fid, { dx: nx, dy: ny });
        return;
      }
      if (it.type === 'rotate-object' || it.type === 'rotate-pipe') {
        const ang =
          (Math.atan2(w.y - it.center.y, w.x - it.center.x) * 180) / Math.PI + 90;
        const step = e.shiftKey ? 1 : 15;
        const rotation = Math.round(ang / step) * step;
        if (it.type === 'rotate-object') updateObject(it.id, { rotation });
        else updatePipe(it.id, { rotation });
        return;
      }
      if (it.type === 'move-vertex') {
        setRoomPoint(it.index, { x: maybeSnap(w.x), y: maybeSnap(w.y) });
        return;
      }
      if (it.type === 'move-fixture') {
        const { a, b } = it;
        const { t } = projectPointOnSegment(w, a, b);
        const wallLen = segmentLength(a, b);
        const offset = Math.max(
          0,
          Math.min(wallLen - it.fixtureWidth, maybeSnap(t * wallLen))
        );
        updateFixture(it.id, { offset });
        return;
      }
    },
    [toWorld, maybeSnap, updateObject, updatePipe, updateLight, updateFitting, setPipePoint, setRoomPoint, updateFixture, objects, room]
  );

  const onPointerUp = useCallback(() => {
    interaction.current = null;
    window.removeEventListener('pointermove', onPointerMove);
    window.removeEventListener('pointerup', onPointerUp);
  }, [onPointerMove]);

  // background pointer down = pan + clear selection
  const onBackgroundDown = (e) => {
    if (e.button !== 0 && e.button !== 1) return;
    clearSelection();
    beginInteraction('pan', e);
  };

  // --- keyboard shortcuts ---
  useEffect(() => {
    const onKey = (e) => {
      if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA') return;
      if (!selected) {
        if (e.key === 'Escape') clearSelection();
        return;
      }
      if (e.key === 'Escape') clearSelection();
      if (e.key === 'Delete' || e.key === 'Backspace') {
        e.preventDefault();
        if (selected.type === 'object') removeObject(selected.id);
        else if (selected.type === 'pipe') removePipe(selected.id);
        else if (selected.type === 'fixture') removeFixture(selected.id);
        else if (selected.type === 'light') removeLight(selected.id);
        else if (selected.type === 'vertex') removeRoomPoint(selected.index);
      }
      if (e.key === 'r' && selected.type === 'object') {
        const o = objects.find((x) => x.id === selected.id);
        if (o) updateObject(o.id, { rotation: (o.rotation + 90) % 360 });
      }
      // arrow keys nudge the selected item by 1cm (10cm with Shift)
      if (ui.nudgeEnabled && e.key.startsWith('Arrow')) {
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
          if (!f || f.type !== 'slope' || f.locked) return; // doors/windows wall-bound; locked slopes pinned
          e.preventDefault();
          updateFixture(f.id, { x: f.x + dx, y: f.y + dy });
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [selected, objects, pipes, lights, fixtures, ui.nudgeEnabled, clearSelection, removeObject, removePipe, removeFixture, removeLight, removeRoomPoint, updateObject, updatePipe, updateLight, updateFixture]);

  // counter-scaled on-screen size helper (keeps strokes/handles constant px)
  const px = (v) => v / view.scale;

  const zoomBy = (factor) => {
    const cx = size.w / 2;
    const cy = size.h / 2;
    setView((v) => {
      const scale = Math.max(MIN_SCALE, Math.min(MAX_SCALE, v.scale * factor));
      const k = scale / v.scale;
      return { scale, x: cx - (cx - v.x) * k, y: cy - (cy - v.y) * k };
    });
  };

  return (
    <div className="editor" ref={wrapRef}>
      <Toolbar onFit={fitToView} />

      <svg
        ref={svgRef}
        className="editor__canvas"
        width={size.w}
        height={size.h}
        onPointerDown={onBackgroundDown}
      >
        <defs>
          {/* diagonal hatch marking trimmable 'excess' regions */}
          <pattern
            id="excessHatch"
            width="8"
            height="8"
            patternUnits="userSpaceOnUse"
            patternTransform="rotate(45)"
          >
            <rect width="8" height="8" fill="#41557a22" />
            <line x1="0" y1="0" x2="0" y2="8" stroke="#41557a" strokeWidth="2" strokeOpacity="0.6" />
          </pattern>
        </defs>
        <g transform={`translate(${view.x},${view.y}) scale(${view.scale})`}>
          <RoomLayer
            room={room}
            fixtures={fixtures}
            ui={ui}
            selected={selected}
            px={px}
            select={select}
            onVertexDown={(index, e) =>
              beginInteraction('move-vertex', e, { index })
            }
            onEdgeAdd={(afterIndex, worldPt) =>
              insertRoomPoint(afterIndex, {
                x: maybeSnap(worldPt.x),
                y: maybeSnap(worldPt.y),
              })
            }
            onFixtureDown={(fixture, e) => {
              select({ type: 'fixture', id: fixture.id });
              const geo = fixtureGeometry(room, fixture);
              beginInteraction('move-fixture', e, {
                id: fixture.id,
                a: geo.a,
                b: geo.b,
                fixtureWidth: fixture.width,
              });
            }}
            toWorld={toWorld}
          />

          {/* pipes (fixed obstacles) */}
          {ui.showPipes &&
            pipes.map((p) => (
              <PipeShape
                key={p.id}
                pipe={p}
                px={px}
                showLabel={ui.showLabels !== false}
                hit={collisions.pipeHits.has(p.id)}
                selected={selected?.type === 'pipe' && selected.id === p.id}
                onDown={(e) => {
                  select({ type: 'pipe', id: p.id });
                  beginInteraction('move-pipe', e, p.path ? { id: p.id, origPath: p.path } : { id: p.id, orig: { x: p.x, y: p.y } });
                }}
                onRotateDown={(e) =>
                  beginInteraction('rotate-pipe', e, { id: p.id, center: { x: p.x, y: p.y } })
                }
                onPointDown={(i, e) => {
                  select({ type: 'pipe', id: p.id });
                  beginInteraction('move-pipe-point', e, { id: p.id, index: i });
                }}
                onAddBend={(afterIndex, mid) => insertPipeBend(p.id, afterIndex, { x: maybeSnap(mid.x), y: maybeSnap(mid.y) })}
              />
            ))}

          {/* cabinets / objects — drawn in layer order (floor, worktop, wall on top) */}
          {[...objects]
            .filter((o) => !o.unused && ui.visibleLayers?.[o.layer || 'floor'] !== false)
            .sort((a, b) => (LAYER_RANK[a.layer] || 0) - (LAYER_RANK[b.layer] || 0))
            .map((o) => (
            <ObjectShape
              key={o.id}
              obj={o}
              px={px}
              measure={ui.measure}
              showExcess={ui.showExcess}
              showLabel={ui.showLabels !== false}
              bad={collisions.badObjects.has(o.id)}
              onPipe={collisions.objectPipeHits.has(o.id)}
              selected={selected?.type === 'object' && selected.id === o.id}
              onDown={(e) => {
                select({ type: 'object', id: o.id });
                if (o.locked || !ui.nudgeEnabled) return; // locked or move-off: select only
                beginInteraction('move-object', e, { id: o.id, orig: { x: o.x, y: o.y } });
              }}
              onRotateDown={(e) =>
                beginInteraction('rotate-object', e, { id: o.id, center: { x: o.x, y: o.y } })
              }
              onFittingDown={(f, e) =>
                beginInteraction('move-fitting', e, {
                  objId: o.id,
                  fid: f.id,
                  orig: { dx: f.dx || 0, dy: f.dy || 0 },
                  rotation: o.rotation || 0,
                  halfW: o.width / 2,
                  halfD: o.depth / 2,
                  fHalfW: f.width / 2,
                  fHalfD: f.depth / 2,
                })
              }
            />
          ))}

          {/* gap measurements between neighbouring units (opt-in) */}
          {ui.measure?.unitGaps === true && (
            <UnitGapsLayer
              objects={objects.filter((o) => !o.unused && ui.visibleLayers?.[o.layer || 'floor'] !== false)}
              px={px}
            />
          )}

          {/* slopes (under-stairs etc.) — free-positioned fixtures */}
          {fixtures.filter((f) => f.type === 'slope').map((sl) => (
            <SlopeShape
              key={sl.id}
              slope={sl}
              px={px}
              selected={selected?.type === 'fixture' && selected.id === sl.id}
              onDown={(e) => {
                select({ type: 'fixture', id: sl.id });
                if (sl.locked) return; // locked slopes only select, never move
                beginInteraction('move-slope', e, { id: sl.id, orig: { x: sl.x, y: sl.y } });
              }}
            />
          ))}

          {/* lights */}
          {lights.map((l) => (
            <LightShape
              key={l.id}
              light={l}
              px={px}
              selected={selected?.type === 'light' && selected.id === l.id}
              onDown={(e) => {
                select({ type: 'light', id: l.id });
                beginInteraction('move-light', e, { id: l.id, orig: { x: l.x, y: l.y } });
              }}
            />
          ))}
        </g>
      </svg>

      <div className="editor__zoom">
        <Tooltip label="Zoom in" position="left">
          <ActionIcon variant="default" size="lg" onClick={() => zoomBy(1.2)}>
            <IconPlus size={18} />
          </ActionIcon>
        </Tooltip>
        <Tooltip label="Zoom out" position="left">
          <ActionIcon variant="default" size="lg" onClick={() => zoomBy(1 / 1.2)}>
            <IconMinus size={18} />
          </ActionIcon>
        </Tooltip>
        <Tooltip label="Fit to view" position="left">
          <ActionIcon variant="default" size="lg" onClick={fitToView}>
            <IconMaximize size={18} />
          </ActionIcon>
        </Tooltip>
      </div>

      <div className="editor__statusbar">
        <span>Zoom {(view.scale * 100).toFixed(0)}%</span>
        {cursorWorld && (
          <span>
            x {cursorWorld.x.toFixed(0)} · y {cursorWorld.y.toFixed(0)} cm
          </span>
        )}
        <span style={{ color: '#adb5bd' }}>|</span>
        <span>Drag to pan · scroll to zoom · R rotate · arrows nudge 1cm (Shift 10) · Shift+drag snaps to wall</span>
      </div>

      {/* track cursor for status bar */}
      <CursorTracker svgRef={svgRef} toWorld={toWorld} onMove={setCursorWorld} />
    </div>
  );
}

function CursorTracker({ svgRef, toWorld, onMove }) {
  useEffect(() => {
    const el = svgRef.current;
    if (!el) return;
    const handler = (e) => onMove(toWorld(e.clientX, e.clientY));
    const leave = () => onMove(null);
    el.addEventListener('pointermove', handler);
    el.addEventListener('pointerleave', leave);
    return () => {
      el.removeEventListener('pointermove', handler);
      el.removeEventListener('pointerleave', leave);
    };
  }, [svgRef, toWorld, onMove]);
  return null;
}
