import { useState } from 'react';
import { ArrowRight } from 'lucide-react';
import { WindowShell } from '../components/layout/WindowShell';
import { BackButton } from '../components/layout/BackButton';
import { Button } from '../components/ui/Button';
import { PreflightPage } from '../features/preflight/PreflightPage';
import { usePreflight } from '../features/preflight/usePreflight';
import { selectedNodeReadiness } from '../services/nodes/model';
import { useQuery } from '@tanstack/react-query';
import { NodesPage } from '../features/nodes/NodesPage';
import { RuntimePage } from '../features/runtime/RuntimePage';
import { VirtualPage } from '../features/runtime/VirtualPage';
import { ClaudePage } from '../features/claude/ClaudePage';
import { BrowserPage } from '../features/browser/BrowserPage';
import { CompletionPage } from '../features/browser/CompletionPage';
import type { WorkbenchRecord } from '../services/workbench';
import type { BrowserResult } from '../services/browser';
import { nativeRuntime } from '../services/runtime';
import {
  params,
  preflightService,
  preview,
  native,
  nodes,
  claude,
  browser,
  controls,
  workbench,
} from './services';

const setupSteps = [
  'preflight',
  'nodes',
  'claude',
  'runtime',
  'browser',
  'complete',
] as const;
type SetupStep = (typeof setupSteps)[number];
type WizardLocation =
  Exclude<SetupStep, 'complete'> | { result: BrowserResult };
function initialStep(): WizardLocation {
  const step = preview && params.get('step');
  switch (step) {
    case 'nodes':
    case 'claude':
    case 'runtime':
    case 'browser':
      return step;
    default:
      return 'preflight';
  }
}
export function SetupWizard({
  onComplete,
}: {
  onComplete: (record: WorkbenchRecord) => void;
}) {
  const { startup, scan } = usePreflight(preflightService);
  const nodeState = useQuery({
    queryKey: ['nodes'],
    queryFn: () => nodes.read(),
  });
  const { ready: nodeReady } = selectedNodeReadiness(nodeState.data);

  const [location, setStep] = useState<WizardLocation>(initialStep);
  const step = typeof location === 'string' ? location : 'complete';
  const [virtualRuntime, setVirtualRuntime] = useState(
    preview && params.has('virtual'),
  );
  const scanning = scan.isPending;
  const error = startup.error?.message ?? scan.error?.message ?? '';
  function renderStep() {
    if (typeof location !== 'string')
      return (
        <CompletionPage
          result={location.result}
          service={browser}
          virtualRuntime={virtualRuntime}
          onBack={() => setStep('browser')}
          workbench={workbench}
          cleanupService={claude}
          onComplete={onComplete}
        />
      );
    switch (location) {
      case 'preflight':
        return (
          <PreflightPage
            report={scan.data}
            scanning={scanning}
            error={error}
            onRefresh={() => {
              if (startup.isError) {
                void startup.refetch();
              } else {
                scan.mutate();
              }
            }}
          />
        );
      case 'nodes':
        return <NodesPage service={nodes} />;
      case 'claude':
        return (
          <ClaudePage
            service={claude}
            virtualRuntime={false}
            onBack={() => setStep('nodes')}
            onContinue={() => setStep('runtime')}
          />
        );
      case 'runtime':
        if (preview && params.has('virtual'))
          return (
            <VirtualPage
              onBack={() => setStep('claude')}
              onContinue={() => setStep('browser')}
            />
          );
        if (!native)
          return (
            <section>
              <h1>请在 CodeSeam 桌面应用中检测运行环境</h1>
              <p>
                运行环境检测仅使用本机 Windows
                数据，请安装并打开桌面应用，完成节点出口测试后进入此步骤。
              </p>
              <BackButton onClick={() => setStep('claude')} />
            </section>
          );
        return (
          <RuntimePage
            service={nativeRuntime}
            onVirtualChange={setVirtualRuntime}
            onBack={() => setStep('claude')}
            onContinue={() => setStep('browser')}
          />
        );
      case 'browser':
        return (
          <BrowserPage
            service={browser}
            virtualRuntime={virtualRuntime}
            onBack={() => setStep('runtime')}
            onContinue={(result) => {
              setStep({ result });
            }}
          />
        );
    }
  }
  return (
    <WindowShell
      window={controls}
      preview={preview}
      step={setupSteps.indexOf(step)}
      virtualRuntime={virtualRuntime}
      footer={
        (step === 'preflight' || step === 'nodes') && (
          <>
            {step === 'nodes' && (
              <BackButton onClick={() => setStep('preflight')} />
            )}
            <Button
              variant="primary"
              disabled={
                step === 'preflight'
                  ? !scan.data ||
                    scanning ||
                    !!error ||
                    scan.data.checks.some((check) => check.blocking)
                  : !nodeReady
              }
              onClick={() => setStep(step === 'preflight' ? 'nodes' : 'claude')}
            >
              下一步
              <ArrowRight size={23} />
            </Button>
          </>
        )
      }
    >
      {renderStep()}
    </WindowShell>
  );
}
