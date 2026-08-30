import { Injectable, signal } from '@angular/core';
import { Toast, ToastConfig } from '../models/toast.model';

const MAX_TOASTS = 3;

@Injectable({ providedIn: 'root' })
export class ToastService {
  readonly toasts = signal<Toast[]>([]);

  show(message: string, config: ToastConfig = {}): string {
    const id = `toast-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
    const toast: Toast = {
      id,
      type: config.type ?? 'info',
      title: config.title,
      message,
      duration: config.duration ?? 4000,
      dismissible: config.dismissible ?? true,
    };

    this.toasts.update((list) => {
      const next = [...list, toast];
      return next.length > MAX_TOASTS ? next.slice(next.length - MAX_TOASTS) : next;
    });

    if (toast.duration && toast.duration > 0) {
      setTimeout(() => this.dismiss(id), toast.duration);
    }

    return id;
  }

  success(message: string, title?: string, duration?: number): string {
    return this.show(message, { type: 'success', title, duration });
  }

  error(message: string, title?: string, duration?: number): string {
    return this.show(message, { type: 'error', title, duration });
  }

  warning(message: string, title?: string, duration?: number): string {
    return this.show(message, { type: 'warning', title, duration });
  }

  info(message: string, title?: string, duration?: number): string {
    return this.show(message, { type: 'info', title, duration });
  }

  dismiss(id: string): void {
    this.toasts.update((list) => list.filter((t) => t.id !== id));
  }

  clear(): void {
    this.toasts.set([]);
  }
}
