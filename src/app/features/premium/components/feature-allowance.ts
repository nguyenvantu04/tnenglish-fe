import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { PlanAccessStore, UsageFeature } from '../services/plan-access.store';
import { StrokeIcon } from '../../../shared/components/stroke-icon/stroke-icon';

@Component({
  selector: 'app-feature-allowance',
  imports: [DatePipe, RouterLink, TranslocoDirective, StrokeIcon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block min-w-0' },
  template: `
    <aside
      *transloco="let t"
      class="rounded-xl border border-[var(--hairline-strong)] bg-[var(--color-surface)] p-4"
      [attr.aria-label]="t('aiAllowance.features.' + feature())"
      [attr.aria-busy]="access.loading()"
    >
      <div class="flex flex-wrap items-center justify-between gap-3">
        <p class="text-sm font-semibold tabular-nums" role="status">
          @if (access.loading()) {
            {{ t('learnerUsage.checking') }}
          } @else if (state() === 'ready') {
            {{ t('learnerUsage.left', { amount: amount(row()?.remaining ?? null) }) }}
          } @else {
            {{ t('learnerUsage.state.' + state()) }}
          }
        </p>
        <!-- A new tab preserves the editor/session and native-dialog state in this tab. -->
        <a
          routerLink="/home/plan-usage"
          target="_blank"
          rel="noopener"
          class="inline-flex items-center gap-2 rounded-lg text-xs font-semibold text-[var(--color-brand-600)]"
          [attr.aria-label]="t('learnerUsage.detailsNewTab')"
          >{{ t('learnerUsage.details') }}<app-stroke-icon name="arrow-right" iconClass="h-4 w-4"
        /></a>
      </div>
      @if (
        !access.loading() &&
        (state() === 'exhausted' || state() === 'blocked' || state() === 'unknown')
      ) {
        <p class="mt-2 text-xs leading-5 text-[var(--color-on-surface-muted)]">
          {{ t('learnerUsage.stateHint.' + state()) }}
        </p>
      }
      @if (row(); as usage) {
        @if (state() === 'exhausted' || state() === 'ready') {
          <p class="mt-2 text-xs tabular-nums text-[var(--color-on-surface-muted)]">
            {{ t('planUsage.resets') }}: {{ usage.resetsAt | date: 'dd/MM HH:mm' }}
          </p>
        }
        @if (usage.bonus > 0) {
          <p class="mt-2 text-xs tabular-nums text-[var(--color-on-surface-muted)]">
            {{ t('learnerUsage.extra', { amount: amount(usage.bonus) }) }} ·
            {{ t('learnerUsage.until') }} {{ usage.resetsAt | date: 'dd/MM HH:mm' }}
          </p>
        }
      }
      @if (!access.loading() && state() === 'exhausted' && access.canUpgrade(feature())) {
        <a
          routerLink="/home/premium"
          target="_blank"
          rel="noopener"
          class="btn-secondary mt-3"
          [attr.aria-label]="t('learnerUsage.compareNewTab')"
          >{{ t('learnerUsage.compare') }}</a
        >
      } @else if (state() === 'unknown') {
        <button
          type="button"
          class="btn-secondary btn-secondary-compact mt-3"
          [attr.aria-disabled]="access.loading()"
          (click)="!access.loading() && access.refreshUsage()"
        >
          {{ t('planUsage.refresh') }}
        </button>
      }
    </aside>
  `,
})
export class FeatureAllowance {
  readonly feature = input.required<UsageFeature>();
  readonly access = inject(PlanAccessStore);
  private readonly language = inject(TranslocoService);
  readonly row = computed(() => this.access.row(this.feature()));
  readonly state = computed(() => this.access.state(this.feature()));
  constructor() {
    this.access.ensure();
  }
  amount(value: number | null): string {
    if (value === null || !Number.isFinite(value)) return '—';
    if (this.feature() === 'speaking.practice')
      return this.language.translate('planUsage.minutesSeconds', {
        minutes: Math.floor(value / 60),
        seconds: value % 60,
      });
    return this.language.translate('learnerUsage.operations', { count: value });
  }
}
