import type { ExitProgress } from '../services/workbench/exit';

export function exitStepView(
  status: ExitProgress['status'] | undefined,
  pending: boolean,
  failed: boolean,
) {
  if (status === 'completed' || status === 'waiting') return status;
  if (status === 'running' && failed) return 'failed';
  if (status === 'running' && pending) return 'running';
  return 'queued';
}

export function exitConfirmation(
  force: boolean,
  failed: boolean,
  waiting: boolean,
) {
  if (force)
    return {
      title: '强制结束并退出？',
      description: '强制结束以下应用可能丢失未保存的工作。',
      confirmLabel: '强制结束并退出',
    };
  if (failed)
    return {
      title: '退出未完成',
      description: '关闭操作未完成，请重试。',
      confirmLabel: waiting ? '继续等待' : '重试',
    };
  if (waiting)
    return {
      title: '部分应用尚未退出',
      description: '后台守护仍在运行，可以继续等待应用退出。',
      confirmLabel: '继续等待',
    };
  return {
    title: '退出 CodeSeam？',
    description:
      '退出将关闭当前环境的 Claude 应用和后台守护。使用虚拟机时也会正常关机，请先保存工作。',
    confirmLabel: '退出',
  };
}
