import { toast } from '../../components/ui/toast';
import { WizardHeader } from '../../components/layout/WizardHeader';
import { CheckRow } from '../../components/business/CheckRow';
import { WizardActions } from '../../components/layout/WizardActions';
import { Select } from '../../components/ui/Select';
import { Radio } from '../../components/ui/Radio';
import { BackButton } from '../../components/layout/BackButton';
import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Layers,
  Monitor,
  Clock,
  Languages,
  Globe,
  RefreshCw,
  Shield,
  Network,
  Settings,
  Pencil,
  ArrowRight,
  Info,
} from 'lucide-react';
import type { RuntimeService } from '../../services/runtime';
import type { Check, RuntimeSetting } from '../../bindings/commands';
import { Button } from '../../components/ui/Button';
import { ConfirmDialog } from '../../components/ui/ConfirmDialog';
import { Surface } from '../../components/ui/Surface';
import styles from './RuntimePage.module.css';
import { HyperVPage } from './HyperVPage';
import { VirtualPage } from './VirtualPage';

const icons = {
  exit: Network,
  timezone: Clock,
  language: Languages,
  culture: Globe,
  time_sync: RefreshCw,
  dns: Shield,
  ipv6: Network,
  udp: Monitor,
  host_proxy: Network,
};
const settings: {
  id: RuntimeSetting;
  label: string;
  check: string;
  actionLabel: string;
}[] = [
  {
    id: 'timezone',
    label: '时区设置',
    check: 'timezone',
    actionLabel: '一键设置',
  },
  { id: 'language', label: '系统语言', check: 'language', actionLabel: '修改' },
  { id: 'dns', label: 'DNS 配置', check: 'dns', actionLabel: '一键设置' },
  { id: 'ipv6', label: 'IPv6 设置', check: 'ipv6', actionLabel: '全部关闭' },
  {
    id: 'time_sync',
    label: '时间同步',
    check: 'time_sync',
    actionLabel: '一键开启',
  },
];
function checkStatusLabel({ status, id }: Check) {
  if (status === 'satisfied') return '匹配';
  if (status === 'optional')
    return id === 'culture' || id === 'host_proxy' ? '已读取' : '后续检测';
  if (status !== 'pending') return '待检测';
  if (id === 'host_proxy') return '隧道已启用';
  return id === 'timezone' || id === 'exit' ? '不一致' : '待处理';
}
function migrationBrowserLabel(browser: {
  pending: boolean;
  error?: string;
  installed: boolean;
}) {
  if (browser.pending) return '正在检测';
  if (browser.error) return '读取失败';
  return browser.installed ? '可用' : '请安装或重新检测';
}
export function RuntimePage({
  service,
  onBack,
  onContinue,
  onVirtualChange,
  initialMode,
  onBusyChange,
  migration = false,
  migrationBrowser,
  migrationNodeId,
}: {
  service: RuntimeService;
  onBack: () => void;
  onContinue: () => void;
  onVirtualChange: (virtual: boolean) => void;
  initialMode?: 'native' | 'virtual';
  onBusyChange?: (busy: boolean) => void;
  migration?: boolean;
  migrationNodeId?: string;
  migrationBrowser?: {
    name: string;
    installed: boolean;
    pending: boolean;
    error?: string;
    refresh: () => void;
  };
}) {
  function settingsNotice() {
    if (tunnelActive)
      return '当前路由经过 VPN/TUN。若需调整 DNS 或 IPv6，请先暂停隧道并重新检测，以免改动代理网卡。';
    if (settingsOpened) return '语言修改完成后请重新检测。';
    return migration
      ? '设置调整会影响当前 Windows 环境。确认应用后将自动复验。'
      : '一键应用所选设置，需要时请求管理员授权，完成后自动复查。DNS 作用于已连接网卡；检测匹配后自动解锁继续。';
  }
  const client = useQueryClient();
  const [dns, setDns] = useState('cloudflare');
  const [phase, setPhase] = useState<
    'choose' | 'native' | 'compatibility' | 'virtual'
  >(
    initialMode === 'native'
      ? 'native'
      : initialMode === 'virtual'
        ? 'virtual'
        : 'choose',
  );
  const [mode, setMode] = useState(initialMode ?? 'native');
  const [settingsOpened, setSettingsOpened] = useState(false);
  const [settingConfirmation, setSettingConfirmation] =
    useState<RuntimeSetting>();
  const reportKey = migration
    ? ['runtime', 'migration', migrationNodeId]
    : ['runtime'];
  const report = useQuery({
    queryKey: reportKey,
    refetchOnMount: 'always',
    queryFn: () => service.read(),
    gcTime: 0,
    enabled: phase === 'choose' || phase === 'native',
  });
  const confirmation = useMutation({
    mutationFn: () => {
      if (!report.data) throw new Error('请先完成环境检测');
      return service.confirm(report.data.revision);
    },
    onSuccess: onContinue,
    onError: () => {
      void report.refetch();
    },
  });
  const opening = useMutation({
    mutationFn: (setting: RuntimeSetting) => service.openSetting(setting),
    onSuccess: () => {
      setSettingsOpened(true);
    },
  });
  const applying = useMutation({
    mutationFn: (setting: RuntimeSetting) => {
      if (!report.data) throw new Error('请先完成检测');
      return service.applySetting(
        setting,
        report.data.revision,
        setting === 'timezone'
          ? targetTimezone
          : setting === 'dns'
            ? dns
            : undefined,
      );
    },
    onMutate: () => {
      opening.reset();
      confirmation.reset();
    },
    onSuccess: (updated, setting) => {
      setSettingConfirmation(undefined);
      client.setQueryData(reportKey, updated);
      setSettingsOpened(false);
      toast.success(
        setting === 'ipv6'
          ? '已关闭全部可配置网卡的 IPv6；系统级配置将在重启后完全生效。'
          : '设置已应用，并已重新读取本机环境。',
      );
    },
    onError: () => {
      void report.refetch();
    },
  });
  const data = report.data;
  const tunnelActive = data?.checks.some(
    (check) => check.id === 'host_proxy' && check.status === 'pending',
  );
  const targetTimezone = data?.targetTimezone ?? '';
  const busy =
    report.isFetching ||
    confirmation.isPending ||
    opening.isPending ||
    applying.isPending;
  const refresh = () => {
    confirmation.reset();
    opening.reset();
    applying.reset();
    migrationBrowser?.refresh();
    void report.refetch().then((result) => {
      if (result.isSuccess) setSettingsOpened(false);
    });
  };
  if (phase === 'compatibility')
    return (
      <HyperVPage
        service={service}
        onBack={() => {
          if (initialMode) onBack();
          else {
            setPhase('choose');
            onVirtualChange(false);
          }
        }}
        onContinue={() => setPhase('virtual')}
      />
    );
  if (phase === 'virtual')
    return (
      <VirtualPage
        service={service}
        onBusyChange={onBusyChange}
        onBack={() => (initialMode ? onBack() : setPhase('compatibility'))}
        onContinue={onContinue}
      />
    );
  return (
    <div
      className={`${styles.page} ${phase === 'native' ? styles.native : ''}`}
    >
      <WizardHeader
        title={
          migration
            ? '准备本机'
            : phase === 'choose'
              ? '运行环境'
              : '运行环境 · 本机运行'
        }
        description={
          migration
            ? '检查当前 Windows 用户环境。需要调整的设置，由你确认后应用。'
            : phase === 'choose'
              ? '根据已选出口，检查系统环境并选择运行方式。'
              : '自动检测本机系统是否与当前节点匹配，全部达标后即可继续。'
        }
      >
        <div className={styles.node}>
          当前节点：
          <strong>
            {data?.node.name ?? (report.isError ? '未取得检测结果' : '读取中')}
          </strong>
          <br />
          <span>
            {data?.node.exitIp ?? '出口待读取'} ·{' '}
            {data?.node.region ?? '地区未知'} · 目标时区：
            {data?.targetTimezone ?? '待检测'}
          </span>
        </div>
      </WizardHeader>
      <div className={styles.columns}>
        <Surface className={styles.panel}>
          <div className={styles.panelTitle}>
            <h2>
              <Layers />
              {phase === 'choose' ? '系统环境检查' : '环境检测结果'}
            </h2>
            <Button aria-label="重新检测" disabled={busy} onClick={refresh}>
              <RefreshCw size={20} />
              {phase === 'native' && '重新检测'}
            </Button>
          </div>
          {report.isError && (
            <p role="alert" className={styles.error}>
              本机检测失败：{report.error.message}。可重新检测。
            </p>
          )}
          {migrationBrowser?.error && (
            <p role="alert" className={styles.error}>
              专用浏览器检测失败：{migrationBrowser.error}
            </p>
          )}
          {report.isFetching && <p role="status">正在读取本机环境…</p>}
          <div>
            {migrationBrowser && (
              <CheckRow
                icon={Monitor}
                label="专用浏览器"
                value={migrationBrowser.name}
                status={
                  migrationBrowser.pending
                    ? 'scanning'
                    : migrationBrowser.installed
                      ? 'satisfied'
                      : 'pending'
                }
                statusLabel={migrationBrowserLabel(migrationBrowser)}
              />
            )}
            {data?.checks.map((check) => {
              const Icon = icons[check.id as keyof typeof icons] ?? Info;
              return (
                <CheckRow
                  key={check.id}
                  title={`${check.detail}\n来源：${check.source}`}
                  icon={Icon}
                  label={check.label}
                  value={
                    check.id === 'host_proxy' ||
                    (check.blocking && check.detail) ? (
                      <>
                        {check.value}
                        <small className={styles.checkDetail}>
                          {check.detail}
                        </small>
                      </>
                    ) : (
                      check.value
                    )
                  }
                  status={report.isFetching ? 'scanning' : check.status}
                  statusLabel={checkStatusLabel(check)}
                />
              );
            })}
          </div>
          {data && (
            <p className={styles.caption}>
              观测时间：
              {new Date(Number(data.observedAt) * 1000).toLocaleString()}
              。检测结果自动决定是否可以继续。
            </p>
          )}
        </Surface>
        <div className={styles.right}>
          {phase === 'choose' ? (
            <Surface className={styles.panel}>
              <h2>
                <Monitor />
                选择运行方式
              </h2>
              <fieldset className={styles.choices}>
                <legend className={styles.srOnly}>运行方式</legend>
                <label
                  className={
                    mode === 'native' ? styles.selected : styles.choice
                  }
                >
                  <Radio
                    name="runtime"
                    value="native"
                    checked={mode === 'native'}
                    onChange={() => setMode('native')}
                  />
                  <Monitor size={39} />
                  <div>
                    <h3>本机运行</h3>
                    <p>在当前 Windows 环境中运行</p>
                    <p className={styles.warning}>
                      下一步可一键设置时区、DNS 和 IPv6
                    </p>
                    <small>
                      按当前节点目标自动判断匹配，需要时由 Windows
                      请求管理员授权。
                    </small>
                  </div>
                </label>
                <label
                  className={
                    mode === 'virtual' ? styles.selected : styles.choice
                  }
                >
                  <Radio
                    name="runtime"
                    value="virtual"
                    checked={mode === 'virtual'}
                    onChange={() => setMode('virtual')}
                  />
                  <Monitor size={39} />
                  <div>
                    <h3>独立虚拟环境</h3>
                    <p>保留本机设置 · 在独立 Windows 环境中运行</p>
                    <small>下一步检查 Hyper-V 兼容性与准备条件。</small>
                  </div>
                </label>
              </fieldset>
            </Surface>
          ) : (
            <Surface className={styles.panel}>
              <h2>
                <Settings />
                本机运行设置
              </h2>
              <div>
                {settings.map((setting) => (
                  <div className={styles.setting} key={setting.id}>
                    <strong>{setting.label}</strong>
                    <div>
                      {setting.id === 'timezone' ? (
                        <span>{targetTimezone || '目标时区待检测'}</span>
                      ) : setting.id === 'dns' ? (
                        <Select
                          aria-label="DNS 方案"
                          value={dns}
                          disabled={busy}
                          onChange={(e) => setDns(e.target.value)}
                        >
                          <option value="cloudflare">
                            Cloudflare · 1.1.1.2 / 1.0.0.2
                          </option>
                          <option value="quad9">
                            Quad9 · 9.9.9.9 / 149.112.112.112
                          </option>
                        </Select>
                      ) : (
                        <span>
                          {data?.checks.find((c) => c.id === setting.check)
                            ?.value ?? '尚未读取'}
                        </span>
                      )}
                    </div>
                    <Button
                      disabled={
                        busy ||
                        !data ||
                        report.isError ||
                        (tunnelActive &&
                          (setting.id === 'dns' || setting.id === 'ipv6')) ||
                        (setting.id === 'timezone' && !targetTimezone)
                      }
                      onClick={() =>
                        setting.id === 'language'
                          ? opening.mutate(setting.id)
                          : migration
                            ? setSettingConfirmation(setting.id)
                            : applying.mutate(setting.id)
                      }
                    >
                      <Pencil size={18} />
                      {applying.isPending && applying.variables === setting.id
                        ? '正在应用…'
                        : setting.actionLabel}
                    </Button>
                  </div>
                ))}
              </div>
              <p className={styles.notice} role="status">
                <Info size={21} />
                {settingsNotice()}
              </p>
            </Surface>
          )}
        </div>
      </div>
      {settingConfirmation && (
        <ConfirmDialog
          title={`确认调整${settings.find((setting) => setting.id === settingConfirmation)?.label ?? '本机设置'}`}
          confirmLabel="应用并复验"
          pending={applying.isPending}
          onCancel={() => setSettingConfirmation(undefined)}
          onConfirm={() => applying.mutate(settingConfirmation)}
        >
          <p>
            当前值 ·{' '}
            {data?.checks.find((check) => check.id === settingConfirmation)
              ?.value ?? '待读取'}
          </p>
          <p>
            {
              {
                timezone: `目标值 · ${targetTimezone}。将改变 Windows 显示的本地时间。`,
                dns: `目标值 · ${dns === 'cloudflare' ? 'Cloudflare · 1.1.1.2 / 1.0.0.2' : 'Quad9 · 9.9.9.9 / 149.112.112.112'}。应用到已连接的网卡。`,
                ipv6: '目标值 · 关闭可配置网卡的 IPv6。可能需要重启 Windows。',
                time_sync: '目标值 · 开启 Windows Time 自动同步。',
                language: '',
              }[settingConfirmation]
            }
          </p>
        </ConfirmDialog>
      )}
      <WizardActions>
        <BackButton
          disabled={busy}
          onClick={() => {
            if (phase === 'native' && !initialMode) {
              setPhase('choose');
            } else onBack();
          }}
        />
        <Button
          variant="primary"
          size="lg"
          disabled={
            busy ||
            (phase === 'choose' && mode === 'virtual'
              ? false
              : report.isError ||
                !data ||
                (phase === 'native' &&
                  (!data.ready ||
                    settingsOpened ||
                    (!!migrationBrowser &&
                      (!migrationBrowser.installed ||
                        migrationBrowser.pending)))))
          }
          onClick={() => {
            if (phase === 'choose') {
              setPhase(mode === 'virtual' ? 'compatibility' : 'native');
              onVirtualChange(mode === 'virtual');
            } else confirmation.mutate();
          }}
        >
          {confirmation.isPending
            ? '复检中…'
            : phase === 'choose'
              ? '下一步'
              : '继续'}
          <ArrowRight size={23} />
        </Button>
      </WizardActions>
    </div>
  );
}
