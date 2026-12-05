import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  inject,
  Injector,
  input,
  OnInit,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { DatePipe, DOCUMENT } from '@angular/common';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { FormsModule } from '@angular/forms';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { DialogModule } from 'primeng/dialog';
import { Subscription, timeout } from 'rxjs';
import { API_CONFIG } from '../../../../core/config/api.config';
import { StrokeIcon, StrokeIconName } from '../../../../shared/components/stroke-icon/stroke-icon';

export interface UserAllowance {
  feature: string;
  plan: string;
  timezone: string;
  period: string;
  resetsAt: string;
  baseline: number | null;
  limit: number | null;
  used: number | null;
  remaining: number | null;
  bonus: number;
  blocked: boolean;
  revision: number;
  state: string;
}

export interface UserAllowanceAudit {
  actor: string;
  feature: string;
  before_value: string;
  after_value: string;
  reason: string;
  created_at: string;
}

export interface UserAllowanceSnapshot {
  plan: string;
  features: UserAllowance[];
  history: UserAllowanceAudit[];
}

type EditMode = 'grant' | 'manage';
interface Adjustment {
  feature: string;
  bonus: number;
  blocked: boolean;
  expectedRevision: number;
  period: string;
  reason: string;
  requestId: string;
}
const MAX_ALLOWANCE = 1_000_000;

