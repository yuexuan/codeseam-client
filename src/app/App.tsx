import { useState } from 'react';
import { ExitProvider } from './ExitDialog';
import { toast } from '../components/ui/toast';
import {
  QueryClient,
  MutationCache,
  QueryCache,
  QueryClientProvider,
  useQuery,
} from '@tanstack/react-query';
import { Button } from '../components/ui/Button';
import { nativeNodes } from '../services/nodes';
import { nativeRuntimeEnvironment } from '../services/runtime/environment';
import { RuntimeReconfiguration } from './RuntimeReconfiguration';
import { NativeRuntimeMigration } from './NativeRuntimeMigration';
import { DailyWorkspace } from './DailyWorkspace';
import { WorkspaceStartup } from './WorkspaceStartup';
import { getCurrentWindow } from '@tauri-apps/api/window';
import {
  editStartupNodes,
  focusNodeEditor,
  nativeNodeEditor,
  nodeEditorLabel,
} from '../core/platform/nodeEditorWindow';
import { NodeEditorDialog } from '../features/nodes/NodeEditorDialog';
import {
  editStartupNodesPreview,
  focusNodeEditorPreview,
} from './nodeEditorPreview';
import type { WorkbenchRecord } from '../services/workbench';
import {
  params,
  native,
  preview,
  workbench,
  nodes,
  claudeForRuntime,
  browser,
  environment,
  reconfigurationRuntime,
  controls,
  dailyBrowser,
} from './services';
import { SetupWizard } from './SetupWizard';
import styles from './App.module.css';

const createClient = () => {
  const pollingErrors = new WeakMap<object, string>();
  return new QueryClient({
    mutationCache: new MutationCache({ onError: toast.error }),
    queryCache: new QueryCache({
      onError: (error, query) => {
        if (query.meta?.polling) {
          const message = String(error);
          if (pollingErrors.get(query) === message) return;
          pollingErrors.set(query, message);
        }
        toast.error(error);
      },
      onSuccess: (_, query) => pollingErrors.delete(query),
    }),
    defaultOptions: {
      queries: {
        networkMode: 'always',
        retry: false,
        refetchOnWindowFocus: false,
        refetchOnReconnect: false,
        staleTime: Infinity,
      },
      mutations: { networkMode: 'always', retry: false },
    },
  });
};
function Content({ onReset }: { onReset: () => void }) {
  const [ready, setReady] = useState<WorkbenchRecord>();
  const [finished, setFinished] = useState<WorkbenchRecord>();
  const [returnToRuntime, setReturnToRuntime] = useState(false);
  const [switchRecord, setSwitchRecord] = useState<WorkbenchRecord>();
  const saved = useQuery({
    queryKey: ['workbench'],
    queryFn: () => workbench.read(),
  });
  if (saved.isPending)
    return (
      <div className={styles.unsupported} role="status">
        正在读取本机初始化记录…
      </div>
    );
  if (saved.isError)
    return (
      <div className={styles.unsupported}>
        <h1>无法读取正式环境记录</h1>
        <p role="alert">{saved.error.message}</p>
        <Button onClick={() => void saved.refetch()}>重新读取</Button>
      </div>
    );
  const daily = finished ?? saved.data;
  const candidate =
    switchRecord ?? (daily?.reconfiguration ? daily : undefined);
  const completeReconfiguration = (record: WorkbenchRecord) => {
    setReady(undefined);
    setFinished(record);
    setReturnToRuntime(true);
    setSwitchRecord(undefined);
  };
  if (
    candidate?.virtualRuntime &&
    candidate.reconfiguration?.virtualRuntime === false
  )
    return (
      <NativeRuntimeMigration
        record={candidate}
        nodes={nodes}
        runtime={reconfigurationRuntime}
        environment={environment}
        workbench={workbench}
        controls={controls}
        preview={preview}
        onComplete={completeReconfiguration}
      />
    );
  if (candidate)
    return (
      <RuntimeReconfiguration
        record={candidate}
        runtime={reconfigurationRuntime}
        environment={environment}
        browser={browser}
        workbench={workbench}
        claudeForRuntime={claudeForRuntime}
        controls={controls}
        preview={preview}
        onComplete={completeReconfiguration}
      />
    );
  if (daily && (!ready || ready.confirmedAt !== daily.confirmedAt))
    return (
      <WorkspaceStartup
        record={daily}
        environment={environment}
        workbench={workbench}
        controls={controls}
        onReady={setReady}
        editNodes={
          preview
            ? () => editStartupNodesPreview(nodes, environment)
            : editStartupNodes
        }
        focusEditor={preview ? focusNodeEditorPreview : focusNodeEditor}
        onRepaired={(record) => {
          setFinished(record);
          setReady(undefined);
        }}
      />
    );
  if (daily && ready)
    return (
      <DailyWorkspace
        key={`${ready.confirmedAt}:${ready.baselineVersion ?? 1}`}
        browser={dailyBrowser}
        onReset={onReset}
        initial={ready}
        returnToRuntime={returnToRuntime}
        service={workbench}
        window={controls}
        preview={preview}
        environment={environment}
        onReconfigure={setSwitchRecord}
        nodes={nodes}
        onRepaired={(record) => {
          setFinished(record);
          setReady(record);
        }}
      />
    );

  return <SetupWizard onComplete={setFinished} />;
}
export function App() {
  const [client] = useState(createClient);
  const [epoch, setEpoch] = useState(0);
  const editorWindow = native && getCurrentWindow().label === nodeEditorLabel;
  const editorPreview = preview && params.get('editor') === 'nodes';
  if (editorWindow || editorPreview) {
    const session =
      editorPreview && window.opener?.location.origin === location.origin
        ? (window.opener as Window).nodeEditorPreview
        : undefined;
    if (editorPreview && !session)
      return <p role="alert">请从启动页打开节点编辑窗口。</p>;
    return (
      <QueryClientProvider client={client}>
        <NodeEditorDialog
          service={session?.service ?? nativeNodes}
          apply={session?.apply ?? nativeRuntimeEnvironment.repairNode}
          onApplied={session?.onApplied ?? nativeNodeEditor.applied}
          onClose={session ? () => window.close() : nativeNodeEditor.close}
          guardClose={editorWindow ? nativeNodeEditor.guardClose : undefined}
        />
      </QueryClientProvider>
    );
  }
  if (!native && !preview)
    return (
      <div className={styles.unsupported}>
        <h1>请在 CodeSeam 桌面应用中打开</h1>
        <p>
          当前浏览器无法读取 Windows 环境。开发时可显式使用 ?preview=default
          预览界面。
        </p>
      </div>
    );
  return (
    <QueryClientProvider client={client}>
      <ExitProvider service={workbench} preview={preview}>
        <Content
          key={epoch}
          onReset={() => {
            client.clear();
            setEpoch((value) => value + 1);
          }}
        />
      </ExitProvider>
    </QueryClientProvider>
  );
}
