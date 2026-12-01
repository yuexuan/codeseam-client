import {
  CircleCheck,
  CircleAlert,
  CircleHelp,
  LoaderCircle,
} from 'lucide-react';
import type { Status } from '../../bindings/commands';
import styles from './StatusLabel.module.css';
const presentations = {
  satisfied: { Icon: CircleCheck, label: '已检测' },
  pending: { Icon: CircleAlert, label: '待处理' },
  unsupported: { Icon: CircleAlert, label: '不支持' },
  scanning: { Icon: LoaderCircle, label: '检测中' },
  unknown: { Icon: CircleHelp, label: '无法确认' },
  optional: { Icon: CircleHelp, label: '可选' },
};
export function StatusLabel({
  status,
  label,
}: {
  status: Status | 'scanning';
  label?: string;
}) {
  const Icon = presentations[status].Icon;
  return (
    <span className={`${styles.status} ${styles[status]}`}>
      <Icon size={18} aria-hidden="true" />
      <span>{label ?? presentations[status].label}</span>
    </span>
  );
}
