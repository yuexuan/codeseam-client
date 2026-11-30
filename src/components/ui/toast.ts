export type ToastItem = {
  id: number;
  tone: 'success' | 'error' | 'info';
  message: string;
};

let sequence = 0;
let items: ToastItem[] = [];
const listeners = new Set<() => void>();

function publish(next: ToastItem[]) {
  items = next;
  listeners.forEach((listener) => listener());
}

function show(tone: ToastItem['tone'], message: string) {
  if (!message.trim()) return;
  const remaining = items.filter(
    (item) => item.tone !== tone || item.message !== message,
  );
  publish([...remaining, { id: ++sequence, tone, message }]);
}

export const toast = {
  success: (message: string) => show('success', message),
  info: (message: string) => show('info', message),
  error: (error: unknown) =>
    show('error', error instanceof Error ? error.message : String(error)),
};

export const getToasts = () => items;
export function subscribeToasts(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
export function dismissToast(id: number) {
  publish(items.filter((item) => item.id !== id));
}
