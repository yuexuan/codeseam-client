import {
  useEffect,
  useId,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
  type RefObject,
} from 'react';
import { nextMenuIndex } from './dropdownMenuModel';
import styles from './DropdownMenu.module.css';

export type DropdownMenuItem =
  | {
      kind?: 'item';
      id: string;
      label: ReactNode;
      icon?: ReactNode;
      tone?: 'default' | 'danger';
      disabled?: boolean;
      onSelect: () => void;
    }
  | {
      kind: 'separator';
      id: string;
    };

export type DropdownMenuTriggerProps = {
  ref: RefObject<HTMLButtonElement | null>;
  'aria-haspopup': 'menu';
  'aria-expanded': boolean;
  'aria-controls'?: string;
  onClick: () => void;
  onKeyDown: (event: KeyboardEvent<HTMLButtonElement>) => void;
};

type Props = {
  label: string;
  items: readonly DropdownMenuItem[];
  align?: 'start' | 'end';
  className?: string;
  menuClassName?: string;
  renderTrigger: (props: DropdownMenuTriggerProps) => ReactNode;
};

export function DropdownMenu({
  label,
  items,
  align = 'end',
  className = '',
  menuClassName = '',
  renderTrigger,
}: Props) {
  const [open, setOpen] = useState(false);
  const menuId = useId();
  const anchorRef = useRef<HTMLDivElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const initialFocus = useRef<'first' | 'last'>('first');

  useEffect(() => {
    if (!open) return;
    const enabled = Array.from(
      menuRef.current?.querySelectorAll<HTMLButtonElement>(
        '[role="menuitem"]:not(:disabled)',
      ) ?? [],
    );
    const target =
      initialFocus.current === 'last' ? enabled[enabled.length - 1] : enabled[0];
    target?.focus();

    const dismiss = (event: PointerEvent) => {
      const node = event.target as Node | null;
      if (
        !menuRef.current?.contains(node) &&
        !triggerRef.current?.contains(node)
      ) {
        setOpen(false);
      }
    };
    document.addEventListener('pointerdown', dismiss);
    return () => document.removeEventListener('pointerdown', dismiss);
  }, [open]);

  const triggerProps: DropdownMenuTriggerProps = {
    ref: triggerRef,
    'aria-haspopup': 'menu',
    'aria-expanded': open,
    'aria-controls': open ? menuId : undefined,
    onClick: () => {
      initialFocus.current = 'first';
      setOpen((prev) => !prev);
    },
    onKeyDown: (event) => {
      if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
        event.preventDefault();
        initialFocus.current = event.key === 'ArrowUp' ? 'last' : 'first';
        setOpen(true);
      }
    },
  };

  return (
    <div
      ref={anchorRef}
      className={`${styles.anchor} ${className}`.trim()}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
          setOpen(false);
        }
      }}
      onKeyDown={(event) => {
        if (!open) return;
        if (event.key === 'Escape') {
          event.preventDefault();
          setOpen(false);
          triggerRef.current?.focus();
          return;
        }
        const enabled = Array.from(
          menuRef.current?.querySelectorAll<HTMLButtonElement>(
            '[role="menuitem"]:not(:disabled)',
          ) ?? [],
        );
        const index = enabled.indexOf(
          document.activeElement as HTMLButtonElement,
        );
        const next = nextMenuIndex(event.key, index, enabled.length);
        if (next === undefined) return;
        event.preventDefault();
        enabled[next]?.focus();
      }}
    >
      {renderTrigger(triggerProps)}
      {open && (
        <div
          ref={menuRef}
          id={menuId}
          role="menu"
          aria-label={label}
          className={`${styles.menu} ${align === 'start' ? styles.start : styles.end} ${menuClassName}`.trim()}
        >
          {items.map((item) =>
            item.kind === 'separator' ? (
              <div
                key={item.id}
                role="separator"
                className={styles.separator}
              />
            ) : (
              <button
                key={item.id}
                type="button"
                role="menuitem"
                disabled={item.disabled}
                className={`${styles.item} ${item.tone === 'danger' ? styles.danger : ''}`.trim()}
                onClick={() => {
                  setOpen(false);
                  triggerRef.current?.focus();
                  item.onSelect();
                }}
              >
                {item.icon}
                {item.label}
              </button>
            ),
          )}
        </div>
      )}
    </div>
  );
}
