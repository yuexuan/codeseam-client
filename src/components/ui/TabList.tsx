import { useRef, type ReactNode } from 'react';
import styles from './TabList.module.css';

function nextTabIndex(key: string, index: number, count: number) {
  switch (key) {
    case 'Home':
      return 0;
    case 'End':
      return count - 1;
    case 'ArrowRight':
      return (index + 1) % count;
    case 'ArrowLeft':
      return (index + count - 1) % count;
  }
}
export function TabList<T extends string>({
  id,
  label,
  items,
  value,
  onChange,
  disabled = false,
}: {
  id: string;
  label: string;
  items: readonly { value: T; label: ReactNode }[];
  value: T;
  onChange: (value: T) => void;
  disabled?: boolean;
}) {
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  return (
    <div className={styles.tabs} role="tablist" aria-label={label}>
      {items.map((item, index) => (
        <button
          key={item.value}
          type="button"
          role="tab"
          ref={(element) => {
            refs.current[index] = element;
          }}
          id={`${id}-tab-${item.value}`}
          aria-controls={`${id}-panel`}
          aria-selected={value === item.value}
          tabIndex={value === item.value ? 0 : -1}
          disabled={disabled}
          onClick={() => onChange(item.value)}
          onKeyDown={(event) => {
            const next = nextTabIndex(event.key, index, items.length);
            if (next === undefined) return;
            event.preventDefault();
            onChange(items[next].value);
            refs.current[next]?.focus();
          }}
        >
          {item.label}
        </button>
      ))}
    </div>
  );
}
