import type { ComponentPropsWithRef } from 'react';
import styles from './Select.module.css';

export type SelectSize = 'sm' | 'md';

type Props = Omit<ComponentPropsWithRef<'select'>, 'size'> & {
  size?: SelectSize;
};

export function Select({ size = 'md', className = '', ...props }: Props) {
  return (
    <select
      {...props}
      className={`${styles.select} ${size === 'sm' ? styles.sm : ''} ${className}`.trim()}
    />
  );
}
