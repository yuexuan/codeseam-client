import test from 'node:test';
import assert from 'node:assert/strict';
import { baselineNode, countryChangeAdvice, hasNewerVersion, nodeAvailability, selectedNodeReadiness, nodeTestProgress } from '../src/services/nodes/model.ts';
import { createNodesPreview } from '../src/services/nodes/preview.ts';

test('daily selection accepts a tested foreign exit with optional advice', () => {
  const node = { status: 'connected', exitIp: '192.0.2.1', countryCode: 'SG' };
  assert.equal(nodeAvailability(node, 'sg').selectable, true);
  assert.equal(nodeAvailability(node, 'us').mismatch, true);
  assert.equal(nodeAvailability(node, 'us').selectable, true);
  assert.match(countryChangeAdvice('us', 'SG'), /US → SG.*24 小时/);
  for (const country of [null, '', 'unknown', 'XX', 'T1', 'SG', 'sg']) {
    assert.equal(countryChangeAdvice(country, 'SG'), null);
    assert.equal(countryChangeAdvice('SG', country), null);
  }
  for (const change of [{countryCode: null}, {exitIp: null}, {status: 'failed'}, {status:'queued'}, {status:'unknown'}]) {
    assert.equal(nodeAvailability({...node, ...change}, 'sg').selectable, false);
  }
  assert.equal(nodeAvailability(node, null).selectable, true);
});

test('formal identity and persisted country survive candidate changes and temporary test states', () => {
  const confirmed = {id:'base', name:'SG', countryCode:null, region:null, exitIp:null};
  const candidate = {id:'candidate', name:'SG', countryCode:'us', region:'美国', exitIp:'192.0.2.1'};
  const record = {confirmedAt:'1', baseline:{profile:{nodeId:'base', nodeName:'SG'}}, nodeCountry:{code:'sg',region:'新加坡'}};
  assert.equal(baselineNode(record, [candidate, confirmed]).id, 'base');
  assert.equal(baselineNode(record, [candidate, confirmed]).countryCode, 'sg');
  assert.equal(baselineNode(record, [candidate]), undefined);
});

test('startup repair, setup and daily switching require a measured exit and country', () => {
  const node = { id: 'sg', latency: 556, countryCode: null, exitIp: null, error: '出口检测超时' };
  for (const status of ['connected', 'unknown']) {
    const partial = { ...node, status };
    const snapshot = { selectedId: node.id, nodes: [partial] };
    assert.equal(nodeTestProgress(snapshot.nodes, [node.id]), '1/1');
    assert.equal(nodeAvailability(partial).label, '出口待确认');
    assert.equal(selectedNodeReadiness(snapshot).ready, false);
    assert.match(selectedNodeReadiness(snapshot).reason, /延迟已测得.*出口 IP/);
  }
  const verified = { ...node, status: 'connected', exitIp: '192.0.2.1', countryCode: 'sg', error: null };
  for (const countryCode of [null, 'XX', '1A']) {
    const incomplete = { ...verified, countryCode };
    assert.equal(nodeAvailability(incomplete).label, '地区待确认');
    assert.equal(selectedNodeReadiness({selectedId: node.id, nodes: [incomplete]}).ready, false);
  }
  const snapshot = { selectedId: node.id, nodes: [verified] };
  assert.equal(selectedNodeReadiness(snapshot).ready, true);
  snapshot.nodes.push({ ...node, id: 'other', status: 'queued' });
  assert.equal(selectedNodeReadiness(snapshot).ready, false);
});

test('single-node tests preserve unrelated node observations', async () => {
  const service = createNodesPreview('default');
  const before = await service.read();
  await service.test(['sg-backup-1']);
  const after = await service.read();
  assert.deepEqual(after.nodes.filter(node => node.id !== 'sg-backup-1'), before.nodes.filter(node => node.id !== 'sg-backup-1'));
  assert.equal(after.nodes.find(node => node.id === 'sg-backup-1').status, 'connected');
});

test('release comparison handles numeric versions and never offers a downgrade', () => {
  assert.equal(hasNewerVersion('v1.19.9', 'v1.19.34'), true);
  assert.equal(hasNewerVersion('v1.19.34', 'v1.19.9'), false);
  assert.equal(hasNewerVersion('v1.19.34', 'v1.19.34'), false);
  assert.equal(hasNewerVersion(undefined, 'v1.19.34'), false);
  assert.equal(hasNewerVersion('invalid', 'v1.19.34'), false);
});
