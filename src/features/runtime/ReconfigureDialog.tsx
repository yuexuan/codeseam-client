import { stepProgress } from '../../components/business/stepProgress';
import {
  Check,
  Circle,
  CircleAlert,
  Info,
  Layers,
  LoaderCircle,
  Monitor,
  X,
} from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import type {
  PreparationStage,
  RuntimeEnvironmentService,
} from '../../services/runtime/environment';
import type { WorkbenchRecord } from '../../services/workbench';
import { Button } from '../../components/ui/Button';
import { Dialog } from '../../components/ui/Dialog';
import { Radio } from '../../components/ui/Radio';
import styles from './ReconfigureDialog.module.css';

type Props = {
  virtual: boolean;
  service: RuntimeEnvironmentService;
  resumeBackup?: boolean;
  verifiedBackup?: boolean;
  onClose: () => void | Promise<void>;
  onReady: (record: WorkbenchRecord) => void;
};

const statusIcons = {
  已完成: Check,
  等待中: Circle,
  未完成: CircleAlert,
  进行中: LoaderCircle,
};

const stages = [
  { id: 'close', label: '关闭受管应用' },
  { id: 'backup', label: '加密备份虚拟机数据' },
  { id: 'verify', label: '校验备份完整性' },
  { id: 'shutdown', label: '关闭来源虚拟机' },
] as const;

const stageLabels = {
  completed: '已完成',
  waiting: '等待中',
  failed: '未完成',
  running: '进行中',
} as const;
export function ReconfigureDialog({
  virtual,
  service,
  resumeBackup = false,
  verifiedBackup = false,
  onClose,
  onReady,
}: Props) {
  const titleId = useId();
  const [target, setTarget] = useState(resumeBackup ? false : virtual);
  const [stage, setStage] = useState<PreparationStage>();
  const [backedUp, setBackedUp] = useState(verifiedBackup);
  const toNative = virtual && !target;
  const { mutate: start, ...operation } = useMutation({
    mutationFn: async () => {
      setStage(undefined);
      if (!toNative) return service.begin(target);
      if (!backedUp) {
        const record = await service.prepareNativeMigration(
          resumeBackup,
          setStage,
        );
        if (!record.reconfiguration?.migration)
          throw new Error('未取得已校验的备份记录，请重试。');
        setBackedUp(true);
      }
      setStage('shutdown');
      const result = await service.migrate('shutdown');
      if (!result.reconfiguration?.migration?.sourceStopped)
        throw new Error('未取得虚拟机关机结果，请重试关机。');
      return result;
    },
    onSuccess: onReady,
  });
  const close = useMutation({
    mutationFn: async () => {
      if (backedUp && !resumeBackup) await service.cancel();
      await onClose();
    },
  });
  const resumed = useRef(false);
  useEffect(() => {
    if (resumeBackup && !resumed.current) {
      resumed.current = true;
      start();
    }
  }, [resumeBackup, start]);
  const preparing = toNative && (resumeBackup || !operation.isIdle);
  const pending = operation.isPending || close.isPending;
  const current = stages.findIndex((item) => item.id === stage);
  const error = close.error ?? operation.error;
  function confirmLabel() {
    if (preparing) return backedUp ? '重试关机' : '重新备份';
    if (toNative) return '备份并开始切换';
    return pending ? '正在备份并准备环境…' : '开始重新配置';
  }
  const dismiss = () => close.mutate();
  return (
    <Dialog
      className={styles.dialog}
      aria-labelledby={titleId}
      locked={pending || (preparing && !operation.isError)}
      onDismiss={dismiss}
    >
      <header className={styles.header}>
        <div>
          <h2 id={titleId}>
            {preparing
              ? operation.isError
                ? '切换准备未完成'
                : '正在准备切换到本机'
              : '重新配置运行环境'}
          </h2>
          <p>
            {preparing
              ? '虚拟机 → 本机'
              : `当前环境 · ${virtual ? 'Virtual 独立虚拟环境' : 'Native 本机运行'}`}
          </p>
        </div>
        {!preparing && (
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label="关闭"
            disabled={pending}
            onClick={dismiss}
          >
            <X size={18} />
          </Button>
        )}
      </header>
      <div className={styles.body}>
        {preparing ? (
          <>
            <ol
              className={styles.stages}
              aria-label="切换准备进度"
              aria-live="polite"
            >
              {stages.map((item, index) => {
                const active = index === current;
                const status =
                  stageLabels[stepProgress(index, current, operation.isError)];
                const Icon = statusIcons[status];
                return (
                  <li
                    key={item.id}
                    data-state={status}
                    aria-current={active ? 'step' : undefined}
                  >
                    <Icon aria-hidden="true" size={19} />
                    <span>{item.label}</span>
                    <small>{status}</small>
                  </li>
                );
              })}
            </ol>
            {!operation.isError && (
              <p className={styles.progressNote}>
                虚拟机关机后将自动进入「选择节点」。
              </p>
            )}
          </>
        ) : (
          <>
            <fieldset disabled={pending} className={styles.options}>
              <legend>选择处理方式</legend>
              {[virtual, !virtual].map((isVirtual) => {
                const Icon = isVirtual ? Layers : Monitor;
                const name = isVirtual ? 'Virtual' : 'Native';
                return (
                  <label className={styles.option} key={name}>
                    <span className={styles.icon}>
                      <Icon size={20} aria-hidden="true" />
                    </span>
                    <span className={styles.copy}>
                      <strong>
                        {isVirtual === virtual
                          ? '重新验证当前环境'
                          : '切换运行环境'}
                      </strong>
                      <small>
                        {name} · {isVirtual ? '独立虚拟环境' : '本机运行'}
                      </small>
                    </span>
                    <Radio
                      name="target-runtime"
                      value={name}
                      checked={target === isVirtual}
                      onChange={() => {
                        operation.reset();
                        setTarget(isVirtual);
                      }}
                    />
                  </label>
                );
              })}
            </fieldset>
            <aside className={styles.note}>
              <Info size={17} aria-hidden="true" />
              <div>
                <strong>请先保存工作</strong>
                <p>
                  {virtual && !target
                    ? '开始后将关闭虚拟机中的受管应用，加密备份并校验数据，再正常关闭虚拟机。关机后自动进入节点选择。'
                    : '运行中的受管 Claude 应用将关闭。系统会先备份配置，再准备目标环境。'}
                </p>
                <p>
                  验证通过并确认切换后，新配置才会生效。原虚拟机、专用浏览器数据和历史基线均会保留。
                </p>
              </div>
            </aside>
          </>
        )}
        {error && (
          <p className={styles.error} role="alert">
            {error.message}
          </p>
        )}
      </div>
      {(!preparing || operation.isError) && (
        <footer className={styles.footer}>
          <Button size="sm" disabled={pending} onClick={dismiss}>
            {preparing
              ? close.isPending
                ? '正在返回…'
                : '返回运行环境'
              : '取消'}
          </Button>
          <Button
            variant="primary"
            size="sm"
            disabled={pending}
            onClick={() => {
              close.reset();
              start();
            }}
          >
            {confirmLabel()}
          </Button>
        </footer>
      )}
    </Dialog>
  );
}
