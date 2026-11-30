import type { NodeSnapshot, NodeSummary } from '../../bindings/commands';
import type { WorkbenchRecord } from '../workbench';

export function baselineNode(record: WorkbenchRecord, nodes: NodeSummary[]) {
  if (record.runtime?.node) return record.runtime.node;
  const profile = record.baseline.profile;
  const node = nodes.find((node) =>
    profile.nodeId
      ? node.id === profile.nodeId
      : node.name === profile.nodeName &&
        node.exitIp === profile.verification?.exitIp,
  );
  const matchesExit =
    !!node?.exitIp && node.exitIp === profile.verification?.exitIp;
  return (
    node && {
      ...node,
      countryCode:
        record.nodeCountry?.code ?? (matchesExit ? node.countryCode : null),
      region: record.nodeCountry?.region ?? (matchesExit ? node.region : null),
    }
  );
}

export function hasNewerVersion(
  current: string | null | undefined,
  latest: string | undefined,
) {
  if (!current || !latest) return false;
  const a = current.replace(/^v/, '').split('.').map(Number);
  const b = latest.replace(/^v/, '').split('.').map(Number);
  if (
    a.length !== 3 ||
    b.length !== 3 ||
    [...a, ...b].some((value) => !Number.isFinite(value))
  )
    return false;
  for (let index = 0; index < 3; index++) {
    if (a[index] !== b[index]) return b[index] > a[index];
  }
  return false;
}

export function countryChangeAdvice(
  previous: string | null | undefined,
  current: string | null | undefined,
) {
  const from = previous?.trim().toUpperCase();
  const to = current?.trim().toUpperCase();
  if (
    !from ||
    !to ||
    !/^[A-Z]{2}$/.test(from) ||
    !/^[A-Z]{2}$/.test(to) ||
    from === 'XX' ||
    to === 'XX' ||
    from === to
  )
    return null;
  return `出口 IP 所在国家发生变化（${from} → ${to}）。建议等待 24 小时再使用 Claude，也可以忽略提醒，立即继续。`;
}

export function countryAdviceKey(record: WorkbenchRecord, advice: string) {
  return JSON.stringify([
    'country-advice',
    record.baseline.profile.profileId,
    record.confirmedAt,
    advice,
  ]);
}

export function nodeAvailability(
  node: NodeSummary | undefined,
  countryCode: string | null = null,
) {
  const blocked = (label: string, reason: string) => ({
    selectable: false,
    mismatch: false,
    label,
    reason,
  });
  if (!node) return blocked('尚未选择', '请选择一个节点。');
  if (node.status === 'queued')
    return blocked('等待测速', '所选节点正在排队测速。');
  if (node.status === 'testing')
    return blocked('测速中', '正在检测所选节点的出口。');
  if (node.status === 'failed')
    return blocked(
      '检测失败',
      node.error ?? '节点检测失败，请重试或更换节点。',
    );
  if (!['connected', 'unknown'].includes(node.status))
    return blocked('待测速', '请先对所选节点测速。');
  if (!node.exitIp)
    return blocked(
      '出口待确认',
      node.latency != null
        ? '节点延迟已测得，尚未取得出口 IP。请重新测速或更换节点。'
        : '尚未取得出口 IP，请重新测速或更换节点。',
    );
  if (
    !node.countryCode ||
    !/^[a-z]{2}$/i.test(node.countryCode) ||
    node.countryCode.toUpperCase() === 'XX'
  )
    return blocked(
      '地区待确认',
      '已取得出口 IP，尚未确认出口国家或地区，请重新测速。',
    );
  if (node.status !== 'connected')
    return blocked('出口待确认', '请重新测速，确认所选节点的出口。');
  const mismatch = !!countryChangeAdvice(countryCode, node.countryCode);
  return {
    selectable: true,
    mismatch,
    label: mismatch ? '跨国出口' : '可用',
    reason: mismatch ? '切换时将提示出口国家变化' : '节点出口检测通过',
  };
}

export function selectedNodeReadiness(snapshot?: NodeSnapshot) {
  const selected = snapshot?.nodes.find(
    (node) => node.id === snapshot.selectedId,
  );
  const availability = nodeAvailability(selected);
  const pending = snapshot?.nodes.some((node) =>
    ['testing', 'queued'].includes(node.status),
  );
  return {
    selected,
    availability,
    ready: availability.selectable && !pending,
    reason: pending ? '请等待节点测速完成。' : availability.reason,
  };
}

export function nodeTestProgress(nodes: NodeSummary[], ids: string[]) {
  const requested = new Set(ids);
  const completed = nodes.filter(
    (node) =>
      requested.has(node.id) &&
      ['connected', 'failed', 'unknown'].includes(node.status),
  ).length;
  return `${completed}/${requested.size}`;
}
