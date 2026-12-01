import test from 'node:test';
import assert from 'node:assert/strict';
import {
  heartbeatIsFresh,
  describeWorkbench,
} from '../src/features/workbench/model.ts';
import { runtimeSummary } from '../src/features/runtime/summaryModel.ts';
import { exitConfirmation, exitStepView } from '../src/app/exitPresentation.ts';

test('Guardian evidence expires at both clock boundaries for ISO and legacy timestamps', () => {
  const now = Date.UTC(2025, 0, 1);
  for (const at of [new Date(now).toISOString(), String(now / 1000)]) {
    assert.equal(heartbeatIsFresh(at, now + 19999), true);
    assert.equal(heartbeatIsFresh(at, now + 20000), false);
    assert.equal(heartbeatIsFresh(at, now - 4999), true);
    assert.equal(heartbeatIsFresh(at, now - 5000), false);
  }
  assert.equal(heartbeatIsFresh('invalid', now), false);
});

test('offline and stale observations take priority over a monitoring Guardian', () => {
  const record = {
    virtualRuntime: true,
    events: [],
    baseline: { profile: {} },
    guardian: { state: 'monitoring' },
    observation: {
      at: '10',
      environment: { state: 'Off', online: false, checks: [] },
      processes: {},
    },
  };
  const offline = describeWorkbench(record, true, true);
  assert.equal(offline.guardianTitle, 'Guest 已离线');
  assert.equal(offline.environmentTitle, '运行环境已离线');
  assert.equal(offline.canLaunch, false);
  const stale = describeWorkbench(record, false, false);
  assert.equal(stale.guardianTitle, 'Guardian 正在复验');
  assert.equal(stale.observation.environment.state, 'Unknown');
  assert.equal(stale.totals, null);
  assert.equal(record.observation.environment.state, 'Off');
});

test('runtime summary preserves action and text during refresh, power transitions and errors', () => {
  const view = (state, extra = {}) =>
    runtimeSummary({
      virtual: true,
      data: { state },
      checking: false,
      opening: false,
      ...extra,
    });
  for (const [state, kind, label] of [
    ['Running', 'console', '查看桌面'],
    ['Off', 'start', '启动虚拟机'],
    ['Paused', 'start', '继续运行'],
    ['Saved', 'start', '恢复会话'],
    ['Resuming', 'wait', '请稍候…'],
    ['Unknown', 'detect', '重新检测'],
  ])
    assert.deepEqual(view(state).primary, { kind, label });
  const refreshing = view('Running', { checking: true });
  assert.equal(refreshing.busy, true);
  assert.equal(refreshing.primary.kind, 'console');
  assert.equal(view('Running', { error: '过期' }).primary.kind, 'detect');
  assert.equal(view('Paused', { power: 'start' }).title, '正在继续运行');
  assert.equal(
    view('Off', { power: 'stop', opening: true }).primary.label,
    '请稍候…',
  );
});

test('exit errors keep the wait action when applications remain', () => {
  const dialog = exitConfirmation(false, true, true);
  assert.equal(dialog.title, '退出未完成');
  assert.equal(dialog.confirmLabel, '继续等待');
  assert.equal(
    exitConfirmation(true, true, true).confirmLabel,
    '强制结束并退出',
  );
  assert.equal(exitStepView('running', false, true), 'failed');
  assert.equal(exitStepView('waiting', false, true), 'waiting');
});
