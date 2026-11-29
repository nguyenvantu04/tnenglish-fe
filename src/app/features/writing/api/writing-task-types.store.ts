import { Injectable, inject, signal } from '@angular/core';
import { TranslocoService } from '@jsverse/transloco';
import { firstValueFrom, timeout } from 'rxjs';
import { WritingApi } from './writing.api';
import { Copy, WritingTaskType } from './writing.models';

@Injectable({ providedIn: 'root' })
export class WritingTaskTypesStore {
  private readonly api = inject(WritingApi);
  private readonly i18n = inject(TranslocoService);
  readonly items = signal<WritingTaskType[]>([]);
  readonly loading = signal(false);
  readonly unavailable = signal(false);
  private request = 0;
  async load(admin = false) {
    const request = ++this.request;
    this.loading.set(true);
    try {
      const rows = await firstValueFrom(this.api.taskTypes(admin).pipe(timeout(15000)));
      if (request === this.request) {
        this.items.set(rows);
        this.unavailable.set(false);
      }
    } catch {
      if (request === this.request) this.unavailable.set(true);
    } finally {
      if (request === this.request) this.loading.set(false);
    }
  }
  copy(value: Copy) {
    return this.i18n.getActiveLang() === 'en' ? value.en || value.vi : value.vi || value.en;
  }
  label(code: string) {
    const type = this.items().find((t) => t.code === code);
    if (type) return this.copy(type.name);
    // Display-only compatibility for previously published content, never selectable fallback data.
    if (!['EMAIL', 'DESCRIPTION', 'OPINION'].includes(code)) return code;
    const key = `writing.${code}`;
    const translated = this.i18n.translate(key);
    return translated === key ? code : translated;
  }
}
