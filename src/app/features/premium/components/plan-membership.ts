import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, inject, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslocoDirective } from '@jsverse/transloco';
import { StrokeIcon } from '../../../shared/components/stroke-icon/stroke-icon';
import { PlanAccessStore } from '../services/plan-access.store';

@Component({
  selector: 'app-plan-membership',
  imports: [TranslocoDirective, RouterLink, DatePipe, StrokeIcon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section
      *transloco="let t"
      class="app-card rounded-2xl p-4 sm:p-6"
      [class.border-[var(--color-gold-500)]]="access.isPremium()"
      [attr.aria-label]="t('premium.currentPlan')"
    >
      <div class="flex flex-wrap items-start justify-between gap-4">
        <div class="flex min-w-0 items-start gap-3">
          <span
            class="grid h-12 w-12 shrink-0 place-items-center rounded-xl bg-[var(--color-surface-muted)]"
            [class.text-[var(--color-gold-700)]]="access.isPremium()"
          >
            <app-stroke-icon [name]="access.isPremium() ? 'crown' : 'user'" iconClass="h-6 w-6" />
          </span>
          <div class="min-w-0">
            <p class="text-xs text-[var(--color-on-surface-muted)]">
              {{ t('premium.currentPlan') }}
            </p>
            <h2
              class="mt-1 font-display text-xl font-semibold"
              [class.text-[var(--color-gold-700)]]="access.isPremium()"
            >
              {{ t('learnerUsage.membership.' + access.membership()) }}
            </h2>
            @if (access.usage()?.premiumExpiresAt && access.membership() !== 'unknown') {
              <p class="mt-2 text-sm tabular-nums text-[var(--color-on-surface-muted)]">
                {{
                  t(
                    access.membership() === 'expired'
                      ? 'learnerUsage.endedAt'
                      : 'premium.expiresAtLabel'
                  )
                }}: {{ access.usage()?.premiumExpiresAt | date: 'dd/MM/yyyy HH:mm' }}
              </p>
            }
          </div>
        </div>
        @if (showActions() && (access.membership() === 'expired' || access.isPremium())) {
          <a routerLink="/home/premium" class="btn-secondary">{{ t('learnerUsage.renew') }}</a>
        } @else if (showActions() && access.membership() === 'free') {
          <a routerLink="/home/premium" class="btn-secondary">{{
            t('learnerUsage.viewBenefits')
          }}</a>
        }
      </div>
      <p class="mt-4 max-w-prose text-sm leading-6 text-[var(--color-on-surface-muted)]">
        {{ t('learnerUsage.membershipHint.' + access.membership()) }}
      </p>
      @if (
        access.membership() === 'expired' ||
        access.membership() === 'expiring' ||
        access.isPremium()
      ) {
        <p class="mt-3 text-xs leading-5 text-[var(--color-on-surface-muted)]">
          {{ t('learnerUsage.renewalHint') }}
        </p>
      }
    </section>
  `,
})
export class PlanMembership {
  readonly access = inject(PlanAccessStore);
  readonly showActions = input(true);
}
