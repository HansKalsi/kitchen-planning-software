import {
  NumberInput,
  TextInput,
  Group,
  Stack,
  Button,
  Text,
  ColorInput,
  Select,
  ActionIcon,
  Slider,
  Switch,
  Checkbox,
} from '@mantine/core';
import { IconCopy, IconTrash, IconRotateClockwise, IconLock, IconLockOpen, IconPlus, IconScissors } from '@tabler/icons-react';
import { useState } from 'react';
import { useStore, FITTING_TYPES } from '../../store/useStore';
import { segmentLength, trimAmounts } from '../../utils/geometry';

export default function ObjectProperties() {
  const [fitType, setFitType] = useState('sink');
  const selected = useStore((s) => s.selected);
  const objects = useStore((s) => s.objects);
  const addFitting = useStore((s) => s.addFitting);
  const updateFitting = useStore((s) => s.updateFitting);
  const removeFitting = useStore((s) => s.removeFitting);
  const pipes = useStore((s) => s.pipes);
  const fixtures = useStore((s) => s.fixtures);
  const room = useStore((s) => s.room);
  const updateObject = useStore((s) => s.updateObject);
  const updatePipe = useStore((s) => s.updatePipe);
  const updateFixture = useStore((s) => s.updateFixture);
  const removeObject = useStore((s) => s.removeObject);
  const removePipe = useStore((s) => s.removePipe);
  const removeFixture = useStore((s) => s.removeFixture);
  const removeRoomPoint = useStore((s) => s.removeRoomPoint);
  const duplicateObject = useStore((s) => s.duplicateObject);
  const detachOffcut = useStore((s) => s.detachOffcut);
  const addAdjoiningPipe = useStore((s) => s.addAdjoiningPipe);
  const lights = useStore((s) => s.lights);
  const updateLight = useStore((s) => s.updateLight);
  const removeLight = useStore((s) => s.removeLight);

  if (!selected) {
    return (
      <div style={{ padding: 14 }}>
        <Text fw={600} size="sm" mb={4}>
          Properties
        </Text>
        <Text size="xs" c="dimmed">
          Select an item on the canvas or in the list to edit its exact
          measurements, position and rotation.
        </Text>
      </div>
    );
  }

  // ---------------- OBJECT ----------------
  if (selected.type === 'object') {
    const o = objects.find((x) => x.id === selected.id);
    if (!o) return null;
    const up = (patch) => updateObject(o.id, patch);
    return (
      <Section title={o.kind === 'surface' ? 'Surface' : 'Cabinet'}>
        <TextInput size="xs" label="Name" value={o.name} onChange={(e) => up({ name: e.currentTarget.value })} />
        <Select
          size="xs"
          label="Layer (stacking)"
          description="items on different layers can sit on top of each other"
          value={o.layer || 'floor'}
          data={[
            { value: 'floor', label: 'Floor (base unit / appliance)' },
            { value: 'worktop', label: 'Worktop / surface' },
            { value: 'wall', label: 'Wall unit' },
          ]}
          onChange={(v) => up({ layer: v, kind: v === 'worktop' ? 'surface' : o.kind })}
        />
        {/* fixed fittings (sink / hob / …) */}
        <Text size="xs" c="dimmed">Fittings (fixed, sit in/on the unit)</Text>
        <Group gap={6} wrap="nowrap">
          <Select
            size="xs"
            style={{ flex: 1 }}
            value={fitType}
            onChange={setFitType}
            data={FITTING_TYPES.map((tp) => ({ value: tp, label: tp[0].toUpperCase() + tp.slice(1) }))}
          />
          <Button size="xs" variant="light" leftSection={<IconPlus size={13} />} onClick={() => addFitting(o.id, fitType)}>
            Add
          </Button>
        </Group>
        {(o.fittings || []).map((f) => (
          <div key={f.id} style={{ border: '1px solid #f1f3f5', borderRadius: 6, padding: 6 }}>
            <Group justify="space-between" mb={4}>
              <Text size="xs" fw={600} tt="capitalize">{f.type}</Text>
              <ActionIcon size="sm" variant="subtle" color="red" onClick={() => removeFitting(o.id, f.id)}>
                <IconTrash size={13} />
              </ActionIcon>
            </Group>
            <Group grow gap={6}>
              <NumberInput size="xs" label="W" min={1} value={f.width} onChange={(v) => updateFitting(o.id, f.id, { width: Number(v) || 0 })} />
              <NumberInput size="xs" label="D" min={1} value={f.depth} onChange={(v) => updateFitting(o.id, f.id, { depth: Number(v) || 0 })} />
              <NumberInput size="xs" label="X off" value={f.dx || 0} onChange={(v) => updateFitting(o.id, f.id, { dx: Number(v) || 0 })} />
              <NumberInput size="xs" label="Y off" value={f.dy || 0} onChange={(v) => updateFitting(o.id, f.id, { dy: Number(v) || 0 })} />
            </Group>
          </div>
        ))}
        {/* finished edges — preferably shown exposed (shuffle factors this in) */}
        <Text size="xs" c="dimmed">Finished edges (shown exposed where possible)</Text>
        <Group gap={10}>
          {['front', 'back', 'left', 'right'].map((edge) => (
            <Checkbox
              key={edge}
              size="xs"
              label={edge[0].toUpperCase() + edge.slice(1)}
              checked={!!(o.finishedEdges || {})[edge]}
              onChange={(e) => up({ finishedEdges: { ...(o.finishedEdges || {}), [edge]: e.currentTarget.checked } })}
            />
          ))}
        </Group>
        <Switch
          size="xs"
          label="I need this in the room (required)"
          description="shuffle will prioritise fitting it"
          checked={!!o.required}
          onChange={(e) => up({ required: e.currentTarget.checked })}
        />
        <Group grow gap={8}>
          <NumberInput size="xs" label="Width (cm)" min={1} value={o.width} onChange={(v) => up({ width: Number(v) || 0 })} />
          <NumberInput size="xs" label="Depth (cm)" min={1} value={o.depth} onChange={(v) => up({ depth: Number(v) || 0 })} />
        </Group>
        <Group grow gap={8}>
          <NumberInput size="xs" label="Height (cm)" min={1} value={o.height} onChange={(v) => up({ height: Number(v) || 0 })} />
          <NumberInput size="xs" label="Off floor (cm)" min={0} value={o.elevation} onChange={(v) => up({ elevation: Number(v) || 0 })} />
        </Group>
        <Text size="xs" c="dimmed">
          Trimmable excess (cm) — hatched red; could be cut off
        </Text>
        <Group grow gap={8}>
          <NumberInput size="xs" label="Back" min={0} max={o.depth} value={o.excessBack ?? o.excess ?? 0} onChange={(v) => up({ excessBack: Number(v) || 0 })} />
          <NumberInput size="xs" label="Left" min={0} max={o.width} value={o.excessLeft ?? 0} onChange={(v) => up({ excessLeft: Number(v) || 0 })} />
          <NumberInput size="xs" label="Right" min={0} max={o.width} value={o.excessRight ?? 0} onChange={(v) => up({ excessRight: Number(v) || 0 })} />
        </Group>
        {(() => {
          const ex = {
            back: o.excessBack ?? o.excess ?? 0,
            left: o.excessLeft ?? 0,
            right: o.excessRight ?? 0,
          };
          if (!(ex.back > 0 || ex.left > 0 || ex.right > 0)) return null;
          const cut = trimAmounts(o); // current cut amounts (cm), clamped
          const setCut = (side, v) => {
            const next = { back: cut.back, left: cut.left, right: cut.right, [side]: Math.max(0, Math.min(Number(v) || 0, ex[side])) };
            up({ trim: next, trimExcess: next.back > 0 || next.left > 0 || next.right > 0 });
          };
          const anyCut = cut.back > 0 || cut.left > 0 || cut.right > 0;
          return (
            <>
              <Text size="xs" c="dimmed">
                Cut off (cm) — how much to shave from each face (max = excess):
              </Text>
              <Group grow gap={8}>
                {ex.back > 0 && <NumberInput size="xs" label="Back" min={0} max={ex.back} value={cut.back} onChange={(v) => setCut('back', v)} />}
                {ex.left > 0 && <NumberInput size="xs" label="Left" min={0} max={ex.left} value={cut.left} onChange={(v) => setCut('left', v)} />}
                {ex.right > 0 && <NumberInput size="xs" label="Right" min={0} max={ex.right} value={cut.right} onChange={(v) => setCut('right', v)} />}
              </Group>
              {anyCut && (
                <Button
                  size="xs"
                  variant="light"
                  color="grape"
                  leftSection={<IconScissors size={14} />}
                  onClick={() => detachOffcut(o.id)}
                >
                  Cut off &amp; detach piece → Unused
                </Button>
              )}
            </>
          );
        })()}
        <Group grow gap={8}>
          <NumberInput size="xs" label="X (cm)" value={Math.round(o.x)} onChange={(v) => up({ x: Number(v) || 0 })} />
          <NumberInput size="xs" label="Y (cm)" value={Math.round(o.y)} onChange={(v) => up({ y: Number(v) || 0 })} />
        </Group>
        <div>
          <Text size="xs" mb={2}>
            Rotation: {o.rotation}°
          </Text>
          <Group gap={6} wrap="nowrap" align="center">
            <Slider
              style={{ flex: 1 }}
              min={0}
              max={359}
              value={o.rotation}
              onChange={(v) => up({ rotation: v })}
              label={(v) => `${v}°`}
            />
            <ActionIcon variant="default" onClick={() => up({ rotation: (o.rotation + 90) % 360 })}>
              <IconRotateClockwise size={16} />
            </ActionIcon>
          </Group>
        </div>
        <ColorInput size="xs" label="Colour" value={o.color} onChange={(v) => up({ color: v })} format="hex" swatches={['#74c0fc', '#63e6be', '#ffd43b', '#ffa8a8', '#b197fc', '#ffc078']} />
        <Button
          size="xs"
          variant={o.locked ? 'filled' : 'light'}
          color={o.locked ? 'gray' : 'teal'}
          leftSection={o.locked ? <IconLock size={14} /> : <IconLockOpen size={14} />}
          onClick={() => up({ locked: !o.locked })}
        >
          {o.locked ? 'Locked in place (click to unlock)' : 'Lock in place'}
        </Button>
        <Group grow gap={8} mt={4}>
          <Button size="xs" variant="default" leftSection={<IconCopy size={14} />} onClick={() => duplicateObject(o.id)}>
            Duplicate
          </Button>
          <Button size="xs" color="red" variant="light" leftSection={<IconTrash size={14} />} onClick={() => removeObject(o.id)}>
            Delete
          </Button>
        </Group>
      </Section>
    );
  }

  // ---------------- PIPE ----------------
  if (selected.type === 'pipe') {
    const p = pipes.find((x) => x.id === selected.id);
    if (!p) return null;
    const up = (patch) => updatePipe(p.id, patch);
    const isRun = Array.isArray(p.path) && p.path.length >= 2;
    const runLength = isRun
      ? p.path.reduce((sum, pt, i) => (i ? sum + Math.hypot(pt.x - p.path[i - 1].x, pt.y - p.path[i - 1].y) : 0), 0)
      : p.depth || 0;
    return (
      <Section title={isRun ? 'Pipe run (multi-section)' : 'Pipe / obstacle'}>
        <TextInput size="xs" label="Label" value={p.label} onChange={(e) => up({ label: e.currentTarget.value })} />
        <Group justify="space-between" gap={6}>
          <Text size="xs" c="dimmed">
            Total pipe length
          </Text>
          <Text size="xs" fw={600}>
            {Math.round(runLength)} cm
            {runLength >= 100 ? ` (${(runLength / 100).toFixed(2)} m)` : ''}
          </Text>
        </Group>
        {isRun ? (
          <>
            <Group grow gap={8}>
              <NumberInput size="xs" label="Diameter (cm)" min={1} value={p.width} onChange={(v) => up({ width: Number(v) || 0 })} />
              <NumberInput size="xs" label="Off floor (cm)" min={0} value={p.elevation} onChange={(v) => up({ elevation: Number(v) || 0 })} />
            </Group>
            <NumberInput size="xs" label="Vertical extent (cm)" min={1} value={p.height} onChange={(v) => up({ height: Number(v) || 0 })} />
            <Text size="xs" c="dimmed">
              {p.path.length} points. Drag the dots to bend it; use the + buttons to
              add sections.
            </Text>
          </>
        ) : (
          <>
            <Select
              size="xs"
              label="Direction"
              value={p.orientation || 'vertical'}
              data={[
                { value: 'vertical', label: 'Vertical riser' },
                { value: 'horizontal', label: 'Horizontal run' },
              ]}
              onChange={(v) => up({ orientation: v })}
            />
            <Group grow gap={8}>
              <NumberInput size="xs" label="Width (cm)" min={1} value={p.width} onChange={(v) => up({ width: Number(v) || 0 })} />
              <NumberInput size="xs" label="Length (cm)" min={1} value={p.depth} onChange={(v) => up({ depth: Number(v) || 0 })} />
            </Group>
            <Group grow gap={8}>
              <NumberInput size="xs" label="Off floor (cm)" min={0} value={p.elevation} onChange={(v) => up({ elevation: Number(v) || 0 })} />
              <NumberInput size="xs" label="Vertical (cm)" min={1} value={p.height} onChange={(v) => up({ height: Number(v) || 0 })} />
            </Group>
            <Group grow gap={8}>
              <NumberInput size="xs" label="X (cm)" value={Math.round(p.x)} onChange={(v) => up({ x: Number(v) || 0 })} />
              <NumberInput size="xs" label="Y (cm)" value={Math.round(p.y)} onChange={(v) => up({ y: Number(v) || 0 })} />
            </Group>
            <div>
              <Text size="xs" mb={2}>
                Rotation: {p.rotation}°
              </Text>
              <Slider min={0} max={359} value={p.rotation} onChange={(v) => up({ rotation: v })} label={(v) => `${v}°`} />
            </div>
          </>
        )}
        <Button size="xs" variant="light" color="orange" leftSection={<IconPlus size={14} />} onClick={() => addAdjoiningPipe(p.id)} mt={4}>
          Add adjoining pipe
        </Button>
        <Button size="xs" color="red" variant="light" leftSection={<IconTrash size={14} />} onClick={() => removePipe(p.id)}>
          Delete {isRun ? 'pipe run' : 'obstacle'}
        </Button>
      </Section>
    );
  }

  // ---------------- SLOPE ----------------
  if (selected.type === 'fixture' && fixtures.find((x) => x.id === selected.id)?.type === 'slope') {
    const f = fixtures.find((x) => x.id === selected.id);
    const up = (patch) => updateFixture(f.id, patch);
    return (
      <Section title="Slope (under stairs)">
        <Group grow gap={8}>
          <NumberInput size="xs" label="Width (cm)" min={10} value={f.width} onChange={(v) => up({ width: Number(v) || 0 })} />
          <NumberInput size="xs" label="Length (cm)" min={10} value={f.length} onChange={(v) => up({ length: Number(v) || 0 })} />
        </Group>
        <NumberInput size="xs" label="Floor to slope start (cm)" description="rises from here to the ceiling" min={0} value={f.lowHeight} onChange={(v) => up({ lowHeight: Number(v) || 0 })} />
        <Group grow gap={8}>
          <NumberInput size="xs" label="X (cm)" value={Math.round(f.x)} onChange={(v) => up({ x: Number(v) || 0 })} />
          <NumberInput size="xs" label="Y (cm)" value={Math.round(f.y)} onChange={(v) => up({ y: Number(v) || 0 })} />
        </Group>
        <div>
          <Text size="xs" mb={2}>
            Rotation: {f.rotation || 0}°
          </Text>
          <Slider min={0} max={359} value={f.rotation || 0} onChange={(v) => up({ rotation: v })} label={(v) => `${v}°`} />
        </div>
        <Button
          size="xs"
          variant={f.locked ? 'filled' : 'light'}
          color={f.locked ? 'gray' : 'teal'}
          leftSection={f.locked ? <IconLock size={14} /> : <IconLockOpen size={14} />}
          onClick={() => up({ locked: !f.locked })}
        >
          {f.locked ? 'Locked in place (click to unlock)' : 'Lock in place'}
        </Button>
        <Button size="xs" color="red" variant="light" leftSection={<IconTrash size={14} />} onClick={() => removeFixture(f.id)} mt={4}>
          Delete slope
        </Button>
      </Section>
    );
  }

  // ---------------- FIXTURE (door/window) ----------------
  if (selected.type === 'fixture') {
    const f = fixtures.find((x) => x.id === selected.id);
    if (!f) return null;
    const up = (patch) => updateFixture(f.id, patch);
    const wallOptions = room.points.map((a, i) => {
      const b = room.points[(i + 1) % room.points.length];
      return { value: String(i), label: `Wall ${i + 1} (${segmentLength(a, b).toFixed(0)} cm)` };
    });
    return (
      <Section title={f.type === 'door' ? 'Door' : 'Window'}>
        <Select size="xs" label="Type" value={f.type} data={[{ value: 'door', label: 'Door' }, { value: 'window', label: 'Window' }]} onChange={(v) => up({ type: v })} />
        <Select size="xs" label="On wall" value={String(f.wallIndex)} data={wallOptions} onChange={(v) => up({ wallIndex: Number(v) })} />
        <Group grow gap={8}>
          <NumberInput size="xs" label="Width (cm)" min={10} value={f.width} onChange={(v) => up({ width: Number(v) || 0 })} />
          <NumberInput size="xs" label="Offset (cm)" min={0} value={Math.round(f.offset)} onChange={(v) => up({ offset: Number(v) || 0 })} />
        </Group>
        <Group grow gap={8}>
          <NumberInput size="xs" label="Height (cm)" min={10} value={f.height} onChange={(v) => up({ height: Number(v) || 0 })} />
          <NumberInput size="xs" label="Sill / off floor (cm)" min={0} value={f.sill} onChange={(v) => up({ sill: Number(v) || 0 })} />
        </Group>
        <NumberInput
          size="xs"
          label={f.type === 'window' ? 'Inset / ledge depth (cm)' : 'Inset / reveal depth (cm)'}
          description="walls thicken to fit larger insets"
          min={0}
          value={f.inset ?? 0}
          onChange={(v) => up({ inset: Number(v) || 0 })}
        />
        <ColorInput
          size="xs"
          label="Colour (for colour-coding)"
          value={f.color || (f.type === 'window' ? '#4dabf7' : '#9b6b3f')}
          onChange={(v) => up({ color: v })}
          format="hex"
          swatches={['#9b6b3f', '#4dabf7', '#e8590c', '#2f9e44', '#ae3ec9', '#e03131', '#1098ad', '#f08c00']}
        />
        {f.type === 'door' && (
          <Group grow gap={8}>
            <Select
              size="xs"
              label="Opens"
              value={f.swing || 'in'}
              data={[{ value: 'in', label: 'Inwards' }, { value: 'out', label: 'Outwards' }]}
              onChange={(v) => up({ swing: v })}
            />
            <Select
              size="xs"
              label="Hinge"
              value={f.hinge || 'left'}
              data={[{ value: 'left', label: 'Left' }, { value: 'right', label: 'Right' }]}
              onChange={(v) => up({ hinge: v })}
            />
          </Group>
        )}
        <Button size="xs" color="red" variant="light" leftSection={<IconTrash size={14} />} onClick={() => removeFixture(f.id)} mt={4}>
          Delete {f.type}
        </Button>
      </Section>
    );
  }

  // ---------------- LIGHT ----------------
  if (selected.type === 'light') {
    const l = lights.find((x) => x.id === selected.id);
    if (!l) return null;
    const up = (patch) => updateLight(l.id, patch);
    return (
      <Section title="Light">
        <TextInput size="xs" label="Name" value={l.name} onChange={(e) => up({ name: e.currentTarget.value })} />
        <Group grow gap={8}>
          <NumberInput size="xs" label="X (cm)" value={Math.round(l.x)} onChange={(v) => up({ x: Number(v) || 0 })} />
          <NumberInput size="xs" label="Y (cm)" value={Math.round(l.y)} onChange={(v) => up({ y: Number(v) || 0 })} />
        </Group>
        <Group grow gap={8}>
          <NumberInput size="xs" label="Height (cm)" min={0} value={Math.round(l.elevation)} onChange={(v) => up({ elevation: Number(v) || 0 })} />
          <NumberInput size="xs" label="Brightness" min={0} max={5} step={0.1} value={l.intensity} onChange={(v) => up({ intensity: Number(v) || 0 })} />
        </Group>
        <ColorInput
          size="xs"
          label="Colour"
          value={l.color}
          onChange={(v) => up({ color: v })}
          format="hex"
          swatches={['#fff5e0', '#ffffff', '#ffd8a8', '#d0ebff', '#ffe066', '#b2f2bb']}
        />
        <Button size="xs" color="red" variant="light" leftSection={<IconTrash size={14} />} onClick={() => removeLight(l.id)} mt={4}>
          Delete light
        </Button>
      </Section>
    );
  }

  // ---------------- VERTEX ----------------
  if (selected.type === 'vertex') {
    const p = room.points[selected.index];
    if (!p) return null;
    return (
      <Section title={`Room corner ${selected.index + 1}`}>
        <Text size="xs" c="dimmed">
          Drag the corner on the canvas to reshape the room, or remove it.
        </Text>
        <Button
          size="xs"
          color="red"
          variant="light"
          leftSection={<IconTrash size={14} />}
          disabled={room.points.length <= 3}
          onClick={() => removeRoomPoint(selected.index)}
          mt={4}
        >
          Remove corner
        </Button>
      </Section>
    );
  }

  return null;
}

function Section({ title, children }) {
  return (
    <div style={{ padding: 14 }}>
      <Text fw={600} size="sm" mb={8}>
        {title}
      </Text>
      <Stack gap={8}>{children}</Stack>
    </div>
  );
}
