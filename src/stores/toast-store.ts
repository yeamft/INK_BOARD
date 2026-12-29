import { create } from 'zustand';

interface ToastOptions {
  readonly tone?: 'info' | 'danger';
  readonly action?: { readonly label: string; run(): void };
}
interface Toast extends ToastOptions { readonly id: number; readonly message: string }

export const useToasts = create<{ toasts: readonly Toast[] }>()(() => ({ toasts: [] }));

let nextId = 1;

export const dismissToast = (id: number): void => useToasts.setState((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) }));

export function toast(message: string, options: ToastOptions = {}): void {
  const id = nextId++;
  useToasts.setState((s) => ({ toasts: [...s.toasts.slice(-2), { id, message, ...options }] }));
  window.setTimeout(() => dismissToast(id), options.action ? 7000 : 4500);
}
