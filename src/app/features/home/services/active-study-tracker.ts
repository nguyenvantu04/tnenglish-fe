import { HttpClient } from '@angular/common/http';
import { DestroyRef, Injectable, inject } from '@angular/core';
import { API_CONFIG } from '../../../core/config/api.config';
import { AuthService } from '../../../core/services/auth.service';

/** Component-scoped. Measures only visible, recently interacted-with learning UI, never route dwell time. */
@Injectable()
export class ActiveStudyTracker {
  private readonly http = inject(HttpClient);
  private readonly auth = inject(AuthService);
  private readonly destroy = inject(DestroyRef);
  private readonly root = `${API_CONFIG.baseUrl}/me/learning-activity/sessions`;
  private content = '';
  private skill = '';
  private id: string | null = null;
  private creating = false;
  private busy = false;
  private enabled = false;
  private lastInteraction = 0;
  private lastTick = performance.now();
  private seconds = 0;
  private saved = 0;
  private day = '';
  private generation = 0;
  private revision = this.auth.authRevision();
  private readonly interact = (event: Event) => {
    if (!event.isTrusted || !this.enabled || document.visibilityState !== 'visible') return;
    const target = event.target;
    if (
      !(target instanceof Element) ||
      !target.closest('main, .vocab-page') ||
      target.closest('a, nav, header')
    )
      return;
    if (this.revision !== this.auth.authRevision()) return;
    this.lastInteraction = performance.now();
    this.ensureReceipt();
  };

  constructor() {
    for (const event of ['keydown', 'pointerdown', 'input'])
      document.addEventListener(event, this.interact, true);
    const timer = setInterval(() => this.tick(), 1000);
    this.destroy.onDestroy(() => {
      clearInterval(timer);
      for (const event of ['keydown', 'pointerdown', 'input'])
        document.removeEventListener(event, this.interact, true);
      this.flush();
      this.generation++;
    });
  }
  bind(
    skill: 'DICTATION' | 'SHADOWING' | 'VOCABULARY' | 'SPEAKING' | 'READING' | 'WRITING',
    content: string | number,
    enabled = true,
  ) {
    const ref = String(content);
    if (this.content !== ref || this.skill !== skill) {
      this.flush();
      this.generation++;
      this.content = ref;
      this.skill = skill;
      this.id = null;
      this.creating = false;
      this.seconds = 0;
      this.saved = 0;
      this.lastInteraction = 0;
    }
    this.enabled = enabled;
  }
  private today() {
    return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh' }).format(new Date());
  }
  private ensureReceipt() {
    if (this.id || this.creating || !this.auth.isAuthenticated() || !this.content) return;
    this.creating = true;
    const generation = this.generation;
    this.http
      .post<{ data: { id: string } }>(this.root, { skill: this.skill, contentRef: this.content })
      .subscribe({
        next: (response) => {
          if (generation !== this.generation) return;
          this.id = response.data.id;
          this.day = this.today();
          this.creating = false;
          this.lastTick = performance.now();
        },
        error: () => {
          if (generation === this.generation) this.creating = false;
        },
      });
  }
  private tick() {
    const now = performance.now();
    if (this.revision !== this.auth.authRevision()) {
      this.revision = this.auth.authRevision();
      this.generation++;
      this.id = null;
      this.creating = false;
      this.seconds = 0;
      this.saved = 0;
      this.lastInteraction = 0;
    }
    const delta = Math.min((now - this.lastTick) / 1000, 2);
    this.lastTick = now;
    if (this.id && this.day !== this.today()) {
      this.flush();
      this.generation++;
      this.id = null;
      this.seconds = 0;
      this.saved = 0;
    }
    if (
      !this.enabled ||
      !this.id ||
      !this.auth.isAuthenticated() ||
      document.visibilityState !== 'visible' ||
      !document.hasFocus() ||
      now - this.lastInteraction > 30000
    )
      return;
    // A focused page is the only clock owner; hidden/background tabs never accrue time.
    this.seconds = Math.min(14400, this.seconds + delta);
    if (Math.floor(this.seconds) - this.saved >= 10) this.flush();
  }
  private flush() {
    if (!this.id || this.busy || Math.floor(this.seconds) <= this.saved) return;
    const id = this.id,
      total = Math.floor(this.seconds);
    this.busy = true;
    this.http
      .put<{
        data: { activeSeconds: number; processedSeconds: number };
      }>(`${this.root}/${id}`, { activeSeconds: total }, { keepalive: true })
      .subscribe({
        next: (response) => {
          // The server may credit less than reported (overlap/offline delay). Acknowledge
          // processed cumulative seconds, never resend rejected seconds as new activity.
          if (this.id === id) this.saved = Math.max(this.saved, response.data.processedSeconds);
          this.busy = false;
        },
        error: () => {
          this.busy = false;
        },
      });
  }
}
