import {
  createContext,
  useCallback,
  useEffect,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from 'react';
import { createPortal } from 'react-dom';
import { CircleAlert, CircleCheck, Info, X } from 'lucide-react';
import {
  dismissToast,
  getToasts,
  subscribeToasts,
  type ToastItem,
} from './toast';
import styles from './ToastProvider.module.css';

export const ToastDialogContext = createContext<
  ((dialog: HTMLDialogElement) => () => void) | null
>(null);

function Toast({ item }: { item: ToastItem }) {
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  useEffect(() => {
    if (hovered || focused) return;
    const timer = window.setTimeout(
      () => dismissToast(item.id),
      item.tone === 'error' ? 9000 : 4500,
    );
    return () => window.clearTimeout(timer);
  }, [item, hovered, focused]);
  const Icon = { error: CircleAlert, success: CircleCheck, info: Info }[
    item.tone
  ];
  return (
    <div
      className={styles.toast}
      data-tone={item.tone}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      onFocus={() => setFocused(true)}
      onBlur={() => setFocused(false)}
    >
      <Icon aria-hidden="true" />
      <span role={item.tone === 'error' ? 'alert' : undefined}>
        {item.message}
      </span>
      <button
        type="button"
        aria-label="关闭提示"
        onClick={() => dismissToast(item.id)}
      >
        <X aria-hidden="true" />
      </button>
    </div>
  );
}

export function ToastProvider({ children }: { children: ReactNode }) {
  const items = useSyncExternalStore(subscribeToasts, getToasts);
  const [dialogs, setDialogs] = useState<HTMLDialogElement[]>([]);
  const register = useCallback((dialog: HTMLDialogElement) => {
    setDialogs((open) => [...open, dialog]);
    return () =>
      setDialogs((open) => open.filter((element) => element !== dialog));
  }, []);
  return (
    <ToastDialogContext.Provider value={register}>
      {children}
      {createPortal(
        <aside
          className={styles.viewport}
          aria-label="操作提示"
          aria-live="polite"
          aria-relevant="additions"
        >
          {items.slice(0, 3).map((item) => (
            <Toast key={item.id} item={item} />
          ))}
        </aside>,
        dialogs[dialogs.length - 1] ?? document.body,
      )}
    </ToastDialogContext.Provider>
  );
}
