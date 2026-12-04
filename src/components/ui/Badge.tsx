import type { ComponentPropsWithRef } from 'react';
import styles from './Badge.module.css';

export type BadgeTone = 'neutral' | 'brand' | 'success' | 'warning' | 'danger';
export type BadgeSize = 'sm' | 'md';

type Props = ComponentPropsWithRef<'span'> & {
  tone?: BadgeTone;
  size?: BadgeSize;
  pill?: boolean;
};

export function Badge({
  tone = 'neutral',
  size = 'md',
  pill = true,
  className = '',
  ...props
}: Props) {
  return (
    <span
      {...props}
      className={`${styles.badge} ${styles[tone]} ${styles[size]} ${pill ? styles.pill : styles.tag} ${className}`.trim()}
    />
  );
}
