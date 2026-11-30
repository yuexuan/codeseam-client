export type ExitStep = 'apps' | 'runtime' | 'guardian';
export interface ExitProgress {
  step: ExitStep;
  status: 'running' | 'completed' | 'skipped' | 'waiting';
}
export interface ExitResult {
  stopped: boolean;
  remaining: { id: number; app: string }[];
}

export function summarizeRemaining(remaining: ExitResult['remaining']) {
  const counts = new Map<string, number>();
  const labels: Record<string, string> = {
    web: 'Claude Web',
    code: 'Claude Code',
    desktop: 'Claude Desktop',
  };
  for (const item of remaining) {
    const [kind, ...details] = item.app.split(' · ');
    const name = [labels[kind] ?? 'Claude 应用', ...details].join(' · ');
    counts.set(name, (counts.get(name) ?? 0) + 1);
  }
  return [...counts].map(([name, count]) => ({ name, count }));
}
