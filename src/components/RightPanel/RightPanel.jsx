import {
  Text,
  Stack,
  Divider,
  ScrollArea,
  Badge,
  Group,
  ActionIcon,
} from '@mantine/core';
import { IconChevronRight, IconChevronDown } from '@tabler/icons-react';
import { useMemo, useState, Fragment } from 'react';
import { useStore } from '../../store/useStore';
import { computeCollisions } from '../../utils/scene';
import ObjectProperties from './ObjectProperties';

export default function RightPanel() {
  const objects = useStore((s) => s.objects);
  const pipes = useStore((s) => s.pipes);
  const fixtures = useStore((s) => s.fixtures);
  const lights = useStore((s) => s.lights);
  const room = useStore((s) => s.room);
  const selected = useStore((s) => s.selected);
  const select = useStore((s) => s.select);
  const placeObject = useStore((s) => s.placeObject);

  const usedObjects = objects.filter((o) => !o.unused);
  const unusedObjects = objects.filter((o) => o.unused);

  const visibleLayers = useStore((s) => s.ui.visibleLayers);
  const collisions = useMemo(
    () => computeCollisions({ objects, pipes, room, visibleLayers }),
    [objects, pipes, room, visibleLayers]
  );

  const isSel = (type, id) => selected?.type === type && selected?.id === id;

  // pipe tree: branches (parentId) nest under their parent
  const [collapsed, setCollapsed] = useState({});
  const pipeIds = new Set(pipes.map((p) => p.id));
  const rootPipes = pipes.filter((p) => !p.parentId || !pipeIds.has(p.parentId));
  const childrenOf = (pid) => pipes.filter((p) => p.parentId === pid);

  const renderPipe = (p, depth) => {
    const kids = childrenOf(p.id);
    const isCol = collapsed[p.id];
    return (
      <Fragment key={p.id}>
        <div
          className={`object-row ${isSel('pipe', p.id) ? 'object-row--selected' : ''}`}
          style={{ marginLeft: depth * 14 }}
          onClick={() => select({ type: 'pipe', id: p.id })}
        >
          {kids.length > 0 ? (
            <ActionIcon
              size="xs"
              variant="subtle"
              color="gray"
              onClick={(e) => {
                e.stopPropagation();
                setCollapsed((c) => ({ ...c, [p.id]: !c[p.id] }));
              }}
            >
              {isCol ? <IconChevronRight size={14} /> : <IconChevronDown size={14} />}
            </ActionIcon>
          ) : (
            <span style={{ width: 18, flex: '0 0 auto' }} />
          )}
          <span className="object-row__swatch" style={{ background: '#f59f00' }} />
          <div className="object-row__meta">
            <div className="object-row__name">
              {p.label}
              {kids.length > 0 ? ` · ${kids.length} branch${kids.length > 1 ? 'es' : ''}` : ''}
            </div>
            <div className="object-row__dims">
              {p.path ? `run · ${p.path.length} pts` : `${p.width} × ${p.depth} cm`}
            </div>
          </div>
          {collisions.pipeHits.has(p.id) && (
            <Badge color="red" size="xs" variant="filled">
              blocked
            </Badge>
          )}
        </div>
        {kids.length > 0 && !isCol && kids.map((k) => renderPipe(k, depth + 1))}
      </Fragment>
    );
  };

  return (
    <ScrollArea style={{ flex: 1, minHeight: 0 }} type="auto">
      {/* properties of selected item */}
      <ObjectProperties />

      <Divider />

      <div style={{ padding: 'var(--mantine-spacing-sm)' }}>
        <Group justify="space-between" mb={6}>
          <Text fw={600} size="sm">
            Cabinets ({usedObjects.length})
          </Text>
          {collisions.badObjects.size > 0 && (
            <Badge color="red" size="sm" variant="light">
              {collisions.badObjects.size} don't fit
            </Badge>
          )}
        </Group>
        {usedObjects.length === 0 && (
          <Text size="xs" c="dimmed" mb="sm">
            No cabinets yet — add some from the left panel.
          </Text>
        )}
        {usedObjects.map((o) => (
          <div
            key={o.id}
            className={`object-row ${isSel('object', o.id) ? 'object-row--selected' : ''}`}
            onClick={() => select({ type: 'object', id: o.id })}
          >
            <span className="object-row__swatch" style={{ background: o.color }} />
            <div className="object-row__meta">
              <div className="object-row__name">{o.name}</div>
              <div className="object-row__dims">
                {o.width} × {o.depth} cm · {o.rotation}°
              </div>
            </div>
            {collisions.badObjects.has(o.id) && (
              <Badge color="red" size="xs" variant="filled">
                !
              </Badge>
            )}
          </div>
        ))}

        {unusedObjects.length > 0 && (
          <>
            <Group justify="space-between" mt="md" mb={6}>
              <Text fw={600} size="sm" c="orange">
                Unused units ({unusedObjects.length})
              </Text>
            </Group>
            <Text size="xs" c="dimmed" mb={6}>
              Didn’t fit in the shuffle. Click one to drop it back into the room.
            </Text>
            {unusedObjects.map((o) => (
              <div
                key={o.id}
                className="object-row"
                style={{ opacity: 0.7 }}
                onClick={() => placeObject(o.id)}
                title="Place back into the room"
              >
                <span className="object-row__swatch" style={{ background: o.color }} />
                <div className="object-row__meta">
                  <div className="object-row__name">{o.name}</div>
                  <div className="object-row__dims">
                    {o.width} × {o.depth} cm
                  </div>
                </div>
                <Badge color="orange" size="xs" variant="light">
                  place
                </Badge>
              </div>
            ))}
          </>
        )}

        {pipes.length > 0 && (
          <>
            <Text fw={600} size="sm" mt="md" mb={6}>
              Pipes & obstacles ({pipes.length})
            </Text>
            {rootPipes.map((p) => renderPipe(p, 0))}
          </>
        )}

        {fixtures.length > 0 && (
          <>
            <Text fw={600} size="sm" mt="md" mb={6}>
              Doors & windows ({fixtures.length})
            </Text>
            {fixtures.map((f) => (
              <div
                key={f.id}
                className={`object-row ${isSel('fixture', f.id) ? 'object-row--selected' : ''}`}
                onClick={() => select({ type: 'fixture', id: f.id })}
              >
                <span
                  className="object-row__swatch"
                  style={{ background: f.color || (f.type === 'door' ? '#9b6b3f' : '#4dabf7') }}
                />
                <div className="object-row__meta">
                  <div className="object-row__name" style={{ textTransform: 'capitalize' }}>
                    {f.type}
                  </div>
                  <div className="object-row__dims">
                    Wall {f.wallIndex + 1} · {f.width} cm
                  </div>
                </div>
              </div>
            ))}
          </>
        )}

        {lights.length > 0 && (
          <>
            <Text fw={600} size="sm" mt="md" mb={6}>
              Lights ({lights.length})
            </Text>
            {lights.map((l) => (
              <div
                key={l.id}
                className={`object-row ${isSel('light', l.id) ? 'object-row--selected' : ''}`}
                onClick={() => select({ type: 'light', id: l.id })}
              >
                <span className="object-row__swatch" style={{ background: l.color, border: '1px solid #ced4da' }} />
                <div className="object-row__meta">
                  <div className="object-row__name">{l.name}</div>
                  <div className="object-row__dims">
                    {Math.round(l.elevation)} cm high · {l.intensity}
                  </div>
                </div>
              </div>
            ))}
          </>
        )}
      </div>
    </ScrollArea>
  );
}
