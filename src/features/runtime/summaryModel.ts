import type { EnvironmentDetails } from '../../services/runtime/environment';

const stateTitles: Record<string, string> = {
  Running: '虚拟机运行中',
  Off: '虚拟机已关闭',
  Paused: '虚拟机已暂停',
  Saved: '虚拟机已保存',
  Starting: '正在启动虚拟机',
  Stopping: '正在停止虚拟机',
  Resuming: '正在继续运行',
  Restoring: '正在恢复会话',
  Saving: '正在保存会话',
  Pausing: '正在暂停虚拟机',
};
const startLabels: Record<string, string> = {
  Off: '启动虚拟机',
  Paused: '继续运行',
  Saved: '恢复会话',
};

export function runtimeSummary({
  virtual,
  data,
  checking,
  error,
  power,
  opening,
}: {
  virtual: boolean;
  data?: EnvironmentDetails;
  checking: boolean;
  error?: string | null;
  power?: 'start' | 'stop';
  opening: boolean;
}) {
  const state = data?.state ?? '';
  const stable = state === 'Running' || Object.hasOwn(startLabels, state);
  const transitional = virtual && !stable && Object.hasOwn(stateTitles, state);
  const busy = checking || !!power || opening || transitional;

  function title() {
    if (power === 'stop') return stateTitles.Stopping;
    if (power === 'start') {
      if (state === 'Paused') return stateTitles.Resuming;
      if (state === 'Saved') return stateTitles.Restoring;
      return stateTitles.Starting;
    }
    if (!data) return checking ? '正在检测运行环境' : '暂时无法确认状态';
    return virtual
      ? (stateTitles[state] ?? '虚拟机状态待确认')
      : '本机运行环境';
  }

  function primaryAction() {
    if (power) return { kind: 'wait', label: '请稍候…' } as const;
    if (opening) return { kind: 'wait', label: '正在打开…' } as const;
    if ((checking && !data) || transitional)
      return { kind: 'wait', label: '请稍候…' } as const;
    if (!virtual || !data || error || !stable)
      return { kind: 'detect', label: '重新检测' } as const;
    if (state === 'Running')
      return { kind: 'console', label: '查看桌面' } as const;
    return { kind: 'start', label: startLabels[state] } as const;
  }
  return { title: title(), primary: primaryAction(), busy, transitional };
}
