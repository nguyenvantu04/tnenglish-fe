import { ChangeDetectionStrategy, Component, DestroyRef, inject, input, OnChanges, signal } from '@angular/core';
import { DatePipe, DecimalPipe } from '@angular/common';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { FormsModule } from '@angular/forms';
import { TranslocoDirective } from '@jsverse/transloco';
import { DialogModule } from 'primeng/dialog';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Subscription, timeout } from 'rxjs';
import { API_CONFIG } from '../../../../core/config/api.config';

interface Policy {
  feature: string; plan: string; dailyLimit: number | null; revision: number;
  baseline: number | null; observedAt: string | null; timezone: string;
}
interface Usage {
  feature: string; plan: string; timezone: string; period: string; resetsAt: string;
  baseline: number | null; limit: number | null; used: number | null; remaining: number | null;
  bonus: number; blocked: boolean; revision: number; state: string;
}
interface Audit {
  actor: string; action: string; feature: string; plan?: string;
  period_key?: string; before_value: string; after_value: string; reason: string; created_at: string;
}
interface Snapshot { policies?: Policy[]; features?: Usage[]; history: Audit[]; plan?: string; }
@Component({
  selector: 'app-admin-ai-allowances',
  imports: [TranslocoDirective, FormsModule, DatePipe, DecimalPipe, DialogModule],
  templateUrl: './admin-ai-allowances.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AdminAiAllowances implements OnChanges {
  readonly userId = input('');
  private readonly http = inject(HttpClient);
  private readonly destroy = inject(DestroyRef);
  private read?: Subscription;
  readonly data = signal<Snapshot | null>(null);
  readonly loading = signal(false);
  readonly error = signal('');
  readonly saved = signal(false);
  readonly busy = signal(false);
  readonly editing = signal<Policy | Usage | null>(null);
  amount: number | null = null;
  inherit = true;
  blocked = false;
  reason = '';
  private requestId = '';
  private attemptedPayload = '';
  private readonly base = `${API_CONFIG.baseUrl}/admin/ai-allowances`;

  constructor() { this.destroy.onDestroy(() => this.read?.unsubscribe()); }
  ngOnChanges(): void { this.load(); }
  ngOnInit(): void { if (!this.loading() && !this.data()) this.load(); }
  load(): void {
    if (this.busy()) return;
    this.read?.unsubscribe();
    this.loading.set(true); this.error.set('');
    this.data.set(null);
    this.read = this.http.get<Snapshot>(this.base + (this.userId() ? `/users/${encodeURIComponent(this.userId())}` : ''))
      .pipe(timeout(15000), takeUntilDestroyed(this.destroy)).subscribe({
        next: data => { this.data.set(data); this.loading.set(false); },
        error: () => { this.error.set('unavailable'); this.loading.set(false); },
      });
  }
  open(row: Policy | Usage): void {
    if (this.busy()) return;
    this.error.set(''); this.saved.set(false);
    this.amount = 'dailyLimit' in row ? row.dailyLimit : row.bonus;
    this.inherit = 'dailyLimit' in row && row.dailyLimit === null;
    this.blocked = 'blocked' in row && row.blocked;
    this.reason = ''; this.requestId = crypto.randomUUID(); this.attemptedPayload = '';
    this.editing.set(row);
  }
  close(): void { if (!this.busy()) this.editing.set(null); }
  canLeave(): boolean { return !this.busy() && this.editing() === null; }
  valid(): boolean {
    return (this.inherit && !this.userId() || Number.isSafeInteger(this.amount) && this.amount! >= 0 && this.amount! <= 1000000)
      && this.reason.trim().length >= 5 && this.reason.length <= 500 && !/[\u0000-\u001f\u007f]/.test(this.reason);
  }
  save(): void {
    const row = this.editing();
    if (!row || this.busy() || !this.valid()) return;
    const payload = this.userId() ? {
      feature: row.feature, bonus: this.amount, blocked: this.blocked,
      expectedRevision: row.revision, period: (row as Usage).period, reason: this.reason.trim(),
    } : {
      feature: row.feature, plan: row.plan, dailyLimit: this.inherit ? null : this.amount,
      expectedRevision: row.revision, reason: this.reason.trim(),
    };
    const fingerprint = JSON.stringify(payload);
    // Keep the same operation ID when retrying a lost response, never silently reapply a grant.
    if (this.attemptedPayload && fingerprint !== this.attemptedPayload) this.requestId = crypto.randomUUID();
    this.attemptedPayload = fingerprint;
    this.busy.set(true); this.error.set('');
    this.http.put(this.base + (this.userId() ? `/users/${encodeURIComponent(this.userId())}` : '/policies'),
      { ...payload, requestId: this.requestId }).pipe(timeout(15000), takeUntilDestroyed(this.destroy)).subscribe({
      next: () => { this.busy.set(false); this.editing.set(null); this.saved.set(true); this.load(); },
      error: (error: HttpErrorResponse) => {
        this.busy.set(false); this.error.set(error.status === 409 ? 'conflict' : 'saveError');
      },
    });
  }
}
