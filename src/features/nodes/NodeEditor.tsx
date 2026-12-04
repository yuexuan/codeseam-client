import { toast } from '../../components/ui/toast';
import { ProxyFields } from './ProxyFields';
import { TabList } from '../../components/ui/TabList';
import { Dialog } from '../../components/ui/Dialog';
import { StatusLabel } from '../../components/business/StatusLabel';
import { Radio } from '../../components/ui/Radio';
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowDownWideNarrow,
  ArrowUpNarrowWide,
  ChevronDown,
  ChevronRight,
  Download,
  Gauge,
  Layers,
  List,
  LoaderCircle,
  SlidersHorizontal,
  Trash2,
  Wifi,
  X,
} from 'lucide-react';
import {
  nodeTestProgress,
  selectedNodeReadiness,
} from '../../services/nodes/model';
import type { NodeSummary } from '../../bindings/commands';
import {
  checkKernelRelease,
  type NodesService,
  type ProxyProtocol,
} from '../../services/nodes';
import { hasNewerVersion, nodeAvailability } from '../../services/nodes/model';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Surface } from '../../components/ui/Surface';
import { Textarea } from '../../components/ui/Textarea';
import styles from './NodeEditor.module.css';

function sortNodes(nodes: NodeSummary[], sort: 'default' | 'asc' | 'desc') {
  if (sort === 'default') return [...nodes];
  return [...nodes].sort((a, b) => {
    if (a.latency === null) return b.latency === null ? 0 : 1;
    if (b.latency === null) return -1;
    return sort === 'asc' ? a.latency - b.latency : b.latency - a.latency;
  });
}

