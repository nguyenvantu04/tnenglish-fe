import { DestroyRef, Injectable, inject, signal } from '@angular/core';

/** Component-scoped confirmation: cancel must preserve local business-setting drafts. */
@Injectable()
export class AdminSettingsDraftGuard {
  readonly pending = signal(false);
  private resolve: ((answer: boolean) => void) | null = null;
  private answer: Promise<boolean> | null = null;
  constructor() {
    inject(DestroyRef).onDestroy(() => this.finish(false));
  }
  confirm(): Promise<boolean> {
    if (this.answer) return this.answer;
    this.pending.set(true);
    this.answer = new Promise<boolean>((resolve) => {
      this.resolve = resolve;
    });
    return this.answer;
  }
  finish(answer: boolean): void {
    const resolve = this.resolve;
    this.resolve = null;
    this.answer = null;
    this.pending.set(false);
    resolve?.(answer);
  }
}
