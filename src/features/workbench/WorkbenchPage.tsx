import { WorkbenchDetailDialog, type WorkbenchDetail } from './WorkbenchDetail';
import type { WorkspaceDestination } from '../../components/layout/WorkspaceShell';
import { PanelTitle } from '../../components/layout/PanelTitle';
import { RuntimeIdentity } from '../../components/business/RuntimeIdentity';
import { useState } from 'react';
import {
  Activity,
  ChevronDown,
  ChevronRight,
  CircleAlert,
  CircleCheck,
  Layers,
  Monitor,
  RefreshCw,
  ShieldCheck,
} from 'lucide-react';
import { WorkspacePanel } from '../../components/layout/WorkspacePanel';
import { WorkspaceHeader } from '../../components/layout/WorkspaceHeader';
import { Button } from '../../components/ui/Button';
import { DropdownMenu } from '../../components/ui/DropdownMenu';
import { formatTime } from '../../services/workbench';
import type { WorkbenchModel } from './useWorkbench';
import webIcon from '../../assets/claude-web.svg';
import codeIcon from '../../assets/claude-code.svg';
import desktopIcon from '../../assets/claude-desktop.svg';
import styles from './WorkbenchPage.module.css';
const apps = [
  { id: 'web' as const, name: 'Claude Web', image: webIcon },
  { id: 'code' as const, name: 'Claude Code', image: codeIcon },
  { id: 'desktop' as const, name: 'Claude Desktop', image: desktopIcon },
];

