import { PanelTitle } from '../../components/layout/PanelTitle';
import { RuntimeIdentity } from '../../components/business/RuntimeIdentity';
import { useState } from 'react';
import {
  Cpu,
  Globe,
  Grid2X2,
  HardDrive,
  Link,
  MemoryStick,
  PanelsTopLeft,
  RefreshCw,
  Server,
  ShieldCheck,
} from 'lucide-react';
import { WorkspaceHeader } from '../../components/layout/WorkspaceHeader';
import { WorkspacePanel } from '../../components/layout/WorkspacePanel';
import { Button } from '../../components/ui/Button';
import { CheckRow } from '../../components/business/CheckRow';
import { ReconfigureDialog } from './ReconfigureDialog';
import { RuntimeSummary } from './RuntimeSummary';
import type {
  EnvironmentDetails,
  RuntimeEnvironmentService,
} from '../../services/runtime/environment';
import { formatTime, type WorkbenchRecord } from '../../services/workbench';
import styles from './EnvironmentPage.module.css';

export function EnvironmentPage({
  record,
  service,
  onReconfigure,
  data,
  checking,
  error,
  refresh,
}: {
  record: WorkbenchRecord;
  service: RuntimeEnvironmentService;
  onReconfigure: (record: WorkbenchRecord) => void;
  data?: EnvironmentDetails;
  checking: boolean;
  error?: string | null;
  refresh: (includeBrowser?: boolean) => void;
}) {
  const [switching, setSwitching] = useState(false);
  const [operating, setOperating] = useState(false);
  const virtual = record.virtualRuntime;
  const loading = checking && !data;
  const validationIssue =
    error ||
    data?.error ||
    (data && !Array.isArray(data.checks)
      ? '运行环境检测结果格式无效，请重新检测。'
      : null);
  const busy = checking || switching || operating;
  const p = record.baseline.profile;
  const unit = (value: number | null | undefined, suffix = ' GB') =>
    value == null ? '待读取' : `${value}${suffix}`;
  const rows = [
    [virtual ? 'Guest 系统' : '操作系统', data?.system],
    ['系统语言', data?.language],
    ['系统时区', data?.timezone],
    [virtual ? '虚拟化平台' : '运行方式', data?.platform],
  ];
  const checks = [
    { id: 'exit', title: virtual ? 'Guest 出口' : '本机出口', icon: Globe },
    { id: 'dns', title: virtual ? 'Guest DNS' : '本机 DNS', icon: Server },
    { id: 'network', title: 'IPv6 / WebRTC', icon: Link },
    { id: 'browser', title: '专用浏览器', icon: PanelsTopLeft },
  ];
  return (
    <div className={styles.page}>
      <WorkspaceHeader title="运行环境">
        <RuntimeIdentity
          runtime={virtual ? 'Virtual' : 'Native'}
          node={p.nodeName}
          exitIp={data?.exitIp ?? '当前出口待检测'}
        />
      </WorkspaceHeader>
      <RuntimeSummary
        virtual={virtual}
        service={service}
        data={data}
        checking={checking}
        error={error}
        refresh={refresh}
        onReconfigure={() => setSwitching(true)}
        onBusyChange={setOperating}
      />
      <div className={styles.columns}>
        <WorkspacePanel
          className={styles.panel}
          role="region"
          aria-label={virtual ? 'Guest 系统' : '本机系统'}
        >
          <PanelTitle>
            <Grid2X2 />
            {virtual ? 'Guest 系统' : '本机系统'}
          </PanelTitle>
          <dl className={styles.system}>
            {rows.map(([title, value]) => (
              <div key={title}>
                <dt>{title}</dt>
                <dd>{value ?? '待读取'}</dd>
              </div>
            ))}
          </dl>
        </WorkspacePanel>
        <WorkspacePanel
          className={styles.panel}
          role="region"
          aria-label={virtual ? '虚拟机资源' : '系统资源'}
        >
          <PanelTitle>
            <Cpu />
            {virtual ? '虚拟机资源' : '系统资源'}
          </PanelTitle>
          <div className={styles.resources}>
            {[
              {
                title: virtual ? '虚拟处理器' : '处理器',
                icon: Cpu,
                value: unit(data?.cpu, virtual ? ' vCPU' : ' 逻辑处理器'),
                detail:
                  data?.cpuUsage == null
                    ? '使用率待检测'
                    : `${virtual ? 'Guest' : 'CPU'} 使用率 ${data.cpuUsage}%`,
              },
              {
                title: virtual ? '虚拟内存' : '系统内存',
                icon: MemoryStick,
                value: unit(data?.memory),
                detail: `${virtual ? 'Guest' : '系统'} 可用 ${unit(data?.memoryAvailable)}`,
              },
              {
                title: virtual ? '虚拟磁盘' : '系统磁盘',
                icon: HardDrive,
                value: unit(data?.disk),
                detail: `${virtual ? 'Guest' : '系统'} 可用 ${unit(data?.diskAvailable)}`,
              },
            ].map(({ title, icon: Icon, value, detail }) => (
              <div key={title}>
                <Icon />
                <span>{title}</span>
                <strong>{value}</strong>
                <small>{detail}</small>
              </div>
            ))}
          </div>
        </WorkspacePanel>
      </div>
      <WorkspacePanel
        className={`${styles.panel} ${styles.validation}`}
        role="region"
        aria-label="环境校验"
      >
        <header>
          <PanelTitle>
            <ShieldCheck />
            环境校验
          </PanelTitle>
          <span role={validationIssue ? 'alert' : undefined}>
            {validationIssue ??
              `当前正式运行环境 · 最近复验 ${data ? formatTime(data.at) : '尚未完成'}`}
          </span>
          <Button
            variant="ghost"
            size="icon-sm"
            className={styles.refresh}
            aria-label="重新检测运行环境"
            title="重新检测"
            disabled={busy}
            onClick={() => refresh()}
          >
            <RefreshCw size={19} />
          </Button>
        </header>
        <div className={styles.checks}>
          {checks.map(({ id, title, icon: Icon }) => {
            const check = Array.isArray(data?.checks)
              ? data.checks.find((item) => item.id === id)
              : undefined;
            return (
              <CheckRow
                key={id}
                icon={Icon}
                label={title}
                value={
                  loading
                    ? '正在读取当前环境…'
                    : (check?.value ?? '当前状态待检测')
                }
                status={loading ? 'scanning' : (check?.status ?? 'unknown')}
                statusLabel={check?.label ?? '待检测'}
              />
            );
          })}
          <CheckRow
            icon={ShieldCheck}
            label="正式基线"
            status="satisfied"
            statusLabel="已确认"
            value={
              <>
                v{record.baselineVersion ?? 1}.0 ·{' '}
                {new Date(
                  /^\d+$/.test(record.confirmedAt)
                    ? Number(record.confirmedAt) * 1000
                    : record.confirmedAt,
                ).toLocaleString('zh-CN', { hour12: false })}{' '}
                确认
              </>
            }
          />
        </div>
      </WorkspacePanel>
      {switching && (
        <ReconfigureDialog
          virtual={virtual}
          service={service}
          onClose={() => setSwitching(false)}
          onReady={onReconfigure}
        />
      )}
    </div>
  );
}
