import type { ButtonHTMLAttributes } from 'react';
import { ArrowLeft } from 'lucide-react';
import { Button } from '../ui/Button';
import styles from './BackButton.module.css';

export function BackButton({
  className = '',
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <Button
      {...props}
      variant="secondary"
      size="lg"
      className={`${styles.back} ${className}`.trim()}
    >
      <ArrowLeft size={23} />
      上一步
    </Button>
  );
}
