import test from 'node:test';
import assert from 'node:assert/strict';
import {
  adjacentStep,
  setupLabels,
  setupIndex,
} from '../src/core/setupSteps.ts';

test('the visible wizard and both directions require runtime before Claude cleanup', () => {
  assert.deepEqual(setupLabels, [
    '环境预检',
    '节点与代理',
    '运行环境',
    'Claude 应用',
    '浏览器',
    '确认完成',
  ]);
  assert.equal(setupIndex('runtime'), 2);
  assert.equal(setupIndex('claude'), 3);
  assert.equal(adjacentStep('nodes', 1), 'runtime');
  assert.equal(adjacentStep('runtime', 1), 'claude');
  assert.equal(adjacentStep('claude', -1), 'runtime');
  assert.equal(adjacentStep('claude', 1), 'browser');
  assert.equal(adjacentStep('browser', -1), 'claude');
});

test('scan, clean and restore use only the selected runtime IPC endpoint', async () => {
  const { createServer } = await import('vite');
  const server = await createServer({
    server: { middlewareMode: true, hmr: false },
    appType: 'custom',
  });
  const calls = [];
  globalThis.location = { search: '' };
  globalThis.window = {
    __TAURI_INTERNALS__: {
      invoke: async (command, args) => {
        calls.push([command, args]);
        return command === 'virtual_operation' ? '{}' : {};
      },
    },
  };
  try {
    const { claudeForRuntime } = await server.ssrLoadModule(
      '/src/app/services.ts',
    );
    for (const virtual of [false, true, false]) {
      for (const action of ['scan', 'clean', 'restore']) {
        const ids = action === 'clean' ? ['code'] : [];
        await claudeForRuntime(virtual).run(action, ids);
        assert.deepEqual(calls.splice(0), [
          virtual
            ? [
                'virtual_operation',
                {
                  action: 'claude_cleanup',
                  payload: JSON.stringify({ action, ids }),
                },
              ]
            : ['claude_cleanup', { action, ids }],
        ]);
      }
    }
  } finally {
    delete globalThis.window;
    delete globalThis.location;
    await server.close();
  }
});
