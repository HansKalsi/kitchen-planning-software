import { SegmentedControl, Switch, Divider, Group, Popover, Button, Checkbox, Stack } from '@mantine/core';
import { IconRuler2 } from '@tabler/icons-react';
import { useStore } from '../../store/useStore';

const MEASURES = [
  { key: 'wallLengths', label: 'Wall lengths' },
  { key: 'objectDims', label: 'Unit sizes' },
  { key: 'unitGaps', label: 'Gaps between units', default: false },
  { key: 'fixtureGaps', label: 'Door/window gaps' },
  { key: 'insets', label: 'Insets (ledge / reveal)' },
  { key: 'excess', label: 'Trimmable excess' },
];

export default function Toolbar() {
  const ui = useStore((s) => s.ui);
  const setUi = useStore((s) => s.setUi);
  const measure = ui.measure || {};
  const setMeasure = (key, val) => setUi({ measure: { ...measure, [key]: val } });

  return (
    <div className="editor__toolbar">
      <Switch
        size="sm"
        checked={ui.roomEditMode}
        onChange={(e) => setUi({ roomEditMode: e.currentTarget.checked })}
        label="Edit room"
      />

      <Divider orientation="vertical" />

      <Group gap={6} wrap="nowrap">
        <span style={{ fontSize: 12, color: '#868e96' }}>Snap</span>
        <SegmentedControl
          size="xs"
          value={String(ui.snapStep)}
          onChange={(v) => setUi({ snapStep: Number(v) })}
          data={[
            { label: 'Off', value: '0' },
            { label: '0.5', value: '0.5' },
            { label: '1', value: '1' },
            { label: '5', value: '5' },
            { label: '10', value: '10' },
          ]}
        />
      </Group>

      <Divider orientation="vertical" />

      <Popover width={210} position="bottom" withArrow shadow="md">
        <Popover.Target>
          <Button size="xs" variant="default" leftSection={<IconRuler2 size={14} />}>
            Measurements
          </Button>
        </Popover.Target>
        <Popover.Dropdown>
          <Stack gap={8}>
            {MEASURES.map((m) => (
              <Checkbox
                key={m.key}
                size="xs"
                label={m.label}
                checked={measure[m.key] ?? (m.default ?? true)}
                onChange={(e) => setMeasure(m.key, e.currentTarget.checked)}
              />
            ))}
          </Stack>
        </Popover.Dropdown>
      </Popover>
    </div>
  );
}