@Component({
  selector: 'app-admin-user-allowances',
  imports: [TranslocoDirective, FormsModule, DatePipe, DialogModule, StrokeIcon],
  templateUrl: './admin-user-allowances.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AdminUserAllowances implements OnInit {
  readonly user = input.required<{ id: string; email: string; userName: string }>();
  readonly closed = output<void>();
  private readonly http = inject(HttpClient);
  private readonly destroy = inject(DestroyRef);
  private readonly i18n = inject(TranslocoService);
  private readonly document = inject(DOCUMENT);
  private readonly injector = inject(Injector);
  private readonly amountInput = viewChild<ElementRef<HTMLInputElement>>('amountInput');
  private readonly overviewTitle = viewChild<ElementRef<HTMLElement>>('overviewTitle');
  private read?: Subscription;
  private trigger?: HTMLElement;
  private opener?: HTMLElement;
  private attempt: Adjustment | null = null;
  readonly data = signal<UserAllowanceSnapshot | null>(null);
  readonly loading = signal(false);
  readonly busy = signal(false);
  readonly error = signal('');
  readonly notice = signal('');
  readonly selected = signal<UserAllowance | null>(null);
  readonly mode = signal<EditMode>('grant');
  readonly uncertain = signal(false);
  amount: number | null = null;
  blocked = false;
  reason = '';

  constructor() {
    // Capture before PrimeNG's document listener so Escape returns from the editor,
    // rather than also closing the containing dialog in the same keystroke.
    const escape = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && this.selected()) this.onEscape(event);
    };
    this.document.addEventListener('keydown', escape, true);
    this.destroy.onDestroy(() => {
      this.document.removeEventListener('keydown', escape, true);
      this.read?.unsubscribe();
      queueMicrotask(() => {
        if (this.opener?.isConnected) this.opener.focus();
      });
    });
  }

  ngOnInit(): void {
    this.opener =
      this.document.activeElement instanceof HTMLElement ? this.document.activeElement : undefined;
    this.load();
  }

  private get endpoint(): string {
    return `${API_CONFIG.baseUrl}/admin/ai-allowances/users/${encodeURIComponent(this.user().id)}`;
  }

  load(): void {
    if (this.busy() || this.selected()) return;
    this.read?.unsubscribe();
    this.loading.set(true);
    this.error.set('');
    this.data.set(null);
    this.read = this.http
      .get<UserAllowanceSnapshot>(this.endpoint)
      .pipe(timeout(15_000), takeUntilDestroyed(this.destroy))
      .subscribe({
        next: (data) => {
          this.data.set(data);
          this.loading.set(false);
        },
        error: () => {
          this.loading.set(false);
          this.error.set('unavailable');
        },
      });
  }

  open(row: UserAllowance, mode: EditMode, event?: Event): void {
    if (this.busy() || this.selected() || (mode === 'grant' && !this.canGrant(row))) return;
    this.trigger = event?.currentTarget instanceof HTMLElement ? event.currentTarget : undefined;
    this.mode.set(mode);
    this.amount = mode === 'grant' ? null : row.bonus;
    this.blocked = row.blocked;
    this.reason = '';
    this.attempt = null;
    this.uncertain.set(false);
    this.error.set('');
    this.notice.set('');
    this.selected.set(row);
    afterNextRender(() => this.amountInput()?.nativeElement.focus(), { injector: this.injector });
  }

  canLeave(): boolean {
    return !this.busy() && !this.selected();
  }

  requestClose(): void {
    if (this.busy()) return;
    if (this.selected()) this.cancel();
    else this.closed.emit();
  }

  onEscape(event: Event): void {
    if (!this.selected()) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    this.cancel();
  }

  cancel(): void {
    if (this.busy()) return;
    const refresh = this.attempt !== null || this.error() === 'conflict';
    this.selected.set(null);
    this.amount = null;
    this.reason = '';
    this.blocked = false;
    this.attempt = null;
    this.uncertain.set(false);
    this.error.set('');
    if (refresh) {
      this.notice.set('reloaded');
      this.load();
    }
    afterNextRender(
      () => {
        const target = this.trigger?.isConnected
          ? this.trigger
          : this.overviewTitle()?.nativeElement;
        target?.focus();
      },
      { injector: this.injector },
    );
  }

  isSpeaking(row: UserAllowance): boolean {
    return row.feature === 'speaking.practice';
  }

  expired(row: UserAllowance): boolean {
    return !Number.isFinite(Date.parse(row.resetsAt)) || Date.parse(row.resetsAt) <= Date.now();
  }

  canGrant(row: UserAllowance): boolean {
    return !row.blocked && !this.expired(row) && this.maxAmount(row, 'grant') > 0;
  }

  maxAmount(row: UserAllowance, mode = this.mode()): number {
    if (mode === 'manage') return MAX_ALLOWANCE;
    const room = Math.max(0, Math.min(MAX_ALLOWANCE - row.bonus, MAX_ALLOWANCE - (row.limit ?? 0)));
    return this.isSpeaking(row) ? Math.floor(room / 60) : room;
  }

  presets(row: UserAllowance): number[] {
    return (this.isSpeaking(row) ? [5, 15, 30] : [5, 10, 20]).filter(
      (value) => value <= this.maxAmount(row),
    );
  }

  amountValid(): boolean {
    const row = this.selected();
    return (
      !!row &&
      Number.isSafeInteger(this.amount) &&
      this.amount! >= (this.mode() === 'grant' ? 1 : 0) &&
      this.amount! <= this.maxAmount(row)
    );
  }

  reasonValid(): boolean {
    return (
      this.reason.trim().length >= 5 &&
      this.reason.length <= 500 &&
      !/[\u0000-\u001f\u007f-\u009f]/.test(this.reason)
    );
  }

  nextBonus(): number | null {
    const row = this.selected();
    if (!row || !this.amountValid()) return null;
    return this.mode() === 'manage'
      ? this.amount!
      : row.bonus + this.amount! * (this.isSpeaking(row) ? 60 : 1);
  }

  nextLimit(): number | null {
    const row = this.selected();
    const bonus = this.nextBonus();
    if (!row || row.limit === null || bonus === null) return null;
    // A saturated limit does not reveal the underlying policy. Never invent it.
    if (row.limit === MAX_ALLOWANCE && bonus < row.bonus) return null;
    return Math.min(MAX_ALLOWANCE, row.limit - row.bonus + bonus);
  }

  nextRemaining(): number | null {
    const row = this.selected();
    const limit = this.nextLimit();
    if (!row || row.state !== 'AVAILABLE' || row.used === null || limit === null) return null;
    return this.blocked ? 0 : Math.max(0, limit - row.used);
  }

  valid(): boolean {
    const row = this.selected();
    return (
      !!row &&
      !this.expired(row) &&
      this.error() !== 'conflict' &&
      this.amountValid() &&
      this.reasonValid() &&
      (this.mode() !== 'grant' || this.canGrant(row)) &&
      (this.nextBonus() !== row.bonus || this.blocked !== row.blocked)
    );
  }

  save(): void {
    const row = this.selected();
    if (!row || this.busy()) return;
    // Retry the exact attempted operation, including its original revision and ID.
    if (!this.attempt && !this.valid()) return;
    this.attempt ??= {
      feature: row.feature,
      bonus: this.nextBonus()!,
      blocked: this.blocked,
      expectedRevision: row.revision,
      period: row.period,
      reason: this.reason.trim(),
      requestId: crypto.randomUUID(),
    };
    this.busy.set(true);
    this.error.set('');
    this.http
      .put(this.endpoint, this.attempt)
      .pipe(timeout(15_000), takeUntilDestroyed(this.destroy))
      .subscribe({
        next: () => {
          this.busy.set(false);
          this.selected.set(null);
          this.attempt = null;
          this.uncertain.set(false);
          this.amount = null;
          this.reason = '';
          this.notice.set('saved');
          this.load();
          afterNextRender(() => this.overviewTitle()?.nativeElement.focus(), {
            injector: this.injector,
          });
        },
        error: (error: HttpErrorResponse) => {
          this.busy.set(false);
          if (error.status === 409) {
            this.attempt = null;
            this.uncertain.set(false);
            this.error.set('conflict');
          } else {
            this.uncertain.set(true);
            this.error.set('saveError');
          }
        },
      });
  }

  formatNumber(value: number): string {
    return new Intl.NumberFormat(this.i18n.getActiveLang()).format(value);
  }

  formatAmount(value: number | null, feature: string): string {
    if (value === null) return this.i18n.translate('userAllowance.unknown');
    const number = (n: number) => this.formatNumber(n);
    if (feature !== 'speaking.practice') {
      return this.i18n.translate('userAllowance.usesCount', { count: number(value) });
    }
    const minutes = Math.floor(value / 60);
    const seconds = value % 60;
    if (!seconds)
      return this.i18n.translate('userAllowance.minutesCount', { count: number(minutes) });
    if (!minutes)
      return this.i18n.translate('userAllowance.secondsCount', { count: number(seconds) });
    return this.i18n.translate('userAllowance.duration', {
      minutes: number(minutes),
      seconds: number(seconds),
    });
  }

  grantLabel(row: UserAllowance): string {
    const amount = this.amountValid() ? this.amount! * (this.isSpeaking(row) ? 60 : 1) : null;
    return amount === null
      ? this.i18n.translate('userAllowance.grant')
      : this.i18n.translate('userAllowance.confirmGrant', {
          amount: this.formatAmount(amount, row.feature),
        });
  }

  icon(feature: string): StrokeIconName {
    switch (feature) {
      case 'speaking.practice':
        return 'mic';
      case 'writing.grading':
        return 'pen';
      case 'reading.explanation':
        return 'book';
      case 'vocabulary.context-reading':
        return 'file-text';
      default:
        return 'search';
    }
  }

  auditValue(value: string): { bonus: number | null; blocked: boolean | null } {
    const match = /^(\d+):(true|false)$/.exec(value);
    return match
      ? { bonus: Number(match[1]), blocked: match[2] === 'true' }
      : { bonus: null, blocked: null };
  }
}
