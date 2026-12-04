import type { ComponentPropsWithRef } from 'react';
import styles from './TextInput.module.css';

export type ControlSize = 'sm' | 'md';

type Props = Omit<ComponentPropsWithRef<'input'>, 'size'> & {
  size?: ControlSize;
};

export function TextInput({
  size = 'md',
  className = '',
  ...props
}: Props) {
  return (
    <input
      {...props}
      className={`${styles.input} ${size === 'sm' ? styles.sm : ''} ${className}`.trim()}
    />
  );
}
