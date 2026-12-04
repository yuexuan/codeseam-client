import { toast } from '../../components/ui/toast';
import { Checkbox } from '../../components/ui/Checkbox';
import { WizardHeader } from '../../components/layout/WizardHeader';
import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowRight,
  CircleAlert,
  Database,
  Globe,
  Info,
  Layers,
  Monitor,
  RefreshCw,
  Search,
  ShieldCheck,
  SquareTerminal,
  Circle,
  Undo2,
  CircleCheck,
} from 'lucide-react';
import { Surface } from '../../components/ui/Surface';
import { Button } from '../../components/ui/Button';
import { BackButton } from '../../components/layout/BackButton';
import { WizardActions } from '../../components/layout/WizardActions';
import type { ClaudeService, CleanupAction } from '../../services/claude';
import styles from './ClaudePage.module.css';
export function ClaudePage({
  service,
  virtualRuntime,
  onBack,
  onContinue,
}: {
  service: ClaudeService;
  virtualRuntime: boolean;
  onBack: () => void;
  onContinue: () => void;
}) {
  const target = virtualRuntime ? 'Guest 虚拟机' : '本机';
  const client = useQueryClient();
  const [excluded, setExcluded] = useState<string[]>([]);
  const report = useQuery({
    queryKey: ['claude', virtualRuntime],
    staleTime: 0,
    queryFn: () => service.run('scan'),
  });
  const data = report.isError ? undefined : report.data;
  const selected =
    data?.items.filter((item) => !excluded.includes(item.id)) ?? [];
  const operation = useMutation({
    mutationFn: (action: CleanupAction) =>
      service.run(
        action,
        selected.map((item) => item.id),
      ),
    onSuccess: (data, action) => {
      client.setQueryData(['claude', virtualRuntime], data);
      toast.success(
        action === 'restore'
          ? '原配置已恢复并复验。'
          : '备份已校验，所选配置已清理并复验。',
      );
    },
    onError: () => {
      void report.refetch();
    },
  });
  const busy = operation.isPending;
  const scanning = report.isFetching;
  function operationStatus() {
    if (busy)
      return operation.variables === 'restore'
        ? '正在恢复原配置并复验，请稍候…'
        : '正在备份、校验、清理并复验，请稍候…';
    if (scanning) return '正在扫描…';
    if (report.isError) return '扫描失败，请重新扫描';
    return operation.isSuccess ? '复验完成' : '扫描完成，可选择清理或直接跳过';
  }
  function continueLabel() {
    if (scanning) return '正在扫描，请稍候';
    if (busy) return '处理中，请稍候';
    return data?.items.length ? '跳过并下一步' : '下一步';
  }
  useEffect(() => {
    data?.warnings?.forEach(toast.info);
  }, [data?.warnings, report.dataUpdatedAt]);
  return (
    <div className={styles.page}>
      <WizardHeader
        title="Claude 配置清理"
        description={`在所选运行环境（${target}）中扫描、备份和清理 Claude 配置。`}
      />
      <div className={styles.columns}>
        <Surface className={styles.main}>
          <div className={styles.title}>
            <h2>
              <Layers />
              发现的旧配置
            </h2>
            <Button
              disabled={busy || scanning}
              onClick={() => {
                operation.reset();
                void report.refetch();
              }}
            >
              <RefreshCw size={20} />
              重新扫描
            </Button>
          </div>
          <p className={styles.count}>
            {report.isError ? (
              <span role="alert">{report.error.message}</span>
            ) : scanning ? (
              `正在扫描${target} Claude 配置…`
            ) : (
              <>
                检测到 <strong>{data?.items.length ?? 0}</strong> 项待处理配置
              </>
            )}
          </p>
          <div className={styles.items}>
            {data?.items.map((item) => {
              const Icon = item.id === 'desktop' ? Monitor : SquareTerminal;
              return (
                <label className={styles.row} key={item.id}>
                  <Checkbox
                    checked={!excluded.includes(item.id)}
                    disabled={busy || scanning}
                    onChange={(event) =>
                      setExcluded(
                        event.target.checked
                          ? excluded.filter((id) => id !== item.id)
                          : [...excluded, item.id],
                      )
                    }
                  />
                  <span className={styles.appIcon}>
                    <Icon />
                  </span>
                  <span className={styles.description}>
                    <strong>{item.label}</strong>
                    <span>{item.detail}</span>
                  </span>
                  <span className={styles.pending}>
                    <CircleAlert size={22} />
                    待清理
                  </span>
                </label>
              );
            })}
            {!scanning && data?.items.length === 0 && (
              <p className={styles.empty}>
                <CircleCheck />
                未发现需要清理的配置，可以直接下一步。
              </p>
            )}
          </div>
          <div className={styles.bottom}>
            <p>
              <Info size={20} />
              仅处理已选中的连接配置，不卸载应用，不删除项目与历史数据。
            </p>
            <Button
              variant="primary"
              size="lg"
              disabled={busy || scanning || !selected.length}
              onClick={() => operation.mutate('clean')}
            >
              <Database size={24} />
              {busy ? '正在处理…' : `备份并清理 ${selected.length} 项`}
            </Button>
          </div>
        </Surface>
        <div className={styles.right}>
          <Surface className={styles.panel}>
            <h2>
              <Search />
              扫描摘要
            </h2>
            <p>{data ? '已扫描 2 款应用' : '等待应用检测结果'}</p>
            {[
              ['Claude Code', data?.codeInstalled, SquareTerminal],
              ['Claude Desktop', data?.desktopInstalled, Monitor],
            ].map(([name, installed, Icon]) => {
              const AppIcon = Icon as typeof SquareTerminal;
              return (
                <div className={styles.summaryRow} key={String(name)}>
                  <AppIcon />
                  <strong>{String(name)}</strong>
                  <span>
                    {scanning
                      ? '检测中'
                      : !data
                        ? '未知'
                        : installed
                          ? '已安装'
                          : '未检测到安装'}
                  </span>
                </div>
              );
            })}
            <div className={styles.summaryRow}>
              <Globe />
              <span>Claude Web 将在专用浏览器中准备</span>
            </div>
          </Surface>
          <Surface className={styles.panel}>
            <h2>
              <ShieldCheck />
              清理保护
            </h2>
            <dl>
              {[
                ['备份方式', '本地加密备份'],
                ['删除规则', '备份校验后执行'],
                ['用户数据', '项目与历史保留'],
                ['恢复方式', '支持还原'],
              ].map(([label, value]) => (
                <div key={label}>
                  <dt>{label}</dt>
                  <dd>{value}</dd>
                </div>
              ))}
            </dl>
            <p className={styles.progress} role="status">
              {operationStatus()}
            </p>
            <ol className={styles.stages} aria-label="清理流程">
              {['扫描', '备份', '校验', '清理', '复验'].map((label, index) => {
                const done =
                  index === 0
                    ? !!data
                    : operation.isSuccess && operation.variables === 'clean';
                const Icon = done ? CircleCheck : Circle;
                return (
                  <li key={label} className={done ? styles.done : ''}>
                    <Icon size={23} />
                    {label}
                  </li>
                );
              })}
            </ol>
            {data?.canRestore && (
              <>
                <Button
                  disabled={busy || scanning}
                  onClick={() => operation.mutate('restore')}
                >
                  <Undo2 size={20} />
                  恢复清理前配置
                </Button>
                <p className={styles.hint}>
                  备份跨重启保留。配置发生变化时将停止恢复，避免覆盖新设置。
                </p>
              </>
            )}
          </Surface>
        </div>
      </div>
      <WizardActions>
        <BackButton disabled={busy || scanning} onClick={onBack} />
        <div className={styles.actions}>
          {!!data?.items.length && <span>可保留现有配置并跳过</span>}
          <Button
            variant="primary"
            size="lg"
            disabled={busy || scanning || !data || report.isError}
            onClick={onContinue}
          >
            {continueLabel()}
            <ArrowRight size={23} />
          </Button>
        </div>
      </WizardActions>
    </div>
  );
}
