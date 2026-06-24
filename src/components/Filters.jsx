import { Popover, Button, Switch, Stack, Text, Divider, Checkbox, Anchor } from '@mantine/core';
import { IconFilter } from '@tabler/icons-react';
import { useStore } from '../store/useStore';

const LAYERS = [
  { key: 'floor', label: 'Floor units' },
  { key: 'worktop', label: 'Worktops / surfaces' },
  { key: 'wall', label: 'Wall units' },
];

// Global visibility toggles for plan + 3D elements, consolidated in one place.
export default function Filters() {
  const ui = useStore((s) => s.ui);
  const setUi = useStore((s) => s.setUi);
  const layers = ui.visibleLayers || { floor: true, worktop: true, wall: true };
  const sw = (key, label, desc) => (
    <Switch
      size="xs"
      label={label}
      description={desc}
      checked={ui[key] !== false}
      onChange={(e) => setUi({ [key]: e.currentTarget.checked })}
    />
  );

  return (
    <Popover width={235} position="bottom-end" withArrow shadow="md">
      <Popover.Target>
        <Button size="xs" variant="default" leftSection={<IconFilter size={14} />}>
          Filters
        </Button>
      </Popover.Target>
      <Popover.Dropdown>
        <Stack gap={10}>
          {sw('showPipes', 'Pipes & obstacles')}
          {sw('showExcess', 'Trimmable excess')}
          {sw('showLabels', 'Names & labels', 'On units and pipes')}
          {sw('showGrid', 'Grid (2D)')}
          {sw('doorsAjar', 'Doors ajar (3D)')}
          <Divider label="Layers" labelPosition="left" />
          {LAYERS.map((l) => (
            <Checkbox
              key={l.key}
              size="xs"
              label={l.label}
              checked={layers[l.key] !== false}
              onChange={(e) => setUi({ visibleLayers: { ...layers, [l.key]: e.currentTarget.checked } })}
            />
          ))}
          <Anchor size="xs" onClick={() => setUi({ visibleLayers: { floor: true, worktop: true, wall: true } })}>
            Show all layers
          </Anchor>
          <Text size="10px" c="dimmed">
            Applies to 2D, 3D and collision checks — hidden units are ignored.
          </Text>
        </Stack>
      </Popover.Dropdown>
    </Popover>
  );
}
