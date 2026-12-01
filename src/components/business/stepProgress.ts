export function stepProgress(index: number, current: number, failed: boolean) {
  if (index < current) return 'completed';
  if (index > current) return 'waiting';
  return failed ? 'failed' : 'running';
}
