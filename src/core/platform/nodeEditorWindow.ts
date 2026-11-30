import { emitTo, listen, TauriEvent } from '@tauri-apps/api/event';
import { currentMonitor, getCurrentWindow } from '@tauri-apps/api/window';
import { WebviewWindow } from '@tauri-apps/api/webviewWindow';
import config from '../../../src-tauri/tauri.conf.json';
import type { WorkbenchRecord } from '../../services/workbench';

export const nodeEditorLabel = 'node-editor';
const appliedEvent = 'startup-node-applied';

export async function focusNodeEditor() {
  const child = await WebviewWindow.getByLabel(nodeEditorLabel);
  if (child) {
    await child.unminimize();
    await child.setFocus();
  }
}

async function createNodeEditor() {
  const parent = getCurrentWindow();
  const monitor = await currentMonitor();
  const area = monitor?.workArea.size.toLogical(monitor.scaleFactor);
  const origin = monitor?.workArea.position.toLogical(monitor.scaleFactor);
  const main = config.app.windows[0];
  const width = Math.min(main.width, Math.floor(area?.width ?? main.width));
  const height = Math.min(main.height, Math.floor(area?.height ?? main.height));
  const child = new WebviewWindow(nodeEditorLabel, {
    url: 'index.html',
    parent,
    title: '编辑节点与代理 · CodeSeam',
    width,
    height,
    minWidth: Math.min(width, main.minWidth),
    minHeight: Math.min(height, main.minHeight),
    ...(area && origin
      ? {
          x: origin.x + (area.width - width) / 2,
          y: origin.y + (area.height - height) / 2,
        }
      : { center: true }),
    decorations: false,
    resizable: true,
    shadow: true,
    skipTaskbar: true,
  });
  await new Promise<void>((resolve, reject) => {
    void child.once('tauri://created', () => resolve()).catch(reject);
    void child
      .once('tauri://error', ({ payload }) =>
        reject(new Error(String(payload))),
      )
      .catch(reject);
  });
}

// 先监听子窗口关闭事件，确保窗口立即关闭时也能释放启动器。
export async function editStartupNodes() {
  let record: WorkbenchRecord | undefined;
  let markClosed!: () => void;
  const closed = new Promise<void>((resolve) => {
    markClosed = resolve;
  });
  const stopClosed = await listen(TauriEvent.WINDOW_DESTROYED, markClosed, {
    target: { kind: 'Window', label: nodeEditorLabel },
  });
  try {
    const stopApplied = await getCurrentWindow().listen<WorkbenchRecord>(
      appliedEvent,
      ({ payload }) => {
        record = payload;
      },
    );
    try {
      if (await WebviewWindow.getByLabel(nodeEditorLabel))
        await focusNodeEditor();
      else await createNodeEditor();
      await closed;
      return record;
    } finally {
      stopApplied();
    }
  } finally {
    stopClosed();
  }
}

export const nativeNodeEditor = {
  close: () => getCurrentWindow().destroy(),
  async applied(record: WorkbenchRecord) {
    await emitTo('main', appliedEvent, record);
    await getCurrentWindow().destroy();
  },
  guardClose(isLocked: () => boolean) {
    return getCurrentWindow().onCloseRequested((event) => {
      if (isLocked()) event.preventDefault();
    });
  },
};
