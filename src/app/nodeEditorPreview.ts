import type { NodesService } from '../services/nodes';
import type { RuntimeEnvironmentService } from '../services/runtime/environment';
import type { WorkbenchRecord } from '../services/workbench';
import config from '../../src-tauri/tauri.conf.json';

interface PreviewSession {
  service: NodesService;
  apply: RuntimeEnvironmentService['repairNode'];
  onApplied: (record: WorkbenchRecord) => void;
}
declare global {
  interface Window {
    nodeEditorPreview?: PreviewSession;
  }
}

let popup: Window | null = null;
export function focusNodeEditorPreview() {
  popup?.focus();
}

export function editStartupNodesPreview(
  service: NodesService,
  environment: RuntimeEnvironmentService,
) {
  const url = new URL(window.location.href);
  url.searchParams.set('editor', 'nodes');
  const { width, height } = config.app.windows[0];
  const child = window.open(
    url,
    'codeseam-node-editor',
    `popup,width=${width},height=${height}`,
  );
  if (!child) throw new Error('请允许打开节点编辑窗口后重试。');
  popup = child;
  let record: WorkbenchRecord | undefined;
  window.nodeEditorPreview = {
    service,
    apply: () => environment.repairNode(),
    onApplied: (updated) => {
      record = updated;
      child.close();
    },
  };
  const close = () => child.close();
  window.addEventListener('pagehide', close);
  return new Promise<WorkbenchRecord | undefined>((resolve) => {
    const timer = window.setInterval(() => {
      if (!child.closed) return;
      window.clearInterval(timer);
      window.removeEventListener('pagehide', close);
      delete window.nodeEditorPreview;
      popup = null;
      resolve(record);
    }, 150);
  });
}
