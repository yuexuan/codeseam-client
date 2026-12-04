import { useId, type ReactNode } from 'react';
import { Button } from './Button';
import { Dialog } from './Dialog';
import styles from './ConfirmDialog.module.css';

type Props = {
  title: string;
  description?: string;
  icon?: ReactNode;
  confirmLabel: string;
  cancelLabel?: string;
  pending?: boolean;
  pendingLabel?: string;
  additionalAction?: { label: string; onClick: () => void };
  children?: ReactNode;
  onCancel: () => void;
  onConfirm: () => void;
};

export function ConfirmDialog({
  title,
  description,
  icon,
  confirmLabel,
  cancelLabel = '取消',
  pending = false,
  pendingLabel = '正在处理…',
  additionalAction,
  children,
  onCancel,
  onConfirm,
}: Props) {
  const titleId = useId();
  const descriptionId = useId();
  return (
    <Dialog
      className={styles.dialog}
      aria-labelledby={titleId}
      aria-describedby={description ? descriptionId : undefined}
      locked={pending}
      onDismiss={onCancel}
    >
      <h2 id={titleId}>
        {icon && <span aria-hidden="true">{icon}</span>}
        {title}
      </h2>
      {description && <p id={descriptionId}>{description}</p>}
      {children}
      <footer className={styles.actions}>
        <Button size="sm" autoFocus disabled={pending} onClick={onCancel}>
          {cancelLabel}
        </Button>
        {additionalAction && (
          <Button
            size="sm"
            disabled={pending}
            onClick={additionalAction.onClick}
          >
            {additionalAction.label}
          </Button>
        )}
        <Button
          variant="primary"
          size="sm"
          disabled={pending}
          onClick={onConfirm}
        >
          {pending ? pendingLabel : confirmLabel}
        </Button>
      </footer>
    </Dialog>
  );
}
