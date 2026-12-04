export const setupSteps = [
  { id: 'preflight', label: '环境预检' },
  { id: 'nodes', label: '节点与代理' },
  { id: 'runtime', label: '运行环境' },
  { id: 'claude', label: 'Claude 应用' },
  { id: 'browser', label: '浏览器' },
  { id: 'complete', label: '确认完成' },
] as const;

export type SetupStep = (typeof setupSteps)[number]['id'];
export const setupLabels = setupSteps.map(({ label }) => label);
export function setupIndex(id: SetupStep) {
  return setupSteps.findIndex((step) => step.id === id);
}

type NavigableStep = Exclude<SetupStep, 'complete'>;
export function adjacentStep(
  step: SetupStep,
  direction: -1 | 1,
): NavigableStep {
  const target = setupSteps[setupIndex(step) + direction]?.id;
  if (!target || target === 'complete')
    throw new Error('此步骤需要独立的导航操作');
  return target;
}
