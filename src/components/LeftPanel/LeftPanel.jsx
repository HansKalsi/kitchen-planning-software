import { useState } from 'react';
import {
  NumberInput,
  TextInput,
  Button,
  Group,
  Stack,
  Accordion,
  Select,
  SimpleGrid,
  Text,
  ColorSwatch,
  ColorInput,
  Switch,
  Collapse,
  UnstyledButton,
} from '@mantine/core';
import {
  IconPlus,
  IconBox,
  IconDoor,
  IconWindow,
  IconRuler2,
  IconBarrierBlock,
  IconArrowsShuffle,
  IconBulb,
  IconChevronRight,
  IconChevronDown,
} from '@tabler/icons-react';
import { useStore } from '../../store/useStore';
import { segmentLength } from '../../utils/geometry';
import LayoutPanel from './LayoutPanel';

const CABINET_PRESETS = [
  { name: 'Base unit 60', width: 60, depth: 60, height: 85 },
  { name: 'Base unit 50', width: 50, depth: 60, height: 85 },
  { name: 'Base unit 30', width: 30, depth: 60, height: 85 },
  { name: 'Corner unit', width: 90, depth: 90, height: 85 },
  { name: 'Wall unit 60', width: 60, depth: 35, height: 72, elevation: 145, layer: 'wall' },
  { name: 'Tall larder', width: 60, depth: 60, height: 200 },
  { name: 'Oven housing', width: 60, depth: 60, height: 85 },
  { name: 'Dishwasher', width: 60, depth: 60, height: 85 },
  { name: 'Fridge', width: 60, depth: 65, height: 180 },
  { name: 'Sink unit', width: 80, depth: 60, height: 85 },
  { name: 'Island', width: 120, depth: 80, height: 90 },
];

// Surfaces sit ON TOP of base units (worktop layer) so they never clash with them.
const SURFACE_PRESETS = [
  { name: 'Worktop', width: 60, depth: 60, height: 4, elevation: 85, layer: 'worktop', kind: 'surface', color: '#ced4da' },
  { name: 'Sink + worktop', width: 100, depth: 60, height: 4, elevation: 85, layer: 'worktop', kind: 'surface', fittings: [{ type: 'sink' }], color: '#ced4da' },
  { name: 'Breakfast bar', width: 140, depth: 45, height: 4, elevation: 90, layer: 'worktop', kind: 'surface', color: '#e9c9a8' },
  { name: 'Hob worktop', width: 60, depth: 60, height: 4, elevation: 85, layer: 'worktop', kind: 'surface', color: '#adb5bd' },
];

// Custom-unit type presets that set sensible layer/height/elevation.
const TYPE_DEFAULTS = {
  floor: { layer: 'floor', kind: 'cabinet', height: 85, elevation: 0 },
  wall: { layer: 'wall', kind: 'cabinet', height: 72, elevation: 145 },
  worktop: { layer: 'worktop', kind: 'surface', height: 4, elevation: 85 },
};