const latencyLabels = new Map([
  ['testing', '测试中'],
  ['failed', '检测失败'],
  ['queued', '等待测速'],
  ['connected', '未知'],
  ['unknown', '未知'],
]);
export function NodeEditor({
  service,
  onStateChange,
  collapsibleImport = false,
  migrationCountry,
  preview = false,
}: {
  service: NodesService;
  collapsibleImport?: boolean;
  migrationCountry?: string | null;
  preview?: boolean;
  onStateChange?: (state: {
    ready: boolean;
    busy: boolean;
    reason: string;
  }) => void;
}) {
  const id = useId();
  const client = useQueryClient();
  const state = useQuery({
    queryKey: ['nodes'],
    queryFn: () => service.read(),
  });
  useEffect(() => {
    let disposed = false;
    let stop: (() => void) | undefined;
    void service
      .subscribe?.((snapshot) => client.setQueryData(['nodes'], snapshot))
      .then((unlisten) => {
        if (disposed) unlisten();
        else stop = unlisten;
      })
      .catch(() => {});
    return () => {
      disposed = true;
      stop?.();
    };
  }, [service, client]);
  const [tab, setTab] = useState<'clash' | 'general'>('clash');
  const [links, setLinks] = useState('');
  const [importOpen, setImportOpen] = useState(false);
  const [protocol, setProtocol] = useState<ProxyProtocol>('socks5');
  const [server, setServer] = useState('');
  const [port, setPort] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [removeId, setRemoveId] = useState<string | null>(null);
  const [sort, setSort] = useState<'default' | 'asc' | 'desc'>('default');
  const [testOrder, setTestOrder] = useState<string[]>([]);
  const listRef = useRef<HTMLDivElement>(null);
  const rows = useRef(new Map<string, HTMLDivElement>());
  const update = () => client.invalidateQueries({ queryKey: ['nodes'] });
  const importing = useMutation({
    mutationFn: async () => {
      if (tab === 'clash') return service.importLinks(links.trim());
      if (!server.trim()) throw new Error('请填写服务器地址');
      if (!/^\d+$/.test(port) || Number(port) < 1 || Number(port) > 65535)
        throw new Error('请填写 1–65535 之间的端口');
      return service.importProxy({
        protocol,
        server: server.trim(),
        port: Number(port),
        username,
        password,
      });
    },
    onSuccess: async (result) => {
      if (tab === 'clash') setLinks('');
      else {
        setServer('');
        setPort('');
        setUsername('');
        setPassword('');
      }
      toast.success(
        `新增 ${result.added} 个节点，跳过 ${result.duplicates} 个重复节点`,
      );
      await update();
      if (result.added > 0) startTesting((await service.read()).nodes);
    },
  });
  const selection = useMutation({
    mutationFn: (id: string) => service.select(id),
    onSuccess: update,
  });
  const removal = useMutation({
    mutationFn: (id: string) =>
      id === '*all*' ? service.clear() : service.remove(id),
    onSuccess: async () => {
      setRemoveId(null);
      toast.success('节点已删除');
      await update();
    },
  });
  const testing = useMutation({
    mutationFn: (ids: string[]) => service.test(ids),
    onSuccess: async () => {
      await update();
      const { selected, availability } = selectedNodeReadiness(
        client.getQueryData(['nodes']),
      );
      if (selected && !availability.selectable) toast.info(availability.reason);
      else toast.info('测速完成，节点状态已更新');
    },
    onError: update,
  });
  const editing =
    importing.isPending || selection.isPending || removal.isPending;
  const busy =
    importing.isPending ||
    selection.isPending ||
    removal.isPending ||
    testing.isPending;
  const data = state.data;
  const migration = migrationCountry !== undefined;
  const sameCountry = (node: NodeSummary) =>
    node.countryCode?.toLowerCase() === migrationCountry?.toLowerCase() &&
    !!migrationCountry;
  const release = useMutation({
    mutationFn: preview
      ? async () => ({ version: 'v1.19.35' })
      : checkKernelRelease,
  });
  const [upgrade, setUpgrade] = useState(false);
  const canCollapse = collapsibleImport && !!data?.nodes.length;
  const expanded = !canCollapse || importOpen;
  const DisclosureIcon = expanded ? ChevronDown : ChevronRight;
  const sortedNodes = useMemo(() => {
    const nodes = [...(data?.nodes ?? [])];
    if (testing.isPending) {
      const ranks = new Map(testOrder.map((id, index) => [id, index]));
      return nodes.sort(
        (a, b) => (ranks.get(a.id) ?? Infinity) - (ranks.get(b.id) ?? Infinity),
      );
    }
    return sortNodes(nodes, sort);
  }, [data?.nodes, sort, testing.isPending, testOrder]);
  function startTesting(nodes: NodeSummary[]) {
    const ids = sortNodes(nodes, sort)
      .filter((node) => !migration || sameCountry(node))
      .map((node) => node.id);
    setTestOrder(ids);
    testing.mutate(ids);
  }
  const activeId = sortedNodes.find((node) => node.status === 'testing')?.id;
  useEffect(() => {
    if (!testing.isPending || !activeId) return;
    const row = rows.current.get(activeId);
    const list = listRef.current;
    if (!row || !list) return;
    const bounds = row.getBoundingClientRect();
    const viewport = list.getBoundingClientRect();
    if (bounds.top < viewport.top || bounds.bottom > viewport.bottom) {
      list.scrollTop += bounds.top - viewport.top;
    }
  }, [activeId, testing.isPending]);
  const statusText = (node: NodeSummary | undefined) =>
    latencyLabels.get(node?.status ?? '') ?? '待测试';
  const latencyClass = (node: NodeSummary | undefined) =>
    node?.latency != null
      ? node.latency < 300
        ? styles.good
        : styles.slow
      : node?.status === 'failed'
        ? styles.failed
        : styles.latency;
  const { selected, availability, ready, reason } = selectedNodeReadiness(data);
  useEffect(() => {
    onStateChange?.({ ready, reason, busy: busy || state.isFetching });
  }, [ready, reason, busy, state.isFetching, onStateChange]);
  return (
    <div className={styles.page}>
      <div className={styles.layout}>
        <Surface className={styles.nodes}>
          {!migration &&
            (canCollapse ? (
              <h2>
                <button
                  type="button"
                  className={styles.importToggle}
                  aria-expanded={expanded}
                  aria-controls={`${id}-import`}
                  onClick={() => setImportOpen(!expanded)}
                >
                  <SlidersHorizontal aria-hidden="true" />
                  添加节点
                  <DisclosureIcon size={18} aria-hidden="true" />
                </button>
              </h2>
            ) : (
              <h2>
                <SlidersHorizontal aria-hidden="true" />
                添加节点
              </h2>
            ))}
          {!migration && (
            <div id={`${id}-import`} hidden={!expanded}>
              <TabList
                id={id}
                label="添加节点方式"
                items={[
                  { value: 'clash', label: 'Clash 导入' },
                  { value: 'general', label: '通用代理' },
                ]}
                value={tab}
                disabled={busy}
                onChange={(value) => {
                  setTab(value);
                }}
              />
              <form
                className={styles.importArea}
                onSubmit={(event) => {
                  event.preventDefault();
                  importing.mutate();
                }}
              >
                {tab === 'clash' ? (
                  <div
                    className={styles.clashForm}
                    role="tabpanel"
                    id={`${id}-panel`}
                    aria-labelledby={`${id}-tab-clash`}
                  >
                    <Textarea
                      className={styles.clashInput}
                      aria-label="订阅链接或节点链接"
                      placeholder="粘贴订阅链接或节点链接（支持 SS / VMess / VLESS / Trojan 等）"
                      value={links}
                      onChange={(event) => setLinks(event.target.value)}
                      disabled={busy}
                      spellCheck={false}
                    />
                    <Button
                      type="submit"
                      variant="primary"
                      className={styles.importButton}
                      disabled={busy}
                    >
                      <Download size={20} />
                      {importing.isPending ? '导入中' : '导入'}
                    </Button>
                  </div>
                ) : (
                  <div
                    role="tabpanel"
                    id={`${id}-panel`}
                    aria-labelledby={`${id}-tab-general`}
                  >
                    <ProxyFields
                      value={{ protocol, server, port, username, password }}
                      disabled={busy}
                      onChange={(draft) => {
                        setProtocol(draft.protocol);
                        setServer(draft.server);
                        setPort(draft.port);
                        setUsername(draft.username);
                        setPassword(draft.password);
                      }}
                      action={
                        <Button
                          type="submit"
                          variant="primary"
                          className={styles.importButton}
                          disabled={busy}
                        >
                          <Download size={20} />
                          {importing.isPending ? '导入中' : '导入'}
                        </Button>
                      }
                    />
                  </div>
                )}
              </form>
            </div>
          )}
          <div
            className={`${styles.listHeader} ${migration ? styles.migrationHeader : ''}`}
          >
            <h2>
              <List aria-hidden="true" />
              已添加节点 · {data?.nodes.length ?? 0}
            </h2>
            <div className={styles.listActions}>
              <Button
                variant="secondary"
                size="icon-sm"
                disabled={testing.isPending || !data?.nodes.length}
                aria-label={`排序：${sort === 'default' ? '导入顺序' : sort === 'asc' ? '延迟从低到高' : '延迟从高到低'}`}
                title={`当前${sort === 'default' ? '导入顺序，切换为延迟升序' : sort === 'asc' ? '延迟升序，切换为降序' : '延迟降序，切换为导入顺序'}`}
                onClick={() =>
                  setSort(
                    sort === 'default'
                      ? 'asc'
                      : sort === 'asc'
                        ? 'desc'
                        : 'default',
                  )
                }
              >
                {sort === 'desc' ? (
                  <ArrowUpNarrowWide size={19} />
                ) : (
                  <ArrowDownWideNarrow size={19} />
                )}
              </Button>
              {!migration && (
                <Button
                  variant="secondary"
                  size="icon-sm"
                  disabled={busy || !data?.nodes.length}
                  aria-label="清空所有节点"
                  title="清空所有节点"
                  onClick={() => setRemoveId('*all*')}
                >
                  <Trash2 size={19} />
                </Button>
              )}
              <Button
                size="sm"
                disabled={
                  busy ||
                  !data?.nodes.some((node) => !migration || sameCountry(node))
                }
                onClick={() => {
                  startTesting(data?.nodes ?? []);
                }}
                aria-label="测速"
              >
                {testing.isPending ? (
                  <LoaderCircle size={18} />
                ) : (
                  <Gauge size={18} />
                )}
                {testing.isPending
                  ? `测速中 ${nodeTestProgress(data?.nodes ?? [], testing.variables)}`
                  : migration
                    ? '连接测试'
                    : tab === 'clash' && '测速'}
              </Button>
            </div>
          </div>
          <div
            ref={listRef}
            className={styles.nodeList}
            role="radiogroup"
            aria-label="当前使用的节点"
            tabIndex={0}
          >
            {sortedNodes.map((node) => (
              <div
                className={`${styles.nodeRow} ${data?.selectedId === node.id ? styles.selected : ''}`}
                key={node.id}
                ref={(element) => {
                  if (element) rows.current.set(node.id, element);
                  else rows.current.delete(node.id);
                }}
                data-status={node.status}
                data-unavailable={
                  migration && !sameCountry(node) ? true : undefined
                }
              >
                <label className={styles.nodeChoice}>
                  <Radio
                    name="selected-node"
                    checked={data?.selectedId === node.id}
                    disabled={
                      editing ||
                      (migration &&
                        (busy ||
                          !sameCountry(node) ||
                          !nodeAvailability(node).selectable))
                    }
                    onChange={() => {
                      selection.mutate(node.id);
                    }}
                    aria-label={`选择 ${node.name}`}
                  />
                  <span className={styles.nodeName} title={node.name}>
                    {node.countryCode &&
                      ['sg', 'hk', 'us', 'jp'].includes(
                        node.countryCode.toLowerCase(),
                      ) && (
                        <img
                          className={styles.flag}
                          src={`/flags/${node.countryCode.toLowerCase()}.svg`}
                          alt=""
                        />
                      )}
                    {node.name}
                  </span>
                  <span
                    className={`${styles.region} ${node.status === 'failed' ? styles.failed : ''}`}
                    title={node.error ?? '通过出口 IP 检测的地区'}
                  >
                    {node.region ?? statusText(node)}
                  </span>
                  <span
                    className={latencyClass(node)}
                    title={node.error ?? undefined}
                  >
                    {migration && !sameCountry(node)
                      ? node.countryCode
                        ? '跨国不可选'
                        : '地区待确认'
                      : node.latency !== null
                        ? `${node.latency} ms`
                        : statusText(node)}
                  </span>
                </label>
                {!migration && (
                  <button
                    className={styles.deleteButton}
                    type="button"
                    disabled={busy}
                    aria-label={`删除 ${node.name}`}
                    onClick={() => setRemoveId(node.id)}
                  >
                    <Trash2 size={22} />
                  </button>
                )}
              </div>
            ))}
            {!data?.nodes.length && (
              <p className={styles.empty}>
                {state.isPending ? '正在读取节点…' : '尚未添加节点'}
              </p>
            )}
          </div>
        </Surface>
        <div className={styles.side}>
          <Surface className={styles.runtime}>
            <div className={styles.currentHeader}>
              <h2>
                <Layers aria-hidden="true" />
                Mihomo
              </h2>
              {migration && (
                <Button
                  disabled={release.isPending}
                  onClick={() => release.mutate()}
                >
                  {release.isPending ? '检查中…' : '检查更新'}
                </Button>
              )}
            </div>
            <dl>
              <div>
                <dt>运行状态</dt>
                <dd>
                  <StatusLabel
                    status={
                      data?.runtime.running
                        ? 'satisfied'
                        : data?.runtime.running === false
                          ? 'optional'
                          : 'unknown'
                    }
                    label={
                      data?.runtime.running
                        ? '运行正常'
                        : data?.runtime.running === false
                          ? '按需启动'
                          : '无法确认'
                    }
                  />
                </dd>
              </div>
              <div>
                <dt>版本</dt>
                <dd>{data?.runtime.version ?? '尚未检测到'}</dd>
              </div>
              {migration && release.data && (
                <div>
                  <dt>最新版本</dt>
                  <dd>
                    {release.data.version}
                    {hasNewerVersion(
                      data?.runtime.version,
                      release.data.version,
                    ) && (
                      <Button onClick={() => setUpgrade(true)}>升级内核</Button>
                    )}
                  </dd>
                </div>
              )}
            </dl>
          </Surface>
          <Surface className={styles.current}>
            <div className={styles.currentHeader}>
              <h2>
                <Wifi aria-hidden="true" />
                当前节点
              </h2>
              <Badge
                tone={
                  availability.selectable
                    ? 'success'
                    : selected?.status === 'failed'
                      ? 'danger'
                      : 'neutral'
                }
              >
                {availability.selectable ? '出口已确认' : availability.label}
              </Badge>
            </div>
            <dl>
              <div>
                <dt>名称</dt>
                <dd>{selected?.name ?? '尚未选择'}</dd>
              </div>
              <div>
                <dt>协议</dt>
                <dd>{selected?.protocol.toUpperCase() ?? '—'}</dd>
              </div>
              <div>
                <dt>地区</dt>
                <dd title={selected?.error ?? undefined}>
                  {selected?.region ?? statusText(selected)}
                </dd>
              </div>
              <div>
                <dt>延迟</dt>
                <dd className={latencyClass(selected)}>
                  {selected?.latency !== null && selected?.latency !== undefined
                    ? `${selected.latency} ms`
                    : statusText(selected)}
                </dd>
              </div>
              <div>
                <dt>出口 IP</dt>
                <dd title={selected?.error ?? undefined}>
                  {selected?.exitIp ?? statusText(selected)}
                </dd>
              </div>
            </dl>
            {selected?.error && (
              <p role="status" className={styles.error}>
                {selected.error}
              </p>
            )}
          </Surface>
        </div>
      </div>
      {upgrade && (
        <Dialog
          onDismiss={() => setUpgrade(false)}
          aria-label="Mihomo 内核更新"
          className={styles.dialog}
        >
          <h2>Mihomo 内核更新</h2>
          <p>
            发现新版本 {release.data?.version}。Mihomo 随 CodeSeam
            安装包提供，请通过更新 CodeSeam 升级内核。
          </p>
          <div>
            <Button onClick={() => setUpgrade(false)}>关闭</Button>
          </div>
        </Dialog>
      )}
      {removeId && (
        <Dialog
          onDismiss={() => setRemoveId(null)}
          locked={removal.isPending}
          className={styles.dialog}
          aria-labelledby="remove-title"
        >
          <button
            type="button"
            className={styles.dialogClose}
            aria-label="取消删除"
            disabled={removal.isPending}
            onClick={() => setRemoveId(null)}
          >
            <X size={20} />
          </button>
          <h2 id="remove-title">
            {removeId === '*all*' ? '清空所有节点？' : '删除节点？'}
          </h2>
          <p>
            {removeId === '*all*'
              ? `将删除全部 ${data?.nodes.length ?? 0} 个节点及当前选择，此操作无法撤销。`
              : data?.nodes.find((node) => node.id === removeId)?.name}
          </p>
          <div>
            <Button
              size="sm"
              autoFocus
              disabled={removal.isPending}
              onClick={() => setRemoveId(null)}
            >
              取消
            </Button>
            <Button
              variant="primary"
              size="sm"
              disabled={removal.isPending}
              onClick={() => {
                removal.mutate(removeId);
              }}
            >
              {removeId === '*all*' ? '清空' : '删除'}
            </Button>
          </div>
        </Dialog>
      )}
    </div>
  );
}
