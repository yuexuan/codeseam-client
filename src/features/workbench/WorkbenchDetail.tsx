import { useState } from 'react';
import { useInfiniteQuery } from '@tanstack/react-query';
import { ArrowRight } from 'lucide-react';
import { Select } from '../../components/ui/Select';
import { TextInput } from '../../components/ui/TextInput';
import { DetailDialog } from '../../components/ui/DetailDialog';
import { Button } from '../../components/ui/Button';
import { formatTime, type WorkbenchRecord } from '../../services/workbench';
import type { WorkbenchModel } from './useWorkbench';
import styles from './WorkbenchPage.module.css';

export type WorkbenchDetail =
  | { kind: 'recovery' | 'history' | 'environment' | 'node'; title: string }
  | { kind: 'app'; app: 'web' | 'code' | 'desktop'; title: string };

type DetailProps = {
  detail: WorkbenchDetail;
  model: WorkbenchModel;
  onClose: () => void;
};

export function WorkbenchDetailDialog(props: DetailProps) {
  return (
    <DetailDialog title={props.detail.title} onClose={props.onClose}>
      <DetailContent {...props} />
    </DetailDialog>
  );
}

function DetailContent({ detail, model, onClose }: DetailProps) {
  const {
    guardian,
    recover,
    record,
    p,
    state,
    processes,
    canLaunch,
    open,
    exitIp,
    guardianTitle,
    observation,
    current,
  } = model;
  const versionChanged = guardian?.error?.includes('浏览器版本已变化') ?? false;
  if (detail.kind === 'history')
    return <EventHistory events={record.events} load={model.history} />;
  if (detail.kind === 'recovery')
    return (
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
            onClose();
          }}
        >
          {versionChanged ? '核对并验证新版浏览器' : '已核对账号，按原基线复验'}
        </Button>
      </>
    );
  if (detail.kind === 'app' && detail.app !== 'web') {
    const app = detail.app;
    return (
      <>
        <p>
          {state(app)} · 当前正式 Runtime：{p.runtime}
        </p>
        <p>
          {guardian?.error ||
            guardian?.limitation ||
            'Guardian 持续发现当前 Runtime 中的 Claude 进程，逐个核对必要子进程的网络规则。'}
        </p>
        {(processes?.[app].instances ?? []).map((instance) => (
          <p key={instance.id}>
            PID {instance.id} · 来源 {instance.source} ·{' '}
            {instance.covered && canLaunch ? '已受守护' : '未覆盖'} · 最近观测{' '}
            {formatTime(instance.observedAt)}
          </p>
        ))}
        <p>
          {record.virtualRuntime
            ? '此处检测绑定虚拟机内的桌面用户。'
            : '此处检测本机当前 Windows 用户。'}
          安装完成后可重新检测。
        </p>
        <Button disabled={open.isPending} onClick={() => open.mutate(app)}>
          打开官方安装入口
          <ArrowRight size={18} />
        </Button>
        <p>将使用当前 Runtime 的专用浏览器，不会自动下载或安装应用。</p>
      </>
    );
  }
  return (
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
        {Object.entries(p.verification?.network ?? {}).map(([key, value]) => (
          <div key={key}>
            <dt>{key.toUpperCase()}（初始化）</dt>
            <dd>{value}</dd>
          </div>
        ))}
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
          {check.status === 'satisfied' ? '本次检测通过' : '待处理 / 无法确认'}
        </p>
      ))}
      {detail.kind === 'app' && detail.app === 'web' && (
        <>
          {(processes?.web.instances ?? []).map((instance) => (
            <p key={instance.id}>
              PID {instance.id} · 来源 {instance.source} ·{' '}
              {instance.covered && canLaunch ? '已受守护' : '未覆盖'} · 最近观测{' '}
              {formatTime(instance.observedAt)}
            </p>
          ))}
          <Button onClick={() => open.mutate('web')} disabled={open.isPending}>
            打开 Claude Web
          </Button>
        </>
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
        <Select
          size="sm"
          value={level}
          onChange={(e) => setLevel(e.target.value)}
        >
          <option value="all">全部</option>
          <option value="warning">提醒</option>
          <option value="success">成功</option>
          <option value="info">信息</option>
        </Select>
      </label>
      <label className={styles.filter}>
        日期{' '}
        <TextInput
          size="sm"
          type="date"
          value={day}
          onChange={(event) => setDay(event.target.value)}
        />
      </label>
      <label className={styles.filter}>
        对象{' '}
        <Select
          size="sm"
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
