import { toast } from '../components/ui/toast';
import { useEffect, useState } from 'react';
import { useAppExit } from './ExitDialog';
import {
  WorkspaceShell,
  type WorkspaceDestination,
} from '../components/layout/WorkspaceShell';
import { WorkspaceStatusBar } from '../components/layout/WorkspaceStatusBar';
import type { WindowControls } from '../core/platform/window';
import type { WorkbenchDetail } from '../features/workbench/WorkbenchDetail';
import { WorkbenchPage } from '../features/workbench/WorkbenchPage';
import { useWorkbench } from '../features/workbench/useWorkbench';
import { SettingsPage } from '../features/settings/SettingsPage';
import { EnvironmentPage } from '../features/runtime/EnvironmentPage';
import { DailyBrowserPage } from '../features/browser/DailyBrowserPage';
import { DailyNodesPage } from '../features/nodes/DailyNodesPage';
import type { NodesService } from '../services/nodes';
import {
  browserDetails,
  type DailyBrowserService,
} from '../services/browser/daily';
import type { RuntimeEnvironmentService } from '../services/runtime/environment';
import {
  formatTime,
  type WorkbenchRecord,
  type WorkbenchService,
} from '../services/workbench';

const previewPages = new Map<string, WorkspaceDestination>([
  ['settings', '设置'],
  ['runtime', '运行环境'],
  ['browser', '专用浏览器'],
  ['nodes', '节点与代理'],
]);

export function DailyWorkspace({
  onReset,
  initial,
  returnToRuntime,
  service,
  window,
  preview,
  environment,
  onReconfigure,
  browser,
  nodes,
  onRepaired,
}: {
  onReset: () => void;
  initial: WorkbenchRecord;
  returnToRuntime: boolean;
  service: WorkbenchService;
  window: WindowControls;
  preview: boolean;
  environment: RuntimeEnvironmentService;
  onReconfigure: (record: WorkbenchRecord) => void;
  browser: DailyBrowserService;
  nodes: NodesService;
  onRepaired: (record: WorkbenchRecord) => void;
}) {
  const model = useWorkbench(initial, service);
  const showExit = useAppExit();
  const runtimeData = model.observation?.environment;
  const browserSnapshot = model.observation?.browser;
  useEffect(() => {
    if (browserSnapshot?.notice) toast.info(browserSnapshot.notice);
  }, [browserSnapshot?.notice]);
  const [nodesBusy, setNodesBusy] = useState(false);
  const [page, setPage] = useState<WorkspaceDestination>(() => {
    if (returnToRuntime) return '运行环境';
    if (!preview) return '工作台';
    return (
      previewPages.get(
        new URLSearchParams(location.search).get('page') ?? '',
      ) ?? '工作台'
    );
  });
  const [detail, setDetail] = useState<WorkbenchDetail | null>(null);
  function navigate(destination: WorkspaceDestination) {
    if (nodesBusy) return;
    setPage(destination);
    setDetail(null);
  }

  function renderPage() {
    switch (page) {
      case '设置':
        return (
          <SettingsPage
            service={service}
            virtualRuntime={initial.virtualRuntime}
            preview={preview}
            onReset={onReset}
            onBack={() => navigate('工作台')}
            lastChecked={formatTime(model.lastAt)}
            onExit={showExit}
            guardianTitle={model.guardianTitle}
            onCheck={() => {
              model.refresh.mutate();
              navigate('工作台');
            }}
          />
        );
      case '运行环境':
        return (
          <EnvironmentPage
            record={model.record}
            service={environment}
            onReconfigure={onReconfigure}
            data={runtimeData}
            checking={model.refresh.isPending}
            error={model.observation?.error}
            refresh={(includeBrowser) =>
              model.refresh.mutate(includeBrowser ? 'all' : 'runtime')
            }
          />
        );
      case '专用浏览器':
        return (
          <DailyBrowserPage
            record={model.record}
            service={browser}
            data={browserSnapshot ? browserDetails(browserSnapshot) : undefined}
            checking={model.refresh.isPending}
            checkError={model.observation?.error ?? undefined}
            refresh={() => model.refresh.mutateAsync('browser')}
          />
        );
      case '节点与代理':
        return (
          <DailyNodesPage
            record={model.record}
            service={nodes}
            environment={environment}
            onBusyChange={setNodesBusy}
            onApplied={(updated) => {
              model.setRecord(updated);
              onRepaired(updated);
            }}
          />
        );
      case '工作台':
        return (
          <WorkbenchPage
            model={model}
            detail={detail}
            onDetailChange={setDetail}
            onNavigate={navigate}
          />
        );
    }
  }

  const checkedAt = {
    工作台: model.lastAt,
    设置: model.lastAt,
    节点与代理: model.lastAt,
    运行环境: runtimeData?.at,
    专用浏览器: browserSnapshot?.at,
  }[page];
  return (
    <WorkspaceShell
      window={{ ...window, close: async () => showExit() }}
      preview={preview}
      active={page}
      onNavigate={navigate}
      navigationLocked={nodesBusy}
      footer={
        <WorkspaceStatusBar
          status={model.guardianTitle}
          lastChecked={formatTime(checkedAt)}
          version={__APP_VERSION__}
        />
      }
    >
      {renderPage()}
    </WorkspaceShell>
  );
}
