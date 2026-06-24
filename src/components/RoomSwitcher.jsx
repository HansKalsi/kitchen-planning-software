import { useState } from 'react';
import {
  Menu,
  Button,
  Modal,
  TextInput,
  NumberInput,
  Group,
  Stack,
  ActionIcon,
  Text,
  Divider,
} from '@mantine/core';
import {
  IconChevronDown,
  IconPlus,
  IconTrash,
  IconPencil,
  IconCheck,
  IconHomePlus,
} from '@tabler/icons-react';
import { useStore } from '../store/useStore';

export default function RoomSwitcher() {
  const rooms = useStore((s) => s.rooms);
  const activeRoomId = useStore((s) => s.activeRoomId);
  const switchRoom = useStore((s) => s.switchRoom);
  const newRoom = useStore((s) => s.newRoom);
  const renameRoom = useStore((s) => s.renameRoom);
  const deleteRoom = useStore((s) => s.deleteRoom);

  const active = rooms.find((r) => r.id === activeRoomId) || rooms[0];

  const [newOpen, setNewOpen] = useState(false);
  const [renameOpen, setRenameOpen] = useState(false);
  const [form, setForm] = useState({ name: '', width: 400, height: 300 });
  const [renameVal, setRenameVal] = useState('');

  const openNew = () => {
    setForm({ name: `Room ${rooms.length + 1}`, width: 400, height: 300 });
    setNewOpen(true);
  };
  const createRoom = () => {
    newRoom({ name: form.name.trim() || `Room ${rooms.length + 1}`, width: form.width, height: form.height });
    setNewOpen(false);
  };
  const openRename = () => {
    setRenameVal(active?.name || '');
    setRenameOpen(true);
  };
  const doRename = () => {
    renameRoom(activeRoomId, renameVal.trim() || active.name);
    setRenameOpen(false);
  };

  return (
    <>
      <Menu shadow="md" width={260} position="bottom-start">
        <Menu.Target>
          <Button
            variant="light"
            color="teal"
            size="xs"
            rightSection={<IconChevronDown size={14} />}
            leftSection={<IconHomePlus size={14} />}
          >
            {active?.name || 'Room'}
          </Button>
        </Menu.Target>
        <Menu.Dropdown>
          <Menu.Label>Rooms ({rooms.length})</Menu.Label>
          {rooms.map((r) => (
            <Menu.Item
              key={r.id}
              onClick={() => switchRoom(r.id)}
              leftSection={r.id === activeRoomId ? <IconCheck size={14} /> : <span style={{ width: 14 }} />}
              rightSection={
                rooms.length > 1 ? (
                  <ActionIcon
                    component="div"
                    size="sm"
                    variant="subtle"
                    color="red"
                    onClick={(e) => {
                      e.stopPropagation();
                      deleteRoom(r.id);
                    }}
                  >
                    <IconTrash size={13} />
                  </ActionIcon>
                ) : null
              }
            >
              {r.name}
            </Menu.Item>
          ))}
          <Divider />
          <Menu.Item leftSection={<IconPencil size={14} />} onClick={openRename}>
            Rename current room
          </Menu.Item>
          <Menu.Item leftSection={<IconPlus size={14} />} onClick={openNew}>
            New room…
          </Menu.Item>
        </Menu.Dropdown>
      </Menu>

      {/* New room — ask for internal dimensions first */}
      <Modal opened={newOpen} onClose={() => setNewOpen(false)} title="New room" centered size="sm">
        <Stack gap={10}>
          <Text size="sm" c="dimmed">
            Enter the room’s <b>internal</b> dimensions (the usable floor space).
            You can fine-tune the shape, add breakpoints, doors and windows
            afterwards.
          </Text>
          <TextInput
            label="Name"
            value={form.name}
            onChange={(e) => setForm({ ...form, name: e.currentTarget.value })}
          />
          <Group grow>
            <NumberInput
              label="Internal width (cm)"
              min={50}
              value={form.width}
              onChange={(v) => setForm({ ...form, width: Number(v) || 0 })}
            />
            <NumberInput
              label="Internal length (cm)"
              min={50}
              value={form.height}
              onChange={(v) => setForm({ ...form, height: Number(v) || 0 })}
            />
          </Group>
          <Group justify="flex-end" mt={4}>
            <Button variant="default" onClick={() => setNewOpen(false)}>
              Cancel
            </Button>
            <Button leftSection={<IconPlus size={16} />} onClick={createRoom}>
              Create room
            </Button>
          </Group>
        </Stack>
      </Modal>

      {/* Rename */}
      <Modal opened={renameOpen} onClose={() => setRenameOpen(false)} title="Rename room" centered size="sm">
        <Stack gap={10}>
          <TextInput
            label="Room name"
            value={renameVal}
            onChange={(e) => setRenameVal(e.currentTarget.value)}
            onKeyDown={(e) => e.key === 'Enter' && doRename()}
            data-autofocus
          />
          <Group justify="flex-end">
            <Button variant="default" onClick={() => setRenameOpen(false)}>
              Cancel
            </Button>
            <Button onClick={doRename}>Save</Button>
          </Group>
        </Stack>
      </Modal>
    </>
  );
}