export function WorkbenchPage({
  model,
  detail,
  onDetailChange,
  onNavigate,
}: {
  model: WorkbenchModel;
  detail: WorkbenchDetail | null;
  onDetailChange: (detail: WorkbenchDetail | null) => void;
  onNavigate: (destination: WorkspaceDestination) => void;
}) {
  const {
    primaryAppAction,
    refresh,
    open,
    p,
    observation,
    advice,
    adviceKey,
    exitIp,
    nodeName,
    same,
    processes,
    totals,
    environmentTitle,
    state,
    latest,
    control,
    recover,
    guardian,
    guardianTitle,
    canLaunch,
    offline,
  } = model;
  const [dismissed, setDismissed] = useState('');
  return (
    <>
      <WorkspaceHeader title="工作台">
        <RuntimeIdentity
          runtime={p.runtime}
          node={nodeName ?? '待检测'}
          exitIp={exitIp ?? '当前出口待检测'}
          onRuntime={() => onNavigate('运行环境')}
          onNode={() => onDetailChange({ kind: 'node', title: '节点与代理' })}
        />
      </WorkspaceHeader>
      <WorkspacePanel className={styles.statusBar}>
        <div>
          <Monitor size={36} />
          <strong>{environmentTitle}</strong>
          <span>{same ? '环境与正式基线一致' : '请核对当前环境与基线'}</span>
          <Button
            variant="outline"
            size="icon-sm"
            className={styles.iconButton}
            title="环境详情"
            aria-label="环境详情"
            onClick={() =>
              onDetailChange({ kind: 'environment', title: '环境详情' })
            }
          >
            <Layers size={18} />
          </Button>
        </div>
        <div>
          <ShieldCheck size={39} />
          <strong>{guardianTitle}</strong>
          <span>
            {guardian?.error ||
              guardian?.limitation ||
              (canLaunch ? '持续监控运行环境' : '等待当前运行环境的检测结果')}
          </span>
          <Button
            variant="outline"
            size="icon-sm"
            className={styles.iconButton}
            title="重新检测"
            aria-label="重新检测"
            disabled={refresh.isPending || open.isPending}
            onClick={() => refresh.mutate()}
          >
            <RefreshCw
              size={18}
              className={refresh.isPending ? styles.spinning : ''}
            />
          </Button>
        </div>
      </WorkspacePanel>
      <WorkspacePanel className={styles.apps}>
        <PanelTitle className={styles.sectionTitle}>Claude 应用</PanelTitle>
        <div className={styles.appGrid}>
          {apps.map(({ id, name, image }) => {
            const app = processes?.[id];
            const running = !!app?.count;
            const primary = primaryAppAction(id);
            const pending =
              control.isPending || open.isPending || recover.isPending;
            function activate() {
              switch (primary.kind) {
                case 'recover':
                  onDetailChange({ kind: 'recovery', title: '恢复 Guardian' });
                  break;
                case 'open':
                  open.mutate(id);
                  break;
                case 'start':
                case 'stop':
                  control.mutate({ app: id, action: primary.kind });
                  break;
              }
            }
            return (
              <div key={id} className={styles.app}>
                <img
                  data-app={id}
                  className={styles.appIcon}
                  src={image}
                  alt=""
                />
                <div className={styles.appName}>
                  <strong>{name}</strong>
                  <span>
                    <i
                      className={
                        canLaunch &&
                        (id === 'web' ||
                          processes?.[id].protection === 'covered')
                          ? styles.readyDot
                          : ''
                      }
                    />
                    {state(id)}
                  </span>
                </div>
                <DropdownMenu
                  className={styles.actionWrap}
                  label={`${name} 操作`}
                  items={[
                    {
                      id: 'detail',
                      label: '查看详情',
                      onSelect: () =>
                        onDetailChange({ kind: 'app', app: id, title: name }),
                    },
                    {
                      id: 'refresh',
                      label: '重新检测',
                      disabled: refresh.isPending,
                      onSelect: () => refresh.mutate(),
                    },
                    ...(id === 'web'
                      ? [
                          {
                            id: 'browser',
                            label: '浏览器环境',
                            onSelect: () => onNavigate('专用浏览器'),
                          },
                        ]
                      : []),
                    ...(id === 'web' && running
                      ? [
                          { kind: 'separator' as const, id: 'stop-separator' },
                          {
                            id: 'stop',
                            label: '停止专用浏览器',
                            tone: 'danger' as const,
                            disabled: pending,
                            onSelect: () =>
                              control.mutate({ app: 'web', action: 'stop' }),
                          },
                        ]
                      : []),
                  ]}
                  renderTrigger={(triggerProps) => (
                    <div
                      className={`${styles.split} ${id === 'web' ? styles.primary : ''}`}
                    >
                      <button
                        type="button"
                        disabled={pending || !primary.enabled}
                        onClick={activate}
                      >
                        {(control.isPending && control.variables.app === id) ||
                        (open.isPending && open.variables === id)
                          ? '处理中…'
                          : primary.label}
                      </button>
                      <button
                        type="button"
                        {...triggerProps}
                        aria-label={`${name} 更多操作`}
                      >
                        <ChevronDown size={17} aria-hidden="true" />
                      </button>
                    </div>
                  )}
                />
              </div>
            );
          })}
        </div>
      </WorkspacePanel>
      <div className={styles.middle}>
        <WorkspacePanel className={styles.processes}>
          <PanelTitle className={styles.sectionTitle}>
            <Layers />
            进程与守护
          </PanelTitle>
          <div className={styles.stats}>
            {[
              { label: '运行中实例', count: totals?.running },
              { label: '已受守护', count: totals?.covered },
              { label: '待验证', count: totals?.pending },
              { label: '未覆盖', count: totals?.uncovered },
            ].map(({ label, count }) => (
              <div key={label}>
                <span>{label}</span>
                <strong>{count ?? '—'}</strong>
              </div>
            ))}
          </div>
          <div className={styles.processRows}>
            {[apps[1], apps[0], apps[2]].map(({ id, name, image }) => (
              <button
                key={id}
                onClick={() =>
                  onDetailChange({
                    kind: 'app',
                    app: id,
                    title: `${name} · 进程详情`,
                  })
                }
              >
                <img
                  data-app={id}
                  className={styles.processIcon}
                  src={image}
                  alt=""
                />
                <strong>{name}</strong>
                <span>
                  <i />
                  {processes?.[id].count === 0 && id === 'web'
                    ? '未运行'
                    : state(id)}
                </span>
                <ChevronRight size={21} />
              </button>
            ))}
          </div>
        </WorkspacePanel>
        <WorkspacePanel className={styles.risks}>
          <PanelTitle className={styles.sectionTitle}>
            <ShieldCheck />
            风险与提醒
          </PanelTitle>
          <ul>
            {advice &&
              dismissed !== adviceKey &&
              !localStorage.getItem(adviceKey) && (
                <li>
                  <CircleAlert />
                  {advice}
                  <Button
                    onClick={() => {
                      localStorage.setItem(adviceKey, '1');
                      setDismissed(adviceKey);
                    }}
                  >
                    忽略提醒
                  </Button>
                </li>
              )}
            <li>
              {guardian?.state === 'monitoring' && !guardian.error ? (
                <CircleCheck className={styles.success} />
              ) : (
                <CircleAlert />
              )}
              {guardian?.error || guardian?.limitation || guardianTitle}
            </li>
            {(!observation?.error || observation.error !== guardian?.error) && (
              <li>
                <CircleAlert />
                {observation?.error ||
                  (same
                    ? 'DNS / 时区 / 指纹需持续复验'
                    : '尚未确认当前环境与正式基线一致')}
              </li>
            )}
            <li>
              {!!exitIp && exitIp === p.verification?.exitIp ? (
                <CircleCheck className={styles.success} />
              ) : (
                <CircleAlert />
              )}{' '}
              {!!exitIp && exitIp === p.verification?.exitIp
                ? '本次出口观测与已确认基线一致'
                : '当前出口与基线的一致性待复验'}
            </li>
            <li>
              <CircleAlert />
              {offline
                ? 'Guest 离线，Claude 应用启动已暂停'
                : '仅有全部必要子进程规则通过时显示已受守护'}
            </li>
          </ul>
          {guardian?.state === 'locked' && (
            <Button
              disabled={recover.isPending}
              onClick={() =>
                onDetailChange({ kind: 'recovery', title: '恢复 Guardian' })
              }
            >
              {recover.isPending ? '正在复验…' : '恢复原基线并复验'}
            </Button>
          )}
        </WorkspacePanel>
      </div>
      <WorkspacePanel className={styles.events}>
        <header>
          <PanelTitle className={styles.sectionTitle}>
            <Activity />
            守护动态
          </PanelTitle>
          <Button
            variant="outline"
            size="sm"
            onClick={() =>
              onDetailChange({ kind: 'history', title: '全部守护记录' })
            }
          >
            查看全部守护记录
            <ChevronRight size={18} />
          </Button>
        </header>
        {latest.length ? (
          <ol>
            {latest.map((event, index) => (
              <li key={`${event.at}-${index}`}>
                <i
                  className={
                    event.level === 'success'
                      ? styles.readyDot
                      : event.level === 'warning'
                        ? styles.warningDot
                        : ''
                  }
                />
                <time>{formatTime(event.at)}</time>
                <span>{event.message}</span>
              </li>
            ))}
          </ol>
        ) : (
          <p className={styles.empty}>
            暂无守护记录，检测与确认后的事件将在这里显示。
          </p>
        )}
      </WorkspacePanel>
      {detail && (
        <WorkbenchDetailDialog
          detail={detail}
          model={model}
          onClose={() => onDetailChange(null)}
        />
      )}
    </>
  );
}
