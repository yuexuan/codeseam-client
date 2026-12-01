import { runtimeSummary } from './summaryModel';
import { useEffect, useId, useRef, useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import {
  CircleCheck,
  Layers,
  LoaderCircle,
  Monitor,
  MoreHorizontal,
  ExternalLink,
  Play,
  RefreshCw,
  Settings2,
  Square,
  Unplug,
} from 'lucide-react';
import { Button } from '../../components/ui/Button';
import { ConfirmDialog } from '../../components/ui/ConfirmDialog';
import { WorkspacePanel } from '../../components/layout/WorkspacePanel';
import { toast } from '../../components/ui/toast';
import { formatTime } from '../../services/workbench';
import type {
  EnvironmentDetails,
  RuntimeEnvironmentService,
} from '../../services/runtime/environment';
import styles from './RuntimeSummary.module.css';

const primaryIcons = {
  wait: LoaderCircle,
  detect: RefreshCw,
  console: ExternalLink,
  start: Play,
};
export function RuntimeSummary({
  virtual,
  service,
  data,
  checking,
  error,
  refresh,
  onReconfigure,
  onBusyChange,
}: {
  virtual: boolean;
  service: RuntimeEnvironmentService;
  data?: EnvironmentDetails;
  checking: boolean;
  error?: string | null;
  refresh: (includeBrowser?: boolean) => void;
  onReconfigure: () => void;
  onBusyChange: (busy: boolean) => void;
}) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [confirmStop, setConfirmStop] = useState(false);
  const menuId = useId();
  const menu = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const console = useMutation({
    mutationFn: () => service.openConsole(),
    onSuccess: () =>
      toast.success(
        import.meta.env.DEV && !('__TAURI_INTERNALS__' in window)
          ? '开发预览：已模拟打开虚拟机窗口'
          : '已打开当前虚拟机连接窗口',
      ),
  });
  const power = useMutation({
    mutationFn: (action: 'start' | 'stop') =>
      action === 'stop' ? service.stop() : service.start(),
    onSettled: () => refresh(true),
  });
  const state = data?.state ?? '';
  const operationPending = power.isPending || console.isPending;
  const operationError = power.error ?? console.error;
  const issue = operationError?.message ?? error ?? data?.error;
  const { title, primary, busy, transitional } = runtimeSummary({
    virtual,
    data,
    checking,
    error,
    power: power.isPending ? power.variables : undefined,
    opening: console.isPending,
  });
  const PrimaryIcon = busy ? LoaderCircle : primaryIcons[primary.kind];
  const connectionVisible =
    !!data && !power.isPending && (!virtual || state === 'Running');
  const ConnectionIcon = data?.online ? CircleCheck : Unplug;
  const RuntimeIcon = virtual ? Layers : Monitor;

  useEffect(() => {
    onBusyChange(operationPending);
    return () => onBusyChange(false);
  }, [operationPending, onBusyChange]);

  useEffect(() => {
    if (!menuOpen) return;
    menu.current
      ?.querySelector<HTMLButtonElement>('[role="menuitem"]:not(:disabled)')
      ?.focus();
    const dismiss = (event: PointerEvent) => {
      if (!menu.current?.contains(event.target as Node)) setMenuOpen(false);
    };
    document.addEventListener('pointerdown', dismiss);
    return () => document.removeEventListener('pointerdown', dismiss);
  }, [menuOpen]);

  const detect = () => {
    power.reset();
    console.reset();
    refresh();
  };
  return (
    <>
      <WorkspacePanel className={styles.summary} aria-label="运行状态">
        <div className={styles.main}>
          <RuntimeIcon className={styles.runtimeIcon} aria-hidden="true" />
          <div className={styles.copy}>
            <div className={styles.heading} aria-live="polite">
              <h2>{title}</h2>
              {connectionVisible && (
                <span
                  className={data.online ? styles.online : styles.disconnected}
                >
                  <ConnectionIcon size={18} aria-hidden="true" />
                  {virtual ? 'Guest' : '本机'} {data.online ? '在线' : '未连接'}
                </span>
              )}
              {checking && data && (
                <span className={styles.updating}>
                  <LoaderCircle
                    size={14}
                    className={styles.spin}
                    aria-hidden="true"
                  />
                  更新中
                </span>
              )}
            </div>
            <p title={data?.name} tabIndex={data?.name ? 0 : undefined}>
              {data?.name ?? '环境信息待读取'} ·{' '}
              {virtual ? 'Hyper-V' : 'Native'}
            </p>
          </div>
          <div className={styles.actions}>
            <Button
              variant="primary"
              className={styles.primary}
              disabled={busy}
              onClick={() => {
                power.reset();
                console.reset();
                switch (primary.kind) {
                  case 'detect':
                    refresh();
                    break;
                  case 'console':
                    console.mutate();
                    break;
                  case 'start':
                    power.mutate('start');
                    break;
                  case 'wait':
                    break;
                }
              }}
            >
              <PrimaryIcon
                size={19}
                className={busy ? styles.spin : undefined}
                aria-hidden="true"
              />
              {primary.label}
            </Button>
            <div
              ref={menu}
              className={styles.menuAnchor}
              onBlur={(event) => {
                if (
                  !event.currentTarget.contains(
                    event.relatedTarget as Node | null,
                  )
                )
                  setMenuOpen(false);
              }}
              onKeyDown={(event) => {
                if (event.key === 'Escape') {
                  setMenuOpen(false);
                  trigger.current?.focus();
                }
                if (
                  !menuOpen ||
                  !['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)
                )
                  return;
                event.preventDefault();
                const items = Array.from(
                  menu.current?.querySelectorAll<HTMLButtonElement>(
                    '[role="menuitem"]:not(:disabled)',
                  ) ?? [],
                );
                const index = items.indexOf(
                  document.activeElement as HTMLButtonElement,
                );
                const next =
                  event.key === 'Home'
                    ? 0
                    : event.key === 'End'
                      ? items.length - 1
                      : (index +
                          (event.key === 'ArrowUp' ? -1 : 1) +
                          items.length) %
                        items.length;
                items[next]?.focus();
              }}
            >
              <Button
                ref={trigger}
                className={styles.more}
                aria-label="更多运行环境操作"
                aria-haspopup="menu"
                aria-expanded={menuOpen}
                aria-controls={menuOpen ? menuId : undefined}
                disabled={checking || operationPending}
                onClick={() => setMenuOpen(!menuOpen)}
                onKeyDown={(event) => {
                  if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
                    event.preventDefault();
                    setMenuOpen(true);
                  }
                }}
              >
                <MoreHorizontal size={22} aria-hidden="true" />
              </Button>
              {menuOpen && (
                <div
                  id={menuId}
                  role="menu"
                  aria-label="运行环境操作"
                  className={styles.menu}
                >
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setMenuOpen(false);
                      trigger.current?.focus();
                      detect();
                    }}
                  >
                    <RefreshCw size={17} />
                    重新检测
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    disabled={transitional}
                    onClick={() => {
                      setMenuOpen(false);
                      trigger.current?.focus();
                      onReconfigure();
                    }}
                  >
                    <Settings2 size={17} />
                    重新配置运行环境
                  </button>
                  {virtual && ['Running', 'Paused'].includes(state) && (
                    <>
                      <div role="separator" className={styles.separator} />
                      <button
                        type="button"
                        role="menuitem"
                        className={styles.stop}
                        disabled={!!error}
                        onClick={() => {
                          setMenuOpen(false);
                          trigger.current?.focus();
                          setConfirmStop(true);
                        }}
                      >
                        <Square size={17} />
                        停止虚拟机
                      </button>
                    </>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
        {(issue || (error && data)) && (
          <div className={styles.feedback} role="alert">
            {operationError && (
              <strong>
                {power.error ? '虚拟机操作未完成' : '桌面打开失败'} ·{' '}
              </strong>
            )}
            {issue}
            {error && data && <span> · 上次检测 {formatTime(data.at)}</span>}
          </div>
        )}
      </WorkspacePanel>
      {confirmStop && (
        <ConfirmDialog
          title="停止虚拟机？"
          description={`将正常关闭「${data?.name ?? '当前虚拟机'}」。请先保存虚拟机中的工作。`}
          icon={<Square size={22} />}
          confirmLabel="停止虚拟机"
          onCancel={() => setConfirmStop(false)}
          onConfirm={() => {
            setConfirmStop(false);
            power.mutate('stop');
          }}
        />
      )}
    </>
  );
}
