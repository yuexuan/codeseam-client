import { Select } from '../../components/ui/Select';
import { PanelTitle } from '../../components/layout/PanelTitle';
import { RuntimeIdentity } from '../../components/business/RuntimeIdentity';
import { useState } from 'react';
import {
  countryAdviceKey,
  countryChangeAdvice,
} from '../../services/nodes/model';
import { useInfiniteQuery } from '@tanstack/react-query';
import {
  Activity,
  ArrowRight,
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
import { DetailDialog } from '../../components/ui/DetailDialog';
import { Button } from '../../components/ui/Button';
import { formatTime, type WorkbenchRecord } from '../../services/workbench';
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
  setDetail,
}: {
  model: WorkbenchModel;
  detail: string;
  setDetail: (value: string) => void;
}) {
  const [menu, setMenu] = useState('');
  const {
    record,
    refresh,
    open,
    p,
    observation,
    current,
    exitIp,
    nodeName,
    same,
    processes,
    counts,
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
  const observedCountry = record.virtualRuntime
    ? observation?.environment?.online && observation.environment.exitIp
      ? observation.environment.exitCountryCode
      : null
    : current?.checks.some(
          (check) => check.id === 'exit' && check.status === 'satisfied',
        )
      ? current.node.countryCode
      : null;
  const baselineCountry =
    record.nodeCountry?.code ?? record.runtime?.node.countryCode;
  const advice =
    countryChangeAdvice(baselineCountry, observedCountry) ??
    countryChangeAdvice(record.previousBaseline?.countryCode, baselineCountry);
  const adviceKey = advice ? countryAdviceKey(record, advice) : '';
  const [dismissed, setDismissed] = useState('');
  const versionChanged = guardian?.error?.includes('浏览器版本已变化') ?? false;
  return (
    <>
      <WorkspaceHeader title="工作台">
        <RuntimeIdentity
          runtime={p.runtime}
          node={nodeName ?? '待检测'}
          exitIp={exitIp ?? '当前出口待检测'}
          onRuntime={() => setDetail('运行环境')}
          onNode={() => setDetail('节点与代理')}
        />
      </WorkspaceHeader>
      <WorkspacePanel className={styles.statusBar}>
        <div>
          <Monitor size={36} />
          <strong>{environmentTitle}</strong>
          <span>{same ? '环境与正式基线一致' : '请核对当前环境与基线'}</span>
          <button
            className={styles.iconButton}
            title="环境详情"
            aria-label="环境详情"
            onClick={() => setDetail('环境详情')}
          >
            <Layers />
          </button>
        </div>
        <div>
          <ShieldCheck size={39} />
          <strong>{guardianTitle}</strong>
          <span>
            {guardian?.error ||
              guardian?.limitation ||
              (canLaunch ? '持续监控运行环境' : '等待当前运行环境的检测结果')}
          </span>
          <button
            className={styles.iconButton}
            title="重新检测"
            aria-label="重新检测"
            disabled={refresh.isPending || open.isPending}
            onClick={() => refresh.mutate()}
          >
            <RefreshCw className={refresh.isPending ? styles.spinning : ''} />
          </button>
        </div>
      </WorkspacePanel>
      <WorkspacePanel className={styles.apps}>
        <PanelTitle className={styles.sectionTitle}>Claude 应用</PanelTitle>
        <div className={styles.appGrid}>
          {apps.map(({ id, name, image }) => {
            const app = processes?.[id];
            const running = !!app?.count;
            const repair = id === 'web' && guardian?.state === 'locked';
            const stop = id !== 'web' && running;
            const known = app?.installed != null;
            const pending =
              control.isPending || open.isPending || recover.isPending;
            let label = '待检测';
            if (repair) label = '复验';
            else if (stop) label = '停止';
            else if (id === 'web') label = '打开';
            else if (known) label = app.installed ? '启动' : '去安装';
            function activate() {
              if (repair) setDetail('恢复 Guardian');
              else if (id === 'web' || (!stop && !app?.installed))
                open.mutate(id);
              else control.mutate({ app: id, action: stop ? 'stop' : 'start' });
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
                <div className={styles.actionWrap}>
                  <div
                    className={`${styles.split} ${id === 'web' ? styles.primary : ''}`}
                  >
                    <button
                      disabled={
                        pending || (!repair && !stop && (!known || !canLaunch))
                      }
                      onClick={activate}
                    >
                      {(control.isPending && control.variables.app === id) ||
                      (open.isPending && open.variables === id)
                        ? '处理中…'
                        : label}
                    </button>
                    <button
                      aria-label={`${name} 更多操作`}
                      aria-expanded={menu === id}
                      onClick={() => setMenu(menu === id ? '' : id)}
                    >
                      <ChevronDown size={17} />
                    </button>
                  </div>
                  {menu === id && (
                    <div className={styles.menu}>
                      <button
                        onClick={() => {
                          setDetail(name);
                          setMenu('');
                        }}
                      >
                        查看详情
                      </button>
                      <button
                        disabled={refresh.isPending}
                        onClick={() => {
                          refresh.mutate();
                          setMenu('');
                        }}
                      >
                        重新检测
                      </button>
                      {id === 'web' && running && (
                        <button
                          disabled={pending}
                          onClick={() => {
                            control.mutate({ app: 'web', action: 'stop' });
                            setMenu('');
                          }}
                        >
                          停止专用浏览器
                        </button>
                      )}
                      {id === 'web' && (
                        <button
                          onClick={() => {
                            setDetail('专用浏览器');
                            setMenu('');
                          }}
                        >
                          浏览器环境
                        </button>
                      )}
                    </div>
                  )}
                </div>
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
              { label: '运行中实例', count: counts },
              {
                label: '已受守护',
                count: processes
                  ? Object.values(processes).reduce(
                      (sum, app) =>
                        sum +
                        (canLaunch && app.protection === 'covered'
                          ? app.count
                          : 0),
                      0,
                    )
                  : null,
              },
              {
                label: '待验证',
                count: processes
                  ? Object.values(processes).reduce(
                      (sum, app) => sum + (!app.protection ? app.count : 0),
                      0,
                    )
                  : null,
              },
              {
                label: '未覆盖',
                count: processes
                  ? Object.values(processes).reduce(
                      (sum, app) =>
                        sum + (app.protection === 'uncovered' ? app.count : 0),
                      0,
                    )
                  : null,
              },
            ].map(({ label, count }) => (
              <div key={label}>
                <span>{label}</span>
                <strong>{count ?? '—'}</strong>
              </div>
            ))}
          </div>
          <div className={styles.processRows}>
            {[apps[1], apps[0], apps[2]].map(({ id, name, image }) => (
              <button key={id} onClick={() => setDetail(`${name} · 进程详情`)}>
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
              onClick={() => setDetail('恢复 Guardian')}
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
          <Button onClick={() => setDetail('全部守护记录')}>
            查看全部守护记录
            <ChevronRight size={20} />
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
        <DetailDialog title={detail} onClose={() => setDetail('')}>
          {detail === '恢复 Guardian' ? (
            <>
              <p>{guardian?.error}</p>
              {versionChanged && (
                <p>
                  请保存并关闭当前环境的受管应用。将使用现有 Profile
                  验证浏览器，确认节点、出口、时区和语言与原基线一致后，记录通过验证的新版本。
                </p>
              )}
              <p>
                请先核对原节点和时区。复验会恢复受管网卡配置；Virtual
                模式还会将虚拟机主网卡的 DNS 恢复为基线值。检查通过后解除锁定。
              </p>
              <p>如果复验失败，可以在「运行环境」中重新配置。</p>
              <Button
                disabled={recover.isPending}
                onClick={() => {
                  recover.mutate(versionChanged);
                  setDetail('');
                }}
              >
                {versionChanged
                  ? '核对并验证新版浏览器'
                  : '已核对账号，按原基线复验'}
              </Button>
            </>
          ) : detail === '全部守护记录' ? (
            <EventHistory events={record.events} load={model.history} />
          ) : detail.startsWith('Claude Code') ||
            detail.startsWith('Claude Desktop') ? (
            <>
              <p>
                {detail.startsWith('Claude Code')
                  ? state('code')
                  : state('desktop')}{' '}
                · 当前正式 Runtime：{p.runtime}
              </p>
              <p>
                {guardian?.error ||
                  guardian?.limitation ||
                  'Guardian 持续发现当前 Runtime 中的 Claude 进程，逐个核对必要子进程的网络规则。'}
              </p>
              {(
                processes?.[
                  detail.startsWith('Claude Code') ? 'code' : 'desktop'
                ].instances ?? []
              ).map((instance) => (
                <p key={instance.id}>
                  PID {instance.id} · 来源 {instance.source} ·{' '}
                  {instance.covered && canLaunch ? '已受守护' : '未覆盖'} ·
                  最近观测 {formatTime(instance.observedAt)}
                </p>
              ))}
              <p>
                {record.virtualRuntime
                  ? '此处检测绑定虚拟机内的桌面用户。'
                  : '此处检测本机当前 Windows 用户。'}
                安装完成后可重新检测。
              </p>
              <Button
                disabled={open.isPending}
                onClick={() =>
                  open.mutate(
                    detail.startsWith('Claude Code') ? 'code' : 'desktop',
                  )
                }
              >
                打开官方安装入口
                <ArrowRight size={18} />
              </Button>
              <p>将使用当前 Runtime 的专用浏览器，不会自动下载或安装应用。</p>
            </>
          ) : (
            <>
              <dl className={styles.details}>
                <div>
                  <dt>当前 Runtime</dt>
                  <dd>{p.runtime} · 唯一正式运行环境</dd>
                </div>
                <div>
                  <dt>账号别名</dt>
                  <dd>{record.alias || '未填写'}</dd>
                </div>
                <div>
                  <dt>服务地区</dt>
                  <dd>{record.region || '未填写'}（用户声明，未经资格验证）</dd>
                </div>
                <div>
                  <dt>最近确认</dt>
                  <dd>
                    {formatTime(record.confirmedAt)} · 基线 v{record.schema}
                  </dd>
                </div>
                <div>
                  <dt>已确认节点</dt>
                  <dd>
                    {p.nodeName} · {p.verification?.exitIp || '未知'}
                  </dd>
                </div>
                <div>
                  <dt>当前出口</dt>
                  <dd>{exitIp || '尚未取得有效观测'}</dd>
                </div>
                <div>
                  <dt>专用 Profile</dt>
                  <dd>
                    {p.profileName} · {p.browserName} {p.version}
                  </dd>
                </div>
                <div>
                  <dt>初始化时区 / 语言</dt>
                  <dd>
                    {p.verification?.observed.timezone} /{' '}
                    {p.verification?.observed.language}
                  </dd>
                </div>
                {Object.entries(p.verification?.network ?? {}).map(
                  ([key, value]) => (
                    <div key={key}>
                      <dt>{key.toUpperCase()}（初始化）</dt>
                      <dd>{value}</dd>
                    </div>
                  ),
                )}
              </dl>
              <p>
                正式基线不会被巡检自动覆盖。
                {guardian?.error || guardian?.limitation || guardianTitle}
              </p>
              {observation?.error && (
                <p role="alert" className={styles.error}>
                  {observation.error}
                </p>
              )}
              {current?.checks.map((check) => (
                <p key={check.id}>
                  <strong>{check.label}：</strong>
                  {check.value} ·{' '}
                  {check.status === 'satisfied'
                    ? '本次检测通过'
                    : '待处理 / 无法确认'}
                </p>
              ))}
              {detail.startsWith('Claude Web') && (
                <>
                  {(processes?.web.instances ?? []).map((instance) => (
                    <p key={instance.id}>
                      PID {instance.id} · 来源 {instance.source} ·{' '}
                      {instance.covered && canLaunch ? '已受守护' : '未覆盖'} ·
                      最近观测 {formatTime(instance.observedAt)}
                    </p>
                  ))}
                  <Button
                    onClick={() => open.mutate('web')}
                    disabled={open.isPending}
                  >
                    打开 Claude Web
                  </Button>
                </>
              )}
            </>
          )}
        </DetailDialog>
      )}
    </>
  );
}
function EventHistory({
  events,
  load,
}: {
  events: WorkbenchRecord['events'];
  load: (
    cursor?: string,
  ) => Promise<{ events: WorkbenchRecord['events']; cursor: string | null }>;
}) {
  const [level, setLevel] = useState('all');
  const [day, setDay] = useState('');
  const [object, setObject] = useState('all');
  const history = useInfiniteQuery({
    queryKey: ['guardian-history'],
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam }) => load(pageParam),
    getNextPageParam: (last) => last.cursor ?? undefined,
    staleTime: 0,
  });
  const archived = history.data?.pages.flatMap((page) => page.events) ?? [];
  const entries = archived.length
    ? [...events.slice(-7).reverse(), ...archived]
    : events.slice().reverse();
  const unique = [
    ...new Map(
      entries.map((event) => [
        event.id ?? `${event.at}-${event.message}`,
        event,
      ]),
    ).values(),
  ];
  return (
    <>
      <label className={styles.filter}>
        事件等级
        <Select value={level} onChange={(e) => setLevel(e.target.value)}>
          <option value="all">全部</option>
          <option value="warning">提醒</option>
          <option value="success">成功</option>
          <option value="info">信息</option>
        </Select>
      </label>
      <label className={styles.filter}>
        日期{' '}
        <input
          type="date"
          value={day}
          onChange={(event) => setDay(event.target.value)}
        />
      </label>
      <label className={styles.filter}>
        对象{' '}
        <Select
          value={object}
          onChange={(event) => setObject(event.target.value)}
        >
          <option value="all">全部</option>
          <option value="runtime">运行环境</option>
          <option value="process">应用进程</option>
        </Select>
      </label>
      <ol className={styles.history}>
        {unique
          .filter((event) => level === 'all' || event.level === level)
          .filter((event) => object === 'all' || event.object === object)
          .filter(
            (event) =>
              !day ||
              new Date(
                /^\d+$/.test(event.at) ? Number(event.at) * 1000 : event.at,
              ).toLocaleDateString('sv-SE') === day,
          )
          .map((event, index) => (
            <li key={index}>
              <time>{formatTime(event.at)}</time>
              <span>{event.message}</span>
              {event.id && (
                <details>
                  <summary>查看处置证据</summary>
                  <p>
                    事件 {event.id} · 对象 {event.object} · 动作 {event.action}
                  </p>
                  <pre>
                    {JSON.stringify(
                      { before: event.before, after: event.after },
                      null,
                      2,
                    )}
                  </pre>
                </details>
              )}
            </li>
          ))}
      </ol>
      {history.hasNextPage && (
        <Button
          disabled={history.isFetchingNextPage}
          onClick={() => void history.fetchNextPage()}
        >
          {history.isFetchingNextPage ? '正在读取…' : '加载更早记录'}
        </Button>
      )}
    </>
  );
}
