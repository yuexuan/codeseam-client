import type { WorkbenchRecord } from '../../services/workbench';
import {
  countryAdviceKey,
  countryChangeAdvice,
} from '../../services/nodes/model.ts';

const guardianTitles = new Map([
  ['monitoring', 'Guardian 守护中'],
  ['limited', 'Guardian 覆盖受限'],
  ['locked', 'Guardian 已锁定'],
  ['offline', 'Guardian 状态待确认'],
]);

export function heartbeatIsFresh(guardianAt: string | undefined, now: number) {
  if (!guardianAt) return false;
  const heartbeat = /^\d+$/.test(guardianAt)
    ? Number(guardianAt) * 1000
    : Date.parse(guardianAt);
  const age = now - heartbeat;
  return age < 20000 && age > -5000;
}

function effectiveObservation(record: WorkbenchRecord, fresh: boolean) {
  const { observation, guardian } = record;
  if (!observation || !guardian || fresh) return observation;
  return {
    ...observation,
    runtime: null,
    processes: null,
    error: 'Guardian 心跳已过期，当前状态待复验',
    environment: observation.environment
      ? {
          ...observation.environment,
          online: false,
          state: 'Unknown',
          exitIp: null,
          checks: [],
          error: 'Guardian 心跳已过期，当前状态待复验',
        }
      : undefined,
    browser: {
      at: observation.at,
      online: false,
      error: 'Guardian 心跳已过期',
    },
  };
}

export function describeWorkbench(
  record: WorkbenchRecord,
  fresh: boolean,
  checking: boolean,
) {
  const p = record.baseline.profile;
  const guardian = fresh ? record.guardian : undefined;
  const observation = effectiveObservation(record, fresh);
  const current = observation?.runtime;
  const environment = observation?.environment;
  const unavailable =
    record.virtualRuntime &&
    (!environment?.online || (record.guardian && !fresh));
  const offline =
    record.virtualRuntime &&
    ['Off', 'Saved', 'Paused', 'Stopping', 'Saving', 'Pausing'].includes(
      environment?.state ?? '',
    );
  const canLaunch =
    !!guardian &&
    ['monitoring', 'limited'].includes(guardian.state) &&
    !unavailable;
  function guardianTitle() {
    if (offline) return 'Guest 已离线';
    if (unavailable) return 'Guardian 正在复验';
    return guardianTitles.get(guardian?.state ?? '') ?? 'Guardian 正在复验';
  }
  const same =
    !observation?.error &&
    (record.virtualRuntime
      ? !!environment?.online &&
        Array.isArray(environment.checks) &&
        ['exit', 'dns', 'browser'].every((id) =>
          environment.checks.some(
            (check) => check.id === id && check.status === 'satisfied',
          ),
        )
      : !!current &&
        current.confirmed &&
        current.revision === record.runtime?.revision);
  const exitIp = current?.node.exitIp ?? environment?.exitIp;
  const nodeName =
    current?.node.name ?? (environment?.exitIp ? p.nodeName : undefined);
  const processes =
    unavailable || (record.guardian && !fresh) ? null : observation?.processes;
  function primaryAppAction(id: 'web' | 'code' | 'desktop') {
    const app = processes?.[id];
    const enabled = app?.installed != null && canLaunch;
    if (id === 'web' && guardian?.state === 'locked')
      return { kind: 'recover', label: '复验', enabled: true } as const;
    if (id === 'web') return { kind: 'open', label: '打开', enabled } as const;
    if (app?.count)
      return { kind: 'stop', label: '停止', enabled: true } as const;
    if (app?.installed)
      return { kind: 'start', label: '启动', enabled } as const;
    return {
      kind: 'open',
      label: app?.installed == null ? '待检测' : '去安装',
      enabled,
    } as const;
  }
  const totals = { running: 0, covered: 0, pending: 0, uncovered: 0 };
  for (const app of Object.values(processes ?? {})) {
    totals.running += app.count;
    if (canLaunch && app.protection === 'covered') totals.covered += app.count;
    if (!app.protection) totals.pending += app.count;
    if (app.protection === 'uncovered') totals.uncovered += app.count;
  }
  const lastAt = observation?.at;
  function environmentTitle() {
    if (checking && !lastAt) return '正在检测当前环境';
    if (offline) return '运行环境已离线';
    if (unavailable) return '正在确认运行状态';
    if (same) return '当前环境稳定';
    return current || environment ? '环境变化，需要确认' : '当前环境待验证';
  }
  const state = (id: 'web' | 'code' | 'desktop') => {
    if (offline) return 'Guest 离线';
    if (unavailable) return '状态待确认';
    const app = processes?.[id];
    if (!app || (!app.count && app.installed == null)) return '状态待检测';
    if (app.count > 0)
      return app.protection === 'covered' && canLaunch
        ? '运行中 · 已受守护'
        : '运行中 · 未覆盖';
    if (id === 'web') return canLaunch ? '已就绪' : '启动已暂停';
    if (app.installed) return '未运行';
    return record.virtualRuntime ? '虚拟机未安装' : '本机未安装';
  };
  const observedCountry = record.virtualRuntime
    ? observation?.environment?.online && observation.environment.exitIp
      ? observation.environment.exitCountryCode
      : null
    : current?.checks.some(
          (check) => check.id === 'exit' && check.status === 'satisfied',
        )
      ? current.node.countryCode
      : null;
  const baselineCountry =
    record.nodeCountry?.code ?? record.runtime?.node.countryCode;
  const advice =
    countryChangeAdvice(baselineCountry, observedCountry) ??
    countryChangeAdvice(record.previousBaseline?.countryCode, baselineCountry);
  const adviceKey = advice ? countryAdviceKey(record, advice) : '';
  const latest = record.events.slice(-7).reverse();
  return {
    primaryAppAction,
    advice,
    adviceKey,
    guardian,
    guardianTitle: guardianTitle(),
    canLaunch,
    offline,
    p,
    observation,
    current,
    exitIp,
    nodeName,
    same,
    processes,
    totals: processes ? totals : null,
    lastAt,
    environmentTitle: environmentTitle(),
    state,
    latest,
  };
}
