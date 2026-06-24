import { useState, lazy, Suspense } from 'react';
import { ActionIcon, Tooltip, Group, Text, Badge, SegmentedControl, Loader, Center, Switch } from '@mantine/core';
import {
  IconLayoutSidebarLeftCollapse,
  IconLayoutSidebarLeftExpand,
  IconLayoutSidebarRightCollapse,
  IconLayoutSidebarRightExpand,
  IconHomeFilled,
  IconLayout2,
  IconCube,
} from '@tabler/icons-react';
import Editor from './components/Editor/Editor';
const Scene3D = lazy(() => import('./components/Editor/Scene3D'));
import LeftPanel from './components/LeftPanel/LeftPanel';
import RightPanel from './components/RightPanel/RightPanel';
import RoomSwitcher from './components/RoomSwitcher';
import Filters from './components/Filters';
import { useStore } from './store/useStore';

export default function App() {
  const [leftOpen, setLeftOpen] = useState(true);
  const [rightOpen, setRightOpen] = useState(true);
  const objectCount = useStore((s) => s.objects.length);
  const viewMode = useStore((s) => s.ui.viewMode);
  const nudgeEnabled = useStore((s) => s.ui.nudgeEnabled);
  const setUi = useStore((s) => s.setUi);

  return (
    <div className="app-root">
      <header className="app-header">
        <Group gap={8}>
          <IconHomeFilled size={22} color="#12b886" />
          <Text fw={700} size="md">
            Room Planner
          </Text>
          <RoomSwitcher />
          <Badge variant="light" color="teal" size="sm">
            {objectCount} units
          </Badge>
        </Group>

        <div style={{ flex: 1 }} />

        <SegmentedControl
          size="xs"
          value={viewMode}
          onChange={(v) => setUi({ viewMode: v })}
          data={[
            { value: '2d', label: (<Group gap={4} wrap="nowrap"><IconLayout2 size={14} /> 2D plan</Group>) },
            { value: '3d', label: (<Group gap={4} wrap="nowrap"><IconCube size={14} /> 3D view</Group>) },
          ]}
        />

        <div style={{ width: 12 }} />

        <Filters />

        <div style={{ width: 8 }} />

        <Tooltip label="Allow moving objects — drag and arrow-key nudge (off prevents accidental moves)">
          <Switch
            size="xs"
            label="Move"
            checked={nudgeEnabled}
            onChange={(e) => setUi({ nudgeEnabled: e.currentTarget.checked })}
          />
        </Tooltip>

        <div style={{ width: 8 }} />

        <Tooltip label={leftOpen ? 'Hide add panel' : 'Show add panel'}>
          <ActionIcon variant="subtle" onClick={() => setLeftOpen((v) => !v)}>
            {leftOpen ? (
              <IconLayoutSidebarLeftCollapse size={20} />
            ) : (
              <IconLayoutSidebarLeftExpand size={20} />
            )}
          </ActionIcon>
        </Tooltip>
        <Tooltip label={rightOpen ? 'Hide objects panel' : 'Show objects panel'}>
          <ActionIcon variant="subtle" onClick={() => setRightOpen((v) => !v)}>
            {rightOpen ? (
              <IconLayoutSidebarRightCollapse size={20} />
            ) : (
              <IconLayoutSidebarRightExpand size={20} />
            )}
          </ActionIcon>
        </Tooltip>
      </header>

      <div className="app-body">
        {/* LEFT */}
        <aside className={`side-panel side-panel--left ${leftOpen ? '' : 'side-panel--collapsed'}`}>
          <div className="side-panel__title">Add to plan</div>
          <div className="side-panel__scroll">
            <LeftPanel />
          </div>
        </aside>

        {/* CENTER */}
        <main className="editor-wrap" style={{ flex: 1, display: 'flex', minWidth: 0 }}>
          {viewMode === '3d' ? (
            <Suspense fallback={<Center style={{ flex: 1 }}><Loader color="teal" /></Center>}>
              <Scene3D />
            </Suspense>
          ) : (
            <Editor />
          )}
        </main>

        {/* RIGHT */}
        <aside className={`side-panel side-panel--right ${rightOpen ? '' : 'side-panel--collapsed'}`}>
          <div className="side-panel__title">Plan contents</div>
          <RightPanel />
        </aside>

        {/* collapse tabs when closed */}
        {!leftOpen && (
          <div className="panel-collapse-tab panel-collapse-tab--left">
            <Tooltip label="Show add panel">
              <ActionIcon variant="default" size="lg" onClick={() => setLeftOpen(true)}>
                <IconLayoutSidebarLeftExpand size={18} />
              </ActionIcon>
            </Tooltip>
          </div>
        )}
        {!rightOpen && (
          <div className="panel-collapse-tab panel-collapse-tab--right">
            <Tooltip label="Show objects panel">
              <ActionIcon variant="default" size="lg" onClick={() => setRightOpen(true)}>
                <IconLayoutSidebarRightExpand size={18} />
              </ActionIcon>
            </Tooltip>
          </div>
        )}
      </div>
    </div>
  );
}
