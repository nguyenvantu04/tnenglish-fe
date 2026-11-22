import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { TranslocoDirective } from '@jsverse/transloco';
import { RadioButton } from 'primeng/radiobutton';
import { SelectButton } from 'primeng/selectbutton';
import { ButtonModule } from 'primeng/button';
import { CardModule } from 'primeng/card';
import { StudyIdentity } from '../auth/study-identity';
import { SessionStudyStore } from '../session/session-study.store';

const MODES = ['FLASHCARD', 'TYPING', 'LISTENING', 'REVERSE', 'CLOZE', 'MIXED'] as const;

@Component({
  selector: 'app-vocab-setup',
  standalone: true,
  providers: [SessionStudyStore],
  imports: [
    FormsModule,
    RouterLink,
    TranslocoDirective,
    RadioButton,
    SelectButton,
    ButtonModule,
    CardModule,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="vocab-page mx-auto max-w-3xl" *transloco="let t">
      <a class="text-sm text-[var(--color-brand-600)]" [routerLink]="backLink()">{{
        t('vocabNext.common.back')
      }}</a>
      <h1 class="mt-3 font-display text-3xl">{{ t('vocabNext.setup.title') }}</h1>
      <p class="mt-2 max-w-prose text-sm leading-6 text-[var(--color-on-surface-muted)]">
        {{ t('vocabNext.redesign.setupNote') }}
      </p>
      <p-card styleClass="mt-6">
        <fieldset>
          <legend class="font-display text-lg">{{ t('vocabNext.setup.mode') }}</legend>
          <div class="mt-3 grid gap-3 sm:grid-cols-2">
            @for (mode of activeModes; track mode) {
              <label
                class="flex cursor-pointer items-start gap-3 rounded-lg border border-[var(--hairline-strong)] p-4 has-checked:border-[var(--color-brand-600)] has-checked:bg-[var(--color-brand-50)]"
                [class.opacity-60]="!available(mode)"
              >
                <p-radiobutton
                  name="studyMode"
                  [value]="mode"
                  [(ngModel)]="selectedMode"
                  [ariaLabel]="t('vocabNext.modes.' + mode)"
                />
                <span>
                  <span class="block font-medium">{{ t('vocabNext.modes.' + mode) }}</span>
                  <span class="mt-1 block text-sm leading-6 text-[var(--color-on-surface-muted)]">{{
                    t('vocabNext.setup.descriptions.' + mode)
                  }}</span>
                  @if (!available(mode)) {
                    <span class="text-sm text-[var(--color-on-surface-muted)]">{{
                      t('vocabNext.setup.modeLater')
                    }}</span>
                  }
                </span>
              </label>
            }
          </div>
          <p class="mt-3 text-sm text-[var(--color-on-surface-muted)]" role="status">
            {{ t('vocabNext.setup.eligibilityNote') }}
          </p>
        </fieldset>
        <fieldset class="mt-6">
          <legend id="study-intent-label" class="font-display text-lg">
            {{ t('vocabNext.setup.intent') }}
          </legend>
          <p-selectbutton
            class="mt-3 flex"
            [options]="intentOptions"
            optionLabel="label"
            optionValue="value"
            [(ngModel)]="intent"
            [allowEmpty]="false"
            [fluid]="true"
            [pt]="choicePassThrough"
            ariaLabelledBy="study-intent-label"
          >
            <ng-template #item let-option>{{ t(option.label) }}</ng-template>
          </p-selectbutton>
          <p class="mt-3 text-sm leading-6 text-[var(--color-on-surface-muted)]" aria-live="polite">
            {{ t(intent === 'CRAM' ? 'vocabNext.setup.cramCap' : 'vocabNext.setup.srsNote') }}
          </p>
        </fieldset>
        <fieldset class="mt-7">
          <legend id="study-batch-label" class="font-display text-lg">
            {{ t('vocabNext.setup.batchTitle') }}
          </legend>
          <p-selectbutton
            class="mt-3 flex tabular-nums"
            [options]="batchSizes"
            [(ngModel)]="batchSize"
            [allowEmpty]="false"
            [fluid]="true"
            [pt]="choicePassThrough"
            ariaLabelledBy="study-batch-label"
          >
            <ng-template #item let-size>{{
              t('vocabNext.setup.batchWords', { count: size })
            }}</ng-template>
          </p-selectbutton>
          <p class="mt-2 text-sm text-[var(--color-on-surface-muted)]">
            {{ t('vocabNext.setup.batchNote') }}
          </p>
        </fieldset>
        @if (!identity.userId()) {
          <a pButton class="mt-6" routerLink="/auth" [queryParams]="{ next: loginNext() }">{{
            t('vocabNext.errors.login')
          }}</a>
        }
        <button
          pButton
          type="button"
          class="mt-6 min-h-11"
          [hidden]="!identity.userId()"
          [disabled]="store.state().phase === 'SUBMITTING'"
          (click)="start()"
        >
          {{ t('vocabNext.setup.start') }}
        </button>
        @if (store.state().phase === 'MAINTENANCE') {
          <p class="banner-error mt-4" role="alert">{{ t('vocabNext.errors.writesDisabled') }}</p>
        }
        @if (store.state().phase === 'UNAUTHORIZED') {
          <a
            class="mt-4 inline-flex text-[var(--color-brand-600)]"
            routerLink="/auth"
            [queryParams]="{ next: '/vocab' }"
            >{{ t('vocabNext.errors.login') }}</a
          >
        }
        @if (store.state().phase === 'PAYWALL') {
          <p class="banner-error mt-4" role="alert">{{ t('vocabNext.errors.premium') }}</p>
        }
        @if (store.state().phase === 'ACCOUNT_BLOCKED') {
          <p class="banner-error mt-4" role="alert">{{ t('vocabNext.errors.account') }}</p>
          <a
            class="mt-3 inline-flex text-[var(--color-brand-600)]"
            routerLink="/auth"
            [queryParams]="{ next: '/vocab' }"
            >{{ t('vocabNext.errors.login') }}</a
          >
        }
        @if (
          store.state().phase === 'VALIDATION' ||
          store.state().phase === 'DEPENDENCY' ||
          store.state().phase === 'ERROR'
        ) {
          <p class="banner-error mt-4" role="alert">
            {{
              t(
                store.state().phase === 'VALIDATION'
                  ? store.state().domainCode === 'INSUFFICIENT_ELIGIBLE_WORDS'
                    ? 'vocabNext.setup.insufficientModeWords'
                    : 'vocabNext.errors.validation'
                  : store.state().phase === 'DEPENDENCY'
                    ? 'vocabNext.errors.dependency'
                    : 'vocabNext.errors.generic'
              )
            }}
          </p>
          @if (store.state().domainCode !== 'INSUFFICIENT_ELIGIBLE_WORDS') {
            <button pButton type="button" class="mt-3" (click)="store.retry()">
              {{ t('vocabNext.player.retry') }}
            </button>
          }
        }
      </p-card>
    </section>
  `,
})
export class SetupPage {
  readonly store = inject(SessionStudyStore);
  readonly identity = inject(StudyIdentity);
  private readonly route = inject(ActivatedRoute);
  readonly modes = MODES;
  readonly activeModes = MODES;
  selectedMode: 'FLASHCARD' | 'TYPING' | 'LISTENING' | 'REVERSE' | 'CLOZE' | 'MIXED' = 'FLASHCARD';
  intent: 'SRS' | 'CRAM' = 'SRS';
  readonly suggestedLimit = Math.max(
    1,
    Math.min(20, Number(this.route.snapshot.queryParamMap.get('limit')) || 10),
  );
  readonly batchSizes = [...new Set([this.suggestedLimit, 10, 20])].sort((a, b) => a - b);
  readonly choicePassThrough = {
    pcToggleButton: {
      root: {
        class:
          'min-h-11 bg-[var(--color-surface-bright)] text-[var(--color-on-surface-muted)] border-[var(--hairline-strong)] aria-pressed:bg-[var(--color-brand-50)] aria-pressed:text-[var(--color-brand-700)] aria-pressed:border-[var(--color-brand-300)]',
      },
      content: { class: 'bg-transparent shadow-none' },
    },
  };
  readonly intentOptions = [
    { value: 'SRS', label: 'vocabNext.setup.srs' },
    { value: 'CRAM', label: 'vocabNext.setup.cram' },
  ];
  batchSize: number = this.suggestedLimit;

  available(mode: string): boolean {
    return MODES.some((supported) => supported === mode);
  }

  backLink(): string[] {
    const slug = this.route.snapshot.paramMap.get('slug');
    const id = this.route.snapshot.paramMap.get('wordSetId');
    return slug && id ? ['/vocab', slug, id] : slug ? ['/vocab', slug] : ['/vocab'];
  }

  loginNext(): string {
    if (this.route.snapshot.data['source'] === 'DAILY_DUE') return '/vocab/daily/setup';
    const slug = this.route.snapshot.paramMap.get('slug');
    const id = this.route.snapshot.paramMap.get('wordSetId');
    return slug && id
      ? `/vocab/${encodeURIComponent(slug)}/${encodeURIComponent(id)}/setup`
      : '/vocab';
  }

  start(): void {
    if (
      !this.identity.userId() ||
      !this.available(this.selectedMode) ||
      this.store.state().phase === 'SUBMITTING'
    )
      return;
    const source = this.route.snapshot.data['source'] === 'DAILY_DUE' ? 'DAILY_DUE' : 'WORD_SET';
    const rawId = this.route.snapshot.paramMap.get('wordSetId');
    const sourceId = source === 'WORD_SET' ? Number(rawId) : null;
    this.store.create({
      source,
      sourceId,
      intent: this.intent,
      mode: this.selectedMode,
      limit: this.batchSize,
      seed: 1,
    });
  }
}
