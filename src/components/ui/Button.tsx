import type { ComponentPropsWithRef } from 'react';
import styles from './Button.module.css';

export type ButtonVariant =
  | 'primary'
  | 'secondary'
  | 'outline'
  | 'ghost'
  | 'danger';
export type ButtonSize = 'sm' | 'md' | 'lg' | 'icon' | 'icon-sm';

type Props = ComponentPropsWithRef<'button'> & {
  variant?: ButtonVariant;
  size?: ButtonSize;
};

const sizeClass: Record<ButtonSize, string> = {
  sm: styles.sm,
  md: styles.md,
  lg: styles.lg,
  icon: styles.icon,
  'icon-sm': styles.iconSm,
};

export function Button({
  variant = 'secondary',
  size = 'md',
  className = '',
  ...props
}: Props) {
  return (
    <button
      type="button"
      className={`${styles.button} ${styles[variant]} ${sizeClass[size]} ${className}`.trim()}
      {...props}
    />
  );
}
