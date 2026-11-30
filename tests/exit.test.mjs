import test from 'node:test';
import assert from 'node:assert/strict';
import { summarizeRemaining } from '../src/services/workbench/exit.ts';

test('remaining processes are grouped into readable application names without identifiers', () => {
  const summary = summarizeRemaining([
    { id: 17301, app: 'desktop' },
    { id: 17302, app: 'desktop' },
    { id: 17303, app: 'web' },
    { id: 17304, app: 'code · 身份待确认' },
    { id: 17305, app: 'unknown' },
  ]);
  assert.deepEqual(summary, [
    { name: 'Claude Desktop', count: 2 },
    { name: 'Claude Web', count: 1 },
    { name: 'Claude Code · 身份待确认', count: 1 },
    { name: 'Claude 应用', count: 1 },
  ]);
  assert.doesNotMatch(JSON.stringify(summary), /1730|PID/);
  assert.deepEqual(summarizeRemaining([]), []);
});
