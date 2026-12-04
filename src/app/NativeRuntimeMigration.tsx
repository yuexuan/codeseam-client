import { useState } from 'react';
import {
  useIsFetching,
  useIsMutating,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import {
  ArchiveRestore,
  ArrowRight,
  FileCheck2,
  GitCompareArrows,
  Globe,
  Monitor,
  PanelsTopLeft,
  Route,
  Settings,
  ShieldCheck,
  SlidersHorizontal,
  Terminal,
  UserRound,
  AppWindow,
} from 'lucide-react';
import { CheckRow } from '../components/business/CheckRow';
import { BackButton } from '../components/layout/BackButton';
import { PanelTitle } from '../components/layout/PanelTitle';
import { WindowShell } from '../components/layout/WindowShell';
import { WizardHeader } from '../components/layout/WizardHeader';
import { Button } from '../components/ui/Button';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import { Surface } from '../components/ui/Surface';
import type { WindowControls } from '../core/platform/window';
import { NodeEditor } from '../features/nodes/NodeEditor';
import { ReconfigureDialog } from '../features/runtime/ReconfigureDialog';
import { RuntimePage } from '../features/runtime/RuntimePage';
import type { NodesService } from '../services/nodes';
import {
  baselineNode,
  nodeAvailability,
  selectedNodeReadiness,
} from '../services/nodes/model';
import type { RuntimeService } from '../services/runtime';
import type {
  MigrationAction,
  RuntimeEnvironmentService,
} from '../services/runtime/environment';
import type {
  RuntimeMigration,
  WorkbenchRecord,
  WorkbenchService,
} from '../services/workbench';
import styles from './NativeRuntimeMigration.module.css';
import reconfigurationStyles from './RuntimeReconfiguration.module.css';

const steps = ['选择节点', '准备本机', '恢复与验证'];

function migrationActionLabel(task?: RuntimeMigration | null) {
  if (task?.loginConfirmed) return '确认切换到本机';
  if (task?.verified) return task.loginOpened ? '确认已登录' : '在本机验证登录';
  return task?.restored ? '重新验收' : '开始恢复';
}
export function NativeRuntimeMigration({
  record: initial,
  nodes,
  runtime,
  environment,
  workbench,
  controls,
  preview,
  onComplete,
}: {
  record: WorkbenchRecord;
  nodes: NodesService;
  runtime: RuntimeService;
  environment: RuntimeEnvironmentService;
  workbench: WorkbenchService;
  controls: WindowControls;
  preview: boolean;
  onComplete: (record: WorkbenchRecord) => void;
}) {
  const [record, setRecord] = useState(initial);
  const task = record.reconfiguration?.migration;
  const [step, setStep] = useState(task?.restored ? 2 : 0);
  const [cancelOpen, setCancelOpen] = useState(false);
  const [loginOpen, setLoginOpen] = useState(false);
  const client = useQueryClient();
  const nodeQuery = useQuery({
    queryKey: ['nodes'],
    queryFn: () => nodes.read(),
    enabled: !!task && step === 0,
  });
  const requirements = useQuery({
    queryKey: ['native-migration-requirements', task?.id],
    queryFn: () => environment.migrationRequirements(),
    enabled: !!task && step === 1,
  });
  const { selected, ready: nodeReady } = selectedNodeReadiness(nodeQuery.data);
  const country =
    record.nodeCountry?.code ??
    baselineNode(record, nodeQuery.data?.nodes ?? [])?.countryCode ??
    null;
  const availability = nodeAvailability(selected, country);

  const update = async (action: MigrationAction, id?: string) => {
    const result = await environment.migrate(action, id);
    setRecord(result);
    return result;
  };
  const action = useMutation({
    mutationFn: async (operation: MigrationAction) => {
      if (operation === 'restore') {
        await update('restore');
        await update('verify');
      } else {
        await update(
          operation,
          operation === 'node' ? selected?.id : undefined,
        );
      }
    },
    onSuccess: (_, operation) => {
      if (operation === 'node') setStep(1);
      if (operation === 'login_confirm') setLoginOpen(false);
    },
    onError: async () => {
      const saved = await workbench.read();
      if (saved?.reconfiguration) setRecord(saved);
    },
  });
  const cancel = useMutation({
    mutationFn: environment.cancel,
    onSuccess: async (formal) => {
      await client.invalidateQueries({ queryKey: ['nodes'] });
      onComplete(formal);
    },
  });
  const commit = useMutation({
    mutationFn: () =>
      workbench.confirm({
        virtualRuntime: false,
        browser: task?.browser ?? '',
        alias: record.alias,
        region: record.region,
      }),
    onSuccess: onComplete,
    onError: async () => {
      const saved = await workbench.read();
      if (saved && !saved.reconfiguration && !saved.virtualRuntime)
        onComplete(saved);
    },
  });
  const fetching = useIsFetching();
  const mutating = useIsMutating();
  const busy = fetching > 0 || mutating > 0;
  const back = (
    <BackButton
      disabled={busy}
      onClick={() => {
        action.reset();
        setStep(1);
      }}
    />
  );
  const mainAction = migrationActionLabel(task);
  const error = action.error ?? commit.error ?? cancel.error;

  if (!task?.sourceStopped)
    return (
      <WindowShell
        window={controls}
        preview={preview}
        step={null}
        footer={null}
      >
        <ReconfigureDialog
          virtual
          verifiedBackup={!!task}
          resumeBackup
          service={environment}
          onReady={setRecord}
          onClose={async () => {
            await cancel.mutateAsync();
          }}
        />
      </WindowShell>
    );

  return (
    <WindowShell
      window={controls}
      preview={preview}
      step={step}
      steps={steps}
      stepsLabel="运行环境切换步骤"
      footer={
        step === 0 ? (
          <Button
            variant="primary"
            size="lg"
            disabled={busy || !country || !nodeReady || availability.mismatch}
            onClick={() => action.mutate('node')}
          >
            {action.isPending ? '正在复验连接…' : '继续'}{' '}
            <ArrowRight size={23} />
          </Button>
        ) : step === 2 ? (
          <>
            {back}
            <Button
              variant="primary"
              size="lg"
              disabled={busy}
              onClick={() => {
                if (task.loginConfirmed) commit.mutate();
                else if (task.loginOpened) setLoginOpen(true);
                else if (task.verified) action.mutate('login');
                else action.mutate(task.restored ? 'verify' : 'restore');
              }}
            >
              {commit.isPending
                ? '正在提交基线…'
                : action.isPending
                  ? '正在处理…'
                  : mainAction}
              <ArrowRight size={23} />
            </Button>
          </>
        ) : null
      }
    >
      <div className={reconfigurationStyles.notice}>
        <span>
          切换运行环境 · 虚拟机 → 本机
          <small>
            备份已校验，来源虚拟机已关机。最终确认后，本机配置才会生效。
          </small>
        </span>
        <Button disabled={busy} onClick={() => setCancelOpen(true)}>
          取消切换
        </Button>
      </div>
      {error && (
        <p role="alert" className={styles.error}>
          {error.message}
        </p>
      )}
      {step === 0 ? (
        <section className={styles.nodeStep}>
          <WizardHeader
            title="选择节点"
            description="沿用虚拟机的出口节点，也可以选择同一国家的其他可用节点。"
          />
          <div className={styles.nodeEditor}>
            <NodeEditor
              service={nodes}
              migrationCountry={country}
              preview={preview}
            />
          </div>
          {!country && !nodeQuery.isFetching && (
            <p role="status">原出口国家待确认。请返回原环境复验节点。</p>
          )}
        </section>
      ) : step === 1 ? (
        <RuntimePage
          service={runtime}
          initialMode="native"
          migration
          migrationNodeId={task.nodeId}
          migrationBrowser={{
            error: requirements.error?.message,
            name: task.browser === 'edge' ? 'Microsoft Edge' : 'Google Chrome',
            installed:
              requirements.data?.installed === true && !requirements.isError,
            pending: requirements.isFetching,
            refresh: () => {
              void requirements.refetch();
            },
          }}
          onBack={() => setStep(task.restored ? 2 : 0)}
          onContinue={() => setStep(2)}
          onVirtualChange={() => {}}
        />
      ) : (
        <Recovery
          task={task}
          busy={action.isPending}
          onOpenLogin={() => action.mutate('login')}
          onVerify={() => action.mutate('verify')}
          disabled={busy}
        />
      )}
      {cancelOpen && (
        <ConfirmDialog
          title="取消运行环境切换？"
          description="取消后将重新启动原虚拟机。加密备份和已经准备的本机专用 Profile 会保留。"
          cancelLabel="继续切换"
          confirmLabel="确认取消切换"
          pending={cancel.isPending}
          onCancel={() => setCancelOpen(false)}
          onConfirm={() => cancel.mutate()}
        >
          {cancel.error && (
            <p role="alert" className={styles.error}>
              {cancel.error.message}
            </p>
          )}
        </ConfirmDialog>
      )}
      {loginOpen && (
        <ConfirmDialog
          title="确认本机登录状态"
          description="请在本机专用浏览器中确认可以打开已登录的 Claude 页面。确认后关闭专用浏览器，再提交此项验收结果。"
          confirmLabel="我已确认登录"
          pending={action.isPending}
          onCancel={() => setLoginOpen(false)}
          onConfirm={() => action.mutate('login_confirm')}
        >
          {action.error && (
            <p role="alert" className={styles.error}>
              {action.error.message}
            </p>
          )}
        </ConfirmDialog>
      )}
    </WindowShell>
  );
}

function Recovery({
  task,
  busy,
  onOpenLogin,
  onVerify,
  disabled,
}: {
  task: RuntimeMigration;
  busy: boolean;
  onOpenLogin: () => void;
  onVerify: () => void;
  disabled: boolean;
}) {
  const restored = task.restored ?? false;
  const verified = task.verified ?? false;
  const items = [
    {
      icon: PanelsTopLeft,
      label: '专用浏览器',
      detail: 'Profile、Cookies、站点存储、书签与扩展',
      count: task.counts.browser,
    },
    {
      icon: Terminal,
      label: 'Claude Code',
      detail: '用户配置与可迁移会话记录',
      count: task.counts.code,
    },
    {
      icon: AppWindow,
      label: 'Claude Desktop',
      detail: '应用配置与可迁移使用记录',
      count: task.counts.desktop,
    },
    {
      icon: SlidersHorizontal,
      label: 'CodeSeam',
      restoredLabel: '偏好沿用',
      detail: '用户偏好与出口节点绑定',
    },
  ];
  const checks = [
    {
      icon: FileCheck2,
      label: '文件完整性',
      ready: restored,
      detail: '与加密备份清单一致',
    },
    {
      icon: Monitor,
      label: '浏览器启动',
      ready: verified,
      detail: '专用 Profile 已通过启动验证',
    },
    {
      icon: UserRound,
      label: '登录状态',
      ready: task.loginConfirmed,
      detail: '用户已在本机确认登录',
    },
    {
      icon: Settings,
      label: '应用配置',
      ready: verified,
      detail: '恢复文件和本机目标路径已验收',
    },
    {
      icon: Globe,
      label: '网络出口',
      ready: verified,
      detail: '与所选节点出口匹配',
    },
    {
      icon: Route,
      label: 'DNS 路径',
      ready: verified,
      detail: '本机 DNS 已复验',
    },
  ];
  return (
    <section>
      <WizardHeader
        title="恢复与验证"
        description={
          restored
            ? '核对恢复结果和本机验收记录，确认后启用本机运行环境。'
            : '从已校验的加密备份恢复到本机，恢复后逐项验收。'
        }
      />
      <div className={styles.columns}>
        <Surface className={`${styles.panel} ${styles.restoredPanel}`}>
          <PanelTitle>
            <ArchiveRestore />
            {restored ? '备份恢复结果' : '待恢复内容'}
          </PanelTitle>
          {items.map(
            ({ icon, label, detail, count, restoredLabel = '已恢复' }) => (
              <CheckRow
                key={label}
                icon={icon}
                label={label}
                value={detail}
                descriptionBelow
                status={
                  count === 0 ? 'optional' : restored ? 'satisfied' : 'unknown'
                }
                statusLabel={
                  count === 0
                    ? '备份中无此项'
                    : restored
                      ? restoredLabel
                      : '待恢复'
                }
              />
            ),
          )}
        </Surface>
        <Surface className={styles.panel}>
          <header className={styles.panelHeader}>
            <PanelTitle>
              <ShieldCheck />
              本机验收结果
            </PanelTitle>
            {verified && (
              <Button disabled={disabled} onClick={onVerify}>
                重新验收
              </Button>
            )}
          </header>
          {checks.map(({ icon, label, ready, detail }) => (
            <CheckRow
              key={label}
              icon={icon}
              label={label}
              value={
                ready
                  ? detail
                  : label === '登录状态' && verified
                    ? '用专用浏览器检查实际登录状态'
                    : '等待验收'
              }
              status={ready ? 'satisfied' : 'unknown'}
              statusLabel={ready ? '通过' : '待验收'}
            />
          ))}
          {task.loginOpened && !task.loginConfirmed && (
            <Button disabled={disabled} onClick={onOpenLogin}>
              重新打开专用浏览器
            </Button>
          )}
        </Surface>
      </div>
      <aside className={styles.summary}>
        <GitCompareArrows aria-hidden="true" />
        <div>
          <strong>正式运行环境 · 虚拟机（当前） → 本机（待提交）</strong>
          <p role="status">
            {busy
              ? '正在恢复或复验本机。请保持窗口打开。'
              : '提交后启用本机候选基线。原虚拟机、原 Profile、旧基线和加密备份继续保留。'}
          </p>
        </div>
      </aside>
    </section>
  );
}
