import type { ComponentPropsWithRef } from 'react';
import styles from './Textarea.module.css';

export type TextareaSize = 'sm' | 'md';

type Props = ComponentPropsWithRef<'textarea'> & {
  size?: TextareaSize;
};

export function Textarea({
  size = 'md',
  className = '',
  ...props
}: Props) {
  return (
    <textarea
      {...props}
      className={`${styles.textarea} ${size === 'sm' ? styles.sm : ''} ${className}`.trim()}
    />
  );
}
