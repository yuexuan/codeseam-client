import { Dialog } from '../../components/ui/Dialog';
import { useEffect, useEffectEvent, useId, useState } from 'react';
import { toast } from '../../components/ui/toast';
import { useMutation } from '@tanstack/react-query';
import { LoaderCircle, RefreshCw, X } from 'lucide-react';
import { Button } from '../../components/ui/Button';
import type { NodesService } from '../../services/nodes';
import type { WorkbenchRecord } from '../../services/workbench';
import { NodeEditor } from './NodeEditor';
import styles from './NodeEditorDialog.module.css';

export function NodeEditorDialog({
  service,
  apply,
  onApplied,
  onClose,
  guardClose,
}: {
  service: NodesService;
  apply: () => Promise<WorkbenchRecord>;
  onApplied: (record: WorkbenchRecord) => void | Promise<void>;
  onClose: () => void | Promise<void>;
  guardClose?: (isLocked: () => boolean) => Promise<() => void>;
}) {
  const titleId = useId();
  const [editor, setEditor] = useState({
    ready: false,
    busy: true,
    reason: '正在读取节点…',
  });
  const application = useMutation({ mutationFn: apply, onSuccess: onApplied });
  const locked = editor.busy || application.isPending;
  const isLocked = useEffectEvent(() => locked);
  useEffect(() => {
    document.title = '编辑节点与代理 · CodeSeam';
    const subscription = guardClose?.(isLocked);
    void subscription?.catch(toast.error);
    return () => {
      void subscription?.then((stop) => stop()).catch(toast.error);
    };
  }, [guardClose]);
  const close = () => {
    void Promise.resolve(onClose()).catch(toast.error);
  };
  return (
    <Dialog
      onDismiss={close}
      locked={locked}
      className={styles.dialog}
      aria-labelledby={titleId}
    >
      <header className={styles.header} data-tauri-drag-region>
        <div data-tauri-drag-region>
          <h2 id={titleId} data-tauri-drag-region>
            编辑节点与代理
          </h2>
          <p data-tauri-drag-region>
            添加或切换节点，测试通过后应用到当前环境。应用时将关闭专用浏览器，保留登录数据。
          </p>
        </div>
        <Button
          variant="ghost"
          size="icon-sm"
          autoFocus
          aria-label="关闭节点编辑"
          disabled={locked}
          onClick={close}
        >
          <X size={20} />
        </Button>
      </header>
      <div className={styles.editor} inert={application.isPending}>
        <NodeEditor
          service={service}
          onStateChange={setEditor}
          collapsibleImport
        />
      </div>
      <footer className={styles.footer}>
        <div role="status">
          {application.isPending
            ? '正在应用节点并复验出口、时区与专用浏览器，请稍候…'
            : editor.ready
              ? '所选节点测试通过，可以应用。'
              : editor.reason}
        </div>
        <div className={styles.actions}>
          <Button size="sm" disabled={locked} onClick={close}>
            返回启动页
          </Button>
          <Button
            variant="primary"
            size="sm"
            disabled={locked || !editor.ready}
            onClick={() => application.mutate()}
          >
            {application.isPending ? (
              <LoaderCircle size={18} className={styles.spinning} />
            ) : (
              <RefreshCw size={18} />
            )}
            {application.isPending ? '正在应用…' : '应用并重新检测'}
          </Button>
        </div>
      </footer>
    </Dialog>
  );
}
