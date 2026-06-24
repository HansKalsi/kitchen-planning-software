import { useEffect, useState, useCallback } from 'react';
import {
  Button,
  Group,
  Stack,
  Text,
  TextInput,
  ActionIcon,
  Divider,
  ScrollArea,
  Tooltip,
  Switch,
} from '@mantine/core';
import {
  IconArrowsShuffle,
  IconArrowBackUp,
  IconDeviceFloppy,
  IconTrash,
  IconFolderOpen,
} from '@tabler/icons-react';
import { useStore } from '../../store/useStore';
import { listLayouts, saveLayout, loadLayout, deleteLayout } from '../../store/layouts';

export default function LayoutPanel() {
  const shuffle = useStore((s) => s.shuffle);
  const undoShuffle = useStore((s) => s.undoShuffle);
  const objects = useStore((s) => s.objects);

  const [result, setResult] = useState(null);
  const [canUndo, setCanUndo] = useState(false);
  const [preferTrim, setPreferTrim] = useState(false);
  const [name, setName] = useState('');
  const [saved, setSaved] = useState([]);
  const [busy, setBusy] = useState(false);

  const lockedCount = objects.filter((o) => o.locked).length;

  const refresh = useCallback(async () => {
    setSaved(await listLayouts());
  }, []);
  useEffect(() => {
    refresh();
  }, [refresh]);

  const doShuffle = () => {
    const r = shuffle({ preferTrim });
    setResult(r);
    setCanUndo(true);
  };
  const doUndo = () => {
    undoShuffle();
    setCanUndo(false);
    setResult(null);
  };

  const doSave = async () => {
    if (!name.trim()) return;
    setBusy(true);
    try {
      await saveLayout(name.trim());
      setName('');
      await refresh();
    } finally {
      setBusy(false);
    }
  };
  const doLoad = async (slug) => {
    setBusy(true);
    try {
      await loadLayout(slug);
    } finally {
      setBusy(false);
    }
  };
  const doDelete = async (slug) => {
    await deleteLayout(slug);
    await refresh();
  };

  return (
    <Stack gap={10}>
      <div>
        <Group justify="space-between" mb={4}>
          <Text fw={600} size="sm">
            Auto-arrange
          </Text>
          {lockedCount > 0 && (
            <Text size="xs" c="dimmed">
              {lockedCount} locked
            </Text>
          )}
        </Group>
        <Text size="xs" c="dimmed" mb={8}>
          Shuffle packs unlocked floor units back-to-wall, skipping door
          openings and keeping tall units clear of windows. Lock the units you
          want to keep in place first (in their properties).
        </Text>
        <Switch
          size="xs"
          mb={8}
          label="Trim excess to fit"
          description="prefer cutting trimmable backs so units pack tighter / fit shallow rooms"
          checked={preferTrim}
          onChange={(e) => setPreferTrim(e.currentTarget.checked)}
        />
        <Group grow gap={8}>
          <Button size="xs" leftSection={<IconArrowsShuffle size={14} />} onClick={doShuffle}>
            Shuffle
          </Button>
          <Button
            size="xs"
            variant="default"
            leftSection={<IconArrowBackUp size={14} />}
            disabled={!canUndo}
            onClick={doUndo}
          >
            Undo
          </Button>
        </Group>
        {result && (
          <>
            <Text size="xs" c={result.placed < result.total ? 'orange' : 'teal'} mt={6}>
              Placed {result.placed} of {result.total} unlocked units
              {result.placed < result.total ? ` — ${result.total - result.placed} set aside in “Unused units”.` : '.'}
            </Text>
            {result.requiredMissing > 0 && (
              <Text size="xs" c="red" fw={600} mt={2}>
                ⚠ {result.requiredMissing} required unit
                {result.requiredMissing > 1 ? 's' : ''} couldn’t be placed.
              </Text>
            )}
          </>
        )}
      </div>

      <Divider />

      <div>
        <Text fw={600} size="sm" mb={6}>
          Saved layouts
        </Text>
        <Group gap={6} align="flex-end" wrap="nowrap">
          <TextInput
            size="xs"
            style={{ flex: 1 }}
            placeholder="Layout name"
            value={name}
            onChange={(e) => setName(e.currentTarget.value)}
            onKeyDown={(e) => e.key === 'Enter' && doSave()}
          />
          <Button size="xs" leftSection={<IconDeviceFloppy size={14} />} onClick={doSave} loading={busy} disabled={!name.trim()}>
            Save
          </Button>
        </Group>

        <ScrollArea.Autosize mah={220} mt={8}>
          {saved.length === 0 && (
            <Text size="xs" c="dimmed">
              No saved layouts yet. Save the current plan above to reuse it later.
            </Text>
          )}
          {saved.map((l) => (
            <Group key={l.slug} gap={6} wrap="nowrap" justify="space-between" mb={4}>
              <div style={{ minWidth: 0, flex: 1 }}>
                <Text size="xs" fw={600} truncate>
                  {l.name}
                </Text>
                {l.savedAt && (
                  <Text size="10px" c="dimmed">
                    {new Date(l.savedAt).toLocaleString()}
                  </Text>
                )}
              </div>
              <Tooltip label="Load">
                <ActionIcon size="sm" variant="light" onClick={() => doLoad(l.slug)}>
                  <IconFolderOpen size={14} />
                </ActionIcon>
              </Tooltip>
              <Tooltip label="Delete">
                <ActionIcon size="sm" variant="light" color="red" onClick={() => doDelete(l.slug)}>
                  <IconTrash size={14} />
                </ActionIcon>
              </Tooltip>
            </Group>
          ))}
        </ScrollArea.Autosize>
      </div>
    </Stack>
  );
}
