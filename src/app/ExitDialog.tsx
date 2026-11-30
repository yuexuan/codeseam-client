import { toast } from '../components/ui/toast';
import {
  createContext,
  useContext,
  useEffect,
  useId,
  useState,
  type ReactNode,
} from 'react';
import { getCurrentWindow } from '@tauri-apps/api/window';
import { listen } from '@tauri-apps/api/event';
import { useMutation } from '@tanstack/react-query';
import {
  Circle,
  CircleCheck,
  CircleAlert,
  LoaderCircle,
  LogOut,
} from 'lucide-react';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import { Dialog } from '../components/ui/Dialog';
import type { WorkbenchService } from '../services/workbench';
import {
  summarizeRemaining,
  type ExitProgress,
  type ExitStep,
} from '../services/workbench/exit';
import styles from './ExitDialog.module.css';
const ExitContext = createContext<() => void>(() => {});
export function ExitProvider({
  children,
  service,
  preview,
}: {
  children: ReactNode;
  service: WorkbenchService;
  preview: boolean;
}) {
  const exit = useExitRequest(preview);
  return (
    <ExitContext.Provider value={exit.show}>
      {children}
      {exit.open && (
        <ExitDialog service={service} preview={preview} onClose={exit.close} />
      )}
    </ExitContext.Provider>
  );
}
export const useAppExit = () => useContext(ExitContext);

function ExitDialog({
  service,
  preview,
  onClose,
}: {
  service: WorkbenchService;
  onClose: () => void;
  preview: boolean;
}) {
  const [remaining, setRemaining] = useState<
    Awaited<ReturnType<WorkbenchService['prepareExit']>>['remaining']
  >([]);
  const [confirmForce, setConfirmForce] = useState(false);
  const [progress, setProgress] = useState<
    Partial<Record<ExitStep, ExitProgress['status']>>
  >({});
  const [startedAt, setStartedAt] = useState<number>();
  const [elapsed, setElapsed] = useState(0);
  const titleId = useId();
  useEffect(() => {
    if (startedAt === undefined) return;
    const update = () =>
      setElapsed(Math.floor((Date.now() - startedAt) / 1000));
    update();
    const timer = window.setInterval(update, 1000);
    return () => window.clearInterval(timer);
  }, [startedAt]);
  const exit = useMutation({
    onMutate: () => {
      setStartedAt((value) => value ?? Date.now());
      setProgress({});
    },
    mutationFn: (force: boolean) =>
      service.prepareExit(force, (event) => {
        setProgress((value) => ({ ...value, [event.step]: event.status }));
      }),
    onSuccess: (result) => {
      if (result.stopped && !result.remaining.length) {
        onClose();
        return;
      }
      setRemaining(result.remaining);
      setConfirmForce(false);
    },
  });
  const waiting = remaining.length > 0;
  const steps = (
    <ol className={styles.steps} aria-label="退出进度" aria-live="polite">
      {(
        [
          ['apps', '关闭 Claude 应用'],
          ['runtime', '关闭虚拟机'],
          ['guardian', '停止后台守护'],
        ] as const
      ).map(([step, label]) => {
        const status = progress[step];
        if (status === 'skipped') return null;
        const failed = status === 'running' && exit.isError;
        const active = status === 'running' && exit.isPending;
        const done = status === 'completed';
        const Icon = failed
          ? CircleAlert
          : done
            ? CircleCheck
            : active
              ? LoaderCircle
              : Circle;
        return (
          <li key={step} aria-current={active ? 'step' : undefined}>
            <Icon
              size={19}
              aria-hidden="true"
              className={
                failed
                  ? styles.failed
                  : done
                    ? styles.done
                    : active
                      ? styles.spinner
                      : styles.queued
              }
            />
            <span>{label}</span>
            <span className={styles.srOnly}>
              {failed
                ? '未完成'
                : done
                  ? '已完成'
                  : active
                    ? '正在进行'
                    : status === 'waiting'
                      ? '等待应用退出'
                      : '等待中'}
            </span>
          </li>
        );
      })}
    </ol>
  );
  const timer = (
    <div className={styles.elapsed}>
      已用时 {String(Math.floor(elapsed / 60)).padStart(2, '0')}:
      {String(elapsed % 60).padStart(2, '0')}
    </div>
  );
  if (exit.isPending) {
    return (
      <Dialog
        className={styles.progressDialog}
        locked
        onDismiss={onClose}
        aria-labelledby={titleId}
        aria-busy="true"
      >
        <h2 id={titleId}>
          <LogOut size={21} aria-hidden="true" />
          正在退出 CodeSeam
        </h2>
        {steps}
        {!progress.apps && <p className={styles.waiting}>等待当前操作完成…</p>}
        {timer}
      </Dialog>
    );
  }
  return (
    <ConfirmDialog
      key={confirmForce ? 'force' : 'normal'}
      title={
        confirmForce
          ? '强制结束并退出？'
          : exit.isError
            ? '退出未完成'
            : waiting
              ? '部分应用尚未退出'
              : '退出 CodeSeam？'
      }
      description={
        confirmForce
          ? '强制结束以下应用可能丢失未保存的工作。'
          : exit.isError
            ? '关闭操作未完成，请重试。'
            : waiting
              ? '后台守护仍在运行，可以继续等待应用退出。'
              : '退出将关闭当前环境的 Claude 应用和后台守护。使用虚拟机时也会正常关机，请先保存工作。'
      }
      icon={<LogOut size={21} />}
      confirmLabel={
        confirmForce
          ? '强制结束并退出'
          : waiting
            ? '继续等待'
            : exit.isError
              ? '重试'
              : '退出'
      }
      pending={exit.isPending}
      pendingLabel="正在退出…"
      onCancel={confirmForce ? () => setConfirmForce(false) : onClose}
      additionalAction={
        waiting && !confirmForce
          ? { label: '强制结束…', onClick: () => setConfirmForce(true) }
          : !waiting && !preview && !startedAt
            ? {
                label: '隐藏到托盘',
                onClick: () => {
                  void getCurrentWindow()
                    .hide()
                    .then(onClose)
                    .catch(toast.error);
                },
              }
            : undefined
      }
      onConfirm={() => exit.mutate(confirmForce)}
    >
      {startedAt !== undefined && steps}
      {waiting && (
        <ul aria-label="等待关闭的应用">
          {summarizeRemaining(remaining).map((item) => (
            <li key={item.name}>
              {item.name} · {item.count} 个进程
            </li>
          ))}
        </ul>
      )}
      {startedAt !== undefined && timer}
    </ConfirmDialog>
  );
}
export function useExitRequest(preview: boolean) {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (preview) return;
    let active = true;
    let stop: (() => void) | undefined;
    void listen('exit-requested', () => {
      if (active) setOpen(true);
    }).then((unsubscribe) => {
      if (active) stop = unsubscribe;
      else unsubscribe();
    });
    return () => {
      active = false;
      stop?.();
    };
  }, [preview]);
  return { open, show: () => setOpen(true), close: () => setOpen(false) };
}
