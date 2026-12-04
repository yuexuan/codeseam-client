import { nativeWindow, previewWindow } from '../core/platform/window';
import {
  nativeEnvironment,
  type EnvironmentService,
} from '../services/environment';
import { createPreview } from '../services/environment/preview';
import { nativeNodes } from '../services/nodes';
import { selectedNodeReadiness } from '../services/nodes/model';
import { createNodesPreview } from '../services/nodes/preview';
import { nativeRuntime } from '../services/runtime';
import { createRuntimePreview } from '../services/runtime/preview';
import {
  nativeRuntimeEnvironment,
  createRuntimeEnvironmentPreview,
} from '../services/runtime/environment';
import {
  nativeClaude,
  virtualClaude,
  createClaudePreview,
} from '../services/claude';
import { nativeBrowser, createBrowserPreview } from '../services/browser';
import {
  nativeDailyBrowser,
  createDailyBrowserPreview,
} from '../services/browser/daily';
import {
  createWorkbenchPreview,
  nativeWorkbench,
  type WorkbenchService,
} from '../services/workbench';

export const params = new URLSearchParams(location.search);
export const native = '__TAURI_INTERNALS__' in window;
const scenario = params.get('preview') ?? 'default';
export const preview = import.meta.env.DEV && !native && params.has('preview');
export const workbench: WorkbenchService = preview
  ? createWorkbenchPreview(
      scenario,
      params.get('step') === 'workbench' ? params.has('virtual') : undefined,
      {
        environment: () => environment.read(),
        browser: () => dailyBrowser.read(),
        nodes: () => nodes.read(),
      },
    )
  : nativeWorkbench;
export const preflightService: EnvironmentService = preview
  ? createPreview(scenario)
  : nativeEnvironment;
export const nodes = preview ? createNodesPreview(scenario) : nativeNodes;
const hostCleanup = preview ? createClaudePreview(scenario) : nativeClaude;
const guestCleanup = preview ? createClaudePreview(scenario) : virtualClaude;
export const claudeForRuntime = (virtual: boolean) =>
  virtual ? guestCleanup : hostCleanup;
export const browser = preview ? createBrowserPreview(scenario) : nativeBrowser;
export const environment = preview
  ? createRuntimeEnvironmentPreview(() => workbench.read(), scenario, nodes)
  : nativeRuntimeEnvironment;
export const reconfigurationRuntime = preview
  ? createRuntimePreview(
      async () => selectedNodeReadiness(await nodes.read()).selected,
    )
  : nativeRuntime;
export const controls = native ? nativeWindow : previewWindow;
export const dailyBrowser = preview
  ? createDailyBrowserPreview(() => workbench.read(), scenario)
  : nativeDailyBrowser;