export default function LeftPanel() {
  const addObject = useStore((s) => s.addObject);
  const addPipe = useStore((s) => s.addPipe);
  const addFixture = useStore((s) => s.addFixture);
  const addLight = useStore((s) => s.addLight);
  const room = useStore((s) => s.room);
  const setRoomRect = useStore((s) => s.setRoomRect);
  const setWallHeight = useStore((s) => s.setWallHeight);

  // quick-add grids collapsed by default
  const [showQuick, setShowQuick] = useState(false);
  const [showSurfaces, setShowSurfaces] = useState(false);

  // custom cabinet form
  const [cab, setCab] = useState({
    name: 'Cabinet',
    width: 60,
    depth: 60,
    height: 85,
    elevation: 0,
    excessBack: 0,
    excessLeft: 0,
    excessRight: 0,
    layer: 'floor',
    kind: 'cabinet',
    sink: false,
  });
  const setCabType = (type) => setCab((c) => ({ ...c, ...TYPE_DEFAULTS[type] }));

  // room rect form
  const [rect, setRect] = useState({ width: 400, height: 300 });

  // fixture form
  const [fix, setFix] = useState({ type: 'door', wallIndex: '0', width: 80, color: '#9b6b3f', length: 100, lowHeight: 120, inset: 0 });

  // light form
  const [lightForm, setLightForm] = useState({ name: 'Ceiling light', intensity: 0.9, color: '#fff5e0', elevation: room.wallHeight ? room.wallHeight - 10 : 230 });

  // pipe form
  const [pipe, setPipe] = useState({
    label: 'Pipe',
    width: 10,
    depth: 10,
    orientation: 'vertical',
    elevation: 0,
    height: 240,
  });

  const wallOptions = room.points.map((a, i) => {
    const b = room.points[(i + 1) % room.points.length];
    return {
      value: String(i),
      label: `Wall ${i + 1} (${segmentLength(a, b).toFixed(0)} cm)`,
    };
  });

  return (
    <Accordion multiple defaultValue={['cabinets', 'room']} variant="separated">
      {/* ------------------- CABINETS ------------------- */}
      <Accordion.Item value="cabinets">
        <Accordion.Control icon={<IconBox size={18} />}>Cabinets & units</Accordion.Control>
        <Accordion.Panel>
          <UnstyledButton onClick={() => setShowQuick((v) => !v)} mb={6} style={{ width: '100%' }}>
            <Group gap={4} wrap="nowrap">
              {showQuick ? <IconChevronDown size={14} /> : <IconChevronRight size={14} />}
              <Text size="xs" c="dimmed">Quick add ({CABINET_PRESETS.length})</Text>
            </Group>
          </UnstyledButton>
          <Collapse in={showQuick}>
            <SimpleGrid cols={2} spacing={6} mb="sm">
              {CABINET_PRESETS.map((p) => (
                <Button key={p.name} size="xs" variant="light" justify="space-between" rightSection={<IconPlus size={13} />} onClick={() => addObject(p)} styles={{ label: { fontSize: 11 } }}>
                  {p.name}
                </Button>
              ))}
            </SimpleGrid>
          </Collapse>

          <UnstyledButton onClick={() => setShowSurfaces((v) => !v)} mb={6} style={{ width: '100%' }}>
            <Group gap={4} wrap="nowrap">
              {showSurfaces ? <IconChevronDown size={14} /> : <IconChevronRight size={14} />}
              <Text size="xs" c="dimmed">Surfaces — sit on top ({SURFACE_PRESETS.length})</Text>
            </Group>
          </UnstyledButton>
          <Collapse in={showSurfaces}>
            <SimpleGrid cols={2} spacing={6} mb="sm">
              {SURFACE_PRESETS.map((p) => (
                <Button key={p.name} size="xs" variant="light" color="gray" justify="space-between" rightSection={<IconPlus size={13} />} onClick={() => addObject(p)} styles={{ label: { fontSize: 11 } }}>
                  {p.name}
                </Button>
              ))}
            </SimpleGrid>
          </Collapse>

          <Text size="xs" c="dimmed" mb={6} mt="sm">
            Custom unit
          </Text>
          <Stack gap={8}>
            <TextInput
              size="xs"
              label="Name"
              value={cab.name}
              onChange={(e) => setCab({ ...cab, name: e.currentTarget.value })}
            />
            <Select
              size="xs"
              label="Type / layer"
              value={cab.layer}
              data={[
                { value: 'floor', label: 'Floor cabinet (on the floor)' },
                { value: 'wall', label: 'Wall unit (mounted high)' },
                { value: 'worktop', label: 'Worktop surface (on top of base units)' },
              ]}
              onChange={(v) => setCabType(v)}
            />
            <Group grow gap={8}>
              <NumberInput
                size="xs"
                label="Width (cm)"
                min={5}
                max={600}
                value={cab.width}
                onChange={(v) => setCab({ ...cab, width: Number(v) || 0 })}
              />
              <NumberInput
                size="xs"
                label="Depth (cm)"
                min={5}
                max={600}
                value={cab.depth}
                onChange={(v) => setCab({ ...cab, depth: Number(v) || 0 })}
              />
            </Group>
            <Group grow gap={8}>
              <NumberInput
                size="xs"
                label="Height (cm)"
                min={1}
                max={300}
                value={cab.height}
                onChange={(v) => setCab({ ...cab, height: Number(v) || 0 })}
              />
              <NumberInput
                size="xs"
                label="Off floor (cm)"
                description="for wall units"
                min={0}
                max={300}
                value={cab.elevation}
                onChange={(v) => setCab({ ...cab, elevation: Number(v) || 0 })}
              />
            </Group>
            <Text size="xs" c="dimmed">
              Trimmable excess (cm) — could be cut off to save space
            </Text>
            <Group grow gap={8}>
              <NumberInput size="xs" label="Back" min={0} max={cab.depth} value={cab.excessBack} onChange={(v) => setCab({ ...cab, excessBack: Number(v) || 0 })} />
              <NumberInput size="xs" label="Left" min={0} max={cab.width} value={cab.excessLeft} onChange={(v) => setCab({ ...cab, excessLeft: Number(v) || 0 })} />
              <NumberInput size="xs" label="Right" min={0} max={cab.width} value={cab.excessRight} onChange={(v) => setCab({ ...cab, excessRight: Number(v) || 0 })} />
            </Group>
            <Text size="xs" c="dimmed">
              Add sink/hob fittings after creating, from the unit’s properties.
            </Text>
            <Button size="xs" leftSection={<IconPlus size={14} />} onClick={() => addObject(cab)}>
              Add custom unit
            </Button>
          </Stack>
        </Accordion.Panel>
      </Accordion.Item>

      {/* ------------------- ROOM ------------------- */}
      <Accordion.Item value="room">
        <Accordion.Control icon={<IconRuler2 size={18} />}>Room</Accordion.Control>
        <Accordion.Panel>
          <Text size="xs" c="dimmed" mb={8}>
            Set a rectangular room, then toggle <b>Edit room</b> on the canvas to
            drag corners or add breakpoints (the + buttons on each wall) for
            non-square layouts.
          </Text>
          <Group grow gap={8} mb={8}>
            <NumberInput
              size="xs"
              label="Width (cm)"
              min={50}
              value={rect.width}
              onChange={(v) => setRect({ ...rect, width: Number(v) || 0 })}
            />
            <NumberInput
              size="xs"
              label="Height (cm)"
              min={50}
              value={rect.height}
              onChange={(v) => setRect({ ...rect, height: Number(v) || 0 })}
            />
          </Group>
          <Button
            size="xs"
            variant="light"
            fullWidth
            onClick={() => setRoomRect(rect.width, rect.height)}
          >
            Apply rectangular room
          </Button>
          <NumberInput
            mt={8}
            size="xs"
            label="Wall height (cm)"
            description="ceiling height, used in the 3D view"
            min={100}
            max={400}
            value={room.wallHeight ?? 240}
            onChange={(v) => setWallHeight(Number(v) || 240)}
          />
        </Accordion.Panel>
      </Accordion.Item>

      {/* ------------------- DOORS & WINDOWS ------------------- */}
      <Accordion.Item value="fixtures">
        <Accordion.Control icon={<IconDoor size={18} />}>Doors & windows</Accordion.Control>
        <Accordion.Panel>
          <Stack gap={8}>
            <Select
              size="xs"
              label="Type"
              value={fix.type}
              data={[
                { value: 'door', label: 'Door' },
                { value: 'window', label: 'Window' },
                { value: 'slope', label: 'Slope (under stairs)' },
              ]}
              onChange={(v) => setFix({ ...fix, type: v, color: v === 'window' ? '#4dabf7' : v === 'slope' ? '#868e96' : '#9b6b3f' })}
            />
            {fix.type === 'slope' ? (
              <>
                <Group grow gap={8}>
                  <NumberInput size="xs" label="Width (cm)" min={10} value={fix.width} onChange={(v) => setFix({ ...fix, width: Number(v) || 0 })} />
                  <NumberInput size="xs" label="Length (cm)" min={10} value={fix.length} onChange={(v) => setFix({ ...fix, length: Number(v) || 0 })} />
                </Group>
                <NumberInput size="xs" label="Floor to slope start (cm)" description="rises from here up to the ceiling" min={0} value={fix.lowHeight} onChange={(v) => setFix({ ...fix, lowHeight: Number(v) || 0 })} />
                <Button size="xs" color="gray" onClick={() => addFixture({ type: 'slope', width: fix.width, length: fix.length, lowHeight: fix.lowHeight, color: '#868e96' })}>
                  Add slope
                </Button>
                <Text size="xs" c="dimmed">
                  A fixed under-stairs slope. Drag it to position; dashed in the plan,
                  shown transparent in 3D.
                </Text>
              </>
            ) : (
              <>
                <Select
                  size="xs"
                  label="On wall"
                  value={fix.wallIndex}
                  data={wallOptions}
                  onChange={(v) => setFix({ ...fix, wallIndex: v })}
                />
                <Group grow gap={8}>
                  <NumberInput
                    size="xs"
                    label="Width (cm)"
                    min={20}
                    value={fix.width}
                    onChange={(v) => setFix({ ...fix, width: Number(v) || 0 })}
                  />
                  <NumberInput
                    size="xs"
                    label="Inset (cm)"
                    description={fix.type === 'window' ? 'ledge depth' : 'reveal depth'}
                    min={0}
                    value={fix.inset}
                    onChange={(v) => setFix({ ...fix, inset: Number(v) || 0 })}
                  />
                </Group>
                <ColorInput
                  size="xs"
                  label="Colour"
                  value={fix.color}
                  onChange={(v) => setFix({ ...fix, color: v })}
                  format="hex"
                  swatches={['#9b6b3f', '#4dabf7', '#e8590c', '#2f9e44', '#ae3ec9', '#e03131', '#1098ad', '#f08c00']}
                />
                <Button
                  size="xs"
                  leftSection={fix.type === 'door' ? <IconDoor size={14} /> : <IconWindow size={14} />}
                  onClick={() =>
                    addFixture({ type: fix.type, wallIndex: Number(fix.wallIndex), width: fix.width, color: fix.color, inset: fix.inset, offset: 40 })
                  }
                >
                  Add {fix.type}
                </Button>
                <Text size="xs" c="dimmed">
                  Drag a door/window along its wall in the canvas to reposition.
                </Text>
              </>
            )}
          </Stack>
        </Accordion.Panel>
      </Accordion.Item>

      {/* ------------------- PIPES ------------------- */}
      <Accordion.Item value="pipes">
        <Accordion.Control icon={<IconBarrierBlock size={18} />}>Pipes & obstacles</Accordion.Control>
        <Accordion.Panel>
          <Stack gap={8}>
            <TextInput
              size="xs"
              label="Label"
              value={pipe.label}
              onChange={(e) => setPipe({ ...pipe, label: e.currentTarget.value })}
            />
            <Select
              size="xs"
              label="Direction"
              value={pipe.orientation}
              data={[
                { value: 'vertical', label: 'Vertical riser (floor → ceiling)' },
                { value: 'horizontal', label: 'Horizontal run (along wall)' },
              ]}
              onChange={(v) =>
                setPipe((p) =>
                  v === 'vertical'
                    ? { ...p, orientation: v, width: 10, depth: 10, elevation: 0, height: 240 }
                    : { ...p, orientation: v, width: 8, depth: 100, elevation: 200, height: 8 }
                )
              }
            />
            <Group grow gap={8}>
              <NumberInput
                size="xs"
                label="Width (cm)"
                min={1}
                value={pipe.width}
                onChange={(v) => setPipe({ ...pipe, width: Number(v) || 0 })}
              />
              <NumberInput
                size="xs"
                label={pipe.orientation === 'horizontal' ? 'Run length (cm)' : 'Depth (cm)'}
                min={1}
                value={pipe.depth}
                onChange={(v) => setPipe({ ...pipe, depth: Number(v) || 0 })}
              />
            </Group>
            <Group grow gap={8}>
              <NumberInput
                size="xs"
                label="Height off floor (cm)"
                min={0}
                value={pipe.elevation}
                onChange={(v) => setPipe({ ...pipe, elevation: Number(v) || 0 })}
              />
              <NumberInput
                size="xs"
                label="Vertical extent (cm)"
                min={1}
                value={pipe.height}
                onChange={(v) => setPipe({ ...pipe, height: Number(v) || 0 })}
              />
            </Group>
            <Group grow gap={8}>
              <Button
                size="xs"
                color="orange"
                leftSection={<IconBarrierBlock size={14} />}
                onClick={() => addPipe(pipe)}
              >
                Add obstacle
              </Button>
              <Button
                size="xs"
                variant="light"
                color="orange"
                onClick={() => {
                  const cx = room.points.reduce((a, p) => a + p.x, 0) / room.points.length;
                  const cy = room.points.reduce((a, p) => a + p.y, 0) / room.points.length;
                  addPipe({
                    label: pipe.label || 'Pipe run',
                    width: pipe.width,
                    elevation: pipe.elevation,
                    height: pipe.height,
                    path: [
                      { x: cx - 80, y: cy },
                      { x: cx + 80, y: cy },
                    ],
                  });
                }}
              >
                Add pipe run
              </Button>
            </Group>
            <Group gap={6} align="center" wrap="nowrap">
              <ColorSwatch color="#f59f00" size={12} />
              <Text size="xs" c="dimmed">
                A <b>pipe run</b> turns/twists — select it, drag the dots, and use the
                + buttons to add bends. Clashing with a unit turns it red.
              </Text>
            </Group>
          </Stack>
        </Accordion.Panel>
      </Accordion.Item>

      {/* ------------------- LIGHTING ------------------- */}
      <Accordion.Item value="lights">
        <Accordion.Control icon={<IconBulb size={18} />}>Lighting</Accordion.Control>
        <Accordion.Panel>
          <Stack gap={8}>
            <TextInput
              size="xs"
              label="Name"
              value={lightForm.name}
              onChange={(e) => setLightForm({ ...lightForm, name: e.currentTarget.value })}
            />
            <Group grow gap={8}>
              <NumberInput
                size="xs"
                label="Brightness"
                min={0}
                max={5}
                step={0.1}
                value={lightForm.intensity}
                onChange={(v) => setLightForm({ ...lightForm, intensity: Number(v) || 0 })}
              />
              <NumberInput
                size="xs"
                label="Height (cm)"
                min={0}
                value={lightForm.elevation}
                onChange={(v) => setLightForm({ ...lightForm, elevation: Number(v) || 0 })}
              />
            </Group>
            <ColorInput
              size="xs"
              label="Colour"
              value={lightForm.color}
              onChange={(v) => setLightForm({ ...lightForm, color: v })}
              format="hex"
              swatches={['#fff5e0', '#ffffff', '#ffd8a8', '#d0ebff', '#ffe066', '#b2f2bb']}
            />
            <Button size="xs" color="yellow" leftSection={<IconBulb size={14} />} onClick={() => addLight(lightForm)}>
              Add light
            </Button>
            <Text size="xs" c="dimmed">
              Drops a light at the room centre (drag it in the editor). Defaults to
              ceiling height. Visible in the 3D view.
            </Text>
          </Stack>
        </Accordion.Panel>
      </Accordion.Item>

      {/* ------------------- AUTO-ARRANGE & LAYOUTS ------------------- */}
      <Accordion.Item value="layouts">
        <Accordion.Control icon={<IconArrowsShuffle size={18} />}>Shuffle & saved layouts</Accordion.Control>
        <Accordion.Panel>
          <LayoutPanel />
        </Accordion.Panel>
      </Accordion.Item>
    </Accordion>
  );
}
