import { DOCUMENT, isPlatformBrowser } from '@angular/common';
import { DestroyRef, Injectable, PLATFORM_ID, computed, inject, signal } from '@angular/core';

const STORAGE_PREFIX = 'reading:practice-time:v1:';

/** Informational, tab-local visible workspace time; never used for grading or activity credit. */
@Injectable()
export class ReadingPracticeClock {
  private readonly document = inject(DOCUMENT);
  private readonly window = isPlatformBrowser(inject(PLATFORM_ID))
    ? this.document.defaultView
    : null;
  readonly seconds = signal(0);
  readonly display = computed(() => {
    const total = this.seconds();
    const minutes = String(Math.floor(total / 60) % 60).padStart(2, '0');
    const seconds = String(total % 60).padStart(2, '0');
    return total >= 3600
      ? `${String(Math.floor(total / 3600)).padStart(2, '0')}:${minutes}:${seconds}`
      : `${String(Math.floor(total / 60)).padStart(2, '0')}:${seconds}`;
  });
  readonly units = computed(() => ({
    hours: Math.floor(this.seconds() / 3600),
    minutes: Math.floor(this.seconds() / 60) % 60,
    seconds: this.seconds() % 60,
  }));
  private id = '';
  private enabled = false;
  private accumulatedMs = 0;
  private runningSince: number | null = null;
  private interval: number | undefined;

  constructor() {
    const sync = () => this.sync();
    const pause = () => this.stop();
    this.document.addEventListener('visibilitychange', sync);
    this.window?.addEventListener('pagehide', pause);
    this.window?.addEventListener('pageshow', sync);
    inject(DestroyRef).onDestroy(() => {
      this.stop();
      this.document.removeEventListener('visibilitychange', sync);
      this.window?.removeEventListener('pagehide', pause);
      this.window?.removeEventListener('pageshow', sync);
    });
  }

  bind(id: string, enabled: boolean): void {
    if (id !== this.id) {
      this.stop();
      this.id = id;
      this.accumulatedMs = this.restore(id);
      this.seconds.set(Math.floor(this.accumulatedMs / 1000));
    }
    this.enabled = enabled;
    this.sync();
  }

  private sync(): void {
    if (!this.window || !this.id || !this.enabled || this.document.visibilityState !== 'visible') {
      this.stop();
      return;
    }
    if (this.runningSince !== null) return;
    this.runningSince = this.window.performance.now();
    this.interval = this.window.setInterval(() => this.sample(), 1000);
  }

  private sample(): void {
    if (this.runningSince === null || !this.window) return;
    const now = this.window.performance.now();
    this.accumulatedMs += Math.max(0, now - this.runningSince);
    this.runningSince = now;
    this.seconds.set(Math.floor(this.accumulatedMs / 1000));
    this.persist();
  }

  private stop(): void {
    this.sample();
    this.runningSince = null;
    this.window?.clearInterval(this.interval);
    this.interval = undefined;
  }

  private restore(id: string): number {
    if (!id) return 0;
    try {
      const stored = Number(this.window?.sessionStorage.getItem(`${STORAGE_PREFIX}${id}`));
      return Number.isFinite(stored) && stored >= 0 && stored <= Number.MAX_SAFE_INTEGER
        ? stored
        : 0;
    } catch {
      return 0;
    }
  }

  private persist(): void {
    if (!this.id) return;
    try {
      this.window?.sessionStorage.setItem(
        `${STORAGE_PREFIX}${this.id}`,
        String(this.accumulatedMs),
      );
    } catch {
      // Storage can be disabled: the clock still works for the current page lifetime.
    }
  }
}
