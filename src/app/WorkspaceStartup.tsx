import { toast } from '../components/ui/toast';
import { useEffect, useRef, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import {
  Circle,
  CircleCheck,
  LoaderCircle,
  Monitor,
  RefreshCw,
  TriangleAlert,
  X,
} from 'lucide-react';
import { Button } from '../components/ui/Button';
import logo from '../assets/codeseam-logo.svg';
import type { WindowControls } from '../core/platform/window';
import type { RuntimeEnvironmentService } from '../services/runtime/environment';
import { startWorkspace, type StartupStage } from '../services/runtime/startup';
import type { WorkbenchRecord, WorkbenchService } from '../services/workbench';
import styles from './WorkspaceStartup.module.css';

export function WorkspaceStartup({
  record,
  environment,
  workbench,
  controls,
  onReady,
  editNodes,
  focusEditor,
  onRepaired,
}: {
  record: WorkbenchRecord;
  environment: RuntimeEnvironmentService;
  workbench: WorkbenchService;
  controls: WindowControls;
  onReady: (record: WorkbenchRecord) => void;
  editNodes: () => Promise<WorkbenchRecord | undefined>;
  focusEditor: () => void | Promise<void>;
  onRepaired: (record: WorkbenchRecord) => void;
}) {
  const [stage, setStage] = useState<StartupStage>('runtime');
  const client = useQueryClient();
  const started = useRef(false);
  const startup = useMutation({
    mutationFn: () => startWorkspace(environment, workbench, setStage),
    onSuccess: onReady,
  });
  const console = useMutation({
    mutationFn: () => environment.openConsole(),
    onSuccess: () => toast.success('虚拟机窗口已打开，处理完成后请重试。'),
  });
  const editor = useMutation({
    mutationFn: editNodes,
    onSuccess: (updated) => {
      void client.invalidateQueries({ queryKey: ['nodes'] });
      if (updated) {
        onRepaired(updated);
        retry();
      }
    },
  });
  useEffect(() => controls.enterStartup?.(toast.error), [controls]);
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    startup.mutate();
  }, [startup]);
  const virtual = record.virtualRuntime;
  const steps = [
    {
      id: 'runtime',
      title: virtual ? '启动虚拟机' : '准备本机环境',
      detail: virtual
        ? '正在等待 Windows 桌面就绪'
        : '正在连接 Windows 运行环境',
      failure: virtual ? '虚拟机启动失败' : '本机环境启动失败',
      recovery: '检查运行环境后，可以重新启动。',
    },
    {
      id: 'connection',
      title: '检查连接与浏览器',
      detail: '正在检查节点、DNS 和专用浏览器',
      failure: '连接检查失败',
      recovery: '检查节点与代理后，可以重新检测。',
    },
    {
      id: 'workspace',
      title: '准备工作台',
      detail: '正在读取应用状态和环境信息',
      failure: '工作台准备失败',
      recovery: '请查看下方原因后重试。',
    },
  ];
  const active = steps.findIndex((item) => item.id === stage);
  const current = steps[active];
  const failed = startup.isError;
  function retry() {
    console.reset();
    startup.mutate();
  }
  return (
    <div className={styles.viewport}>
      <section className={styles.window} aria-label="CodeSeam 启动">
        <header className={styles.titlebar} data-tauri-drag-region>
          <span data-tauri-drag-region>
            <img src={logo} alt="" draggable={false} />
            CodeSeam
          </span>
          <button
            type="button"
            aria-label="关闭"
            onClick={() => void controls.close().catch(toast.error)}
          >
            <X size={20} />
          </button>
        </header>
        <main className={styles.body}>
          <h1>{failed ? current.failure : '正在准备工作环境'}</h1>
          <p>{failed ? current.recovery : '就绪后将自动进入工作台。'}</p>
          <div className={styles.environment}>
            <Monitor size={21} />
            {virtual ? '虚拟机环境' : '本机环境'}
          </div>
          <div className={styles.track} aria-hidden="true">
            {steps.map((step, index) => (
              <span
                key={step.id}
                className={
                  index < active
                    ? styles.done
                    : index === active
                      ? styles.current
                      : undefined
                }
              />
            ))}
          </div>
          <ol className={styles.steps} aria-label="启动进度" aria-live="polite">
            {steps.map((step, index) => {
              const isCurrent = index === active;
              const Icon =
                index < active
                  ? CircleCheck
                  : !isCurrent
                    ? Circle
                    : failed
                      ? TriangleAlert
                      : LoaderCircle;
              const status =
                index < active
                  ? '已完成'
                  : !isCurrent
                    ? '等待中'
                    : failed
                      ? '失败'
                      : '进行中';
              return (
                <li key={step.id} aria-current={isCurrent ? 'step' : undefined}>
                  <Icon
                    size={23}
                    aria-label={status}
                    role="img"
                    className={
                      index < active
                        ? styles.success
                        : !isCurrent
                          ? styles.wait
                          : failed
                            ? styles.warning
                            : styles.spinner
                    }
                  />
                  <div>
                    <strong>{step.title}</strong>
                    {isCurrent && (
                      <p>{failed ? startup.error.message : step.detail}</p>
                    )}
                  </div>
                </li>
              );
            })}
          </ol>
        </main>
        <footer className={styles.footer}>
          <small>v{__APP_VERSION__}</small>
          {failed && (
            <div className={styles.actions}>
              {stage === 'connection' && (
                <Button
                  onClick={() => {
                    if (editor.isPending)
                      void Promise.resolve(focusEditor()).catch(toast.error);
                    else editor.mutate();
                  }}
                >
                  编辑节点与代理
                </Button>
              )}
              {stage === 'runtime' && virtual && (
                <Button
                  disabled={console.isPending}
                  onClick={() => console.mutate()}
                >
                  {console.isPending ? '正在打开…' : '打开虚拟机窗口'}
                </Button>
              )}
              <Button
                variant="primary"
                disabled={console.isPending || editor.isPending}
                onClick={retry}
              >
                <RefreshCw size={17} />
                {stage === 'runtime'
                  ? '重新启动'
                  : stage === 'connection'
                    ? '重新检测'
                    : '重试'}
              </Button>
            </div>
          )}
        </footer>
      </section>
    </div>
  );
}
