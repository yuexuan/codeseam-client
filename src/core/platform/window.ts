import { LogicalSize } from '@tauri-apps/api/dpi';
import config from '../../../src-tauri/tauri.conf.json';
import { getCurrentWindow } from '@tauri-apps/api/window';
export interface WindowControls {
  enterStartup?(onError: (message: string) => void): () => void;
  minimize(): Promise<void>;
  maximize(): Promise<void>;
  close(): Promise<void>;
}
// 串行处理尺寸变更，避免快速启动或重新挂载后工作台仍保持紧凑尺寸。
let pendingLayout = Promise.resolve();
function enterStartup(onError: (message: string) => void) {
  const win = getCurrentWindow();
  const main = config.app.windows[0];
  let disposed = false;
  let restore: (() => Promise<void>) | undefined;
  pendingLayout = pendingLayout
    .then(async () => {
      if (disposed) return;
      const maximized = await win.isMaximized();
      if (maximized) await win.unmaximize();
      restore = async () => {
        if (maximized) await win.maximize();
      };
      const [size, position] = await Promise.all([
        win.innerSize(),
        win.outerPosition(),
      ]);
      restore = async () => {
        await win.setResizable(main.resizable);
        await win.setMaximizable(true);
        await win.setMinimizable(true);
        await win.setMinSize(new LogicalSize(main.minWidth, main.minHeight));
        await win.setSize(size);
        await win.setPosition(position);
        if (maximized) await win.maximize();
      };
      if (disposed) return;
      const compact = new LogicalSize(560, 506);
      await win.setMinSize(compact);
      await win.setSize(compact);
      await win.center();
      await win.setMinimizable(false);
      await win.setMaximizable(false);
      await win.setResizable(false);
    })
    .catch((error) => {
      if (!disposed) onError(String(error));
    });
  return () => {
    disposed = true;
    pendingLayout = pendingLayout
      .then(() => restore?.())
      .catch((error) => console.error(error));
  };
}
export const nativeWindow: WindowControls = {
  enterStartup,
  minimize: () => getCurrentWindow().minimize(),
  maximize: () => getCurrentWindow().toggleMaximize(),
  close: () => getCurrentWindow().close(),
};
export const previewWindow: WindowControls = {
  minimize: () => Promise.reject(new Error('浏览器预览不支持窗口最小化')),
  maximize: () => Promise.reject(new Error('浏览器预览不支持窗口最大化')),
  close: () => Promise.reject(new Error('请使用浏览器标签页关闭预览')),
};
