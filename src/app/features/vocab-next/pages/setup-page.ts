import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { TranslocoDirective } from '@jsverse/transloco';
import { StudyIdentity } from '../auth/study-identity';
import { SessionStudyStore } from '../session/session-study.store';

const MODES = ['FLASHCARD', 'TYPING', 'LISTENING', 'REVERSE', 'CLOZE', 'MIXED'] as const;

@Component({
  selector: 'app-vocab-setup',
  standalone: true,
  imports: [FormsModule, RouterLink, TranslocoDirective],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="mx-auto max-w-3xl px-4 py-8" *transloco="let t">
      <a class="text-sm text-[var(--color-brand-600)]" [routerLink]="backLink()">{{
        t('vocabNext.common.back')
      }}</a>
      <h1 class="mt-3 font-display text-3xl">{{ t('vocabNext.setup.title') }}</h1>
      <p class="mt-2 text-[var(--color-on-surface-muted)]">{{ t('vocabNext.setup.limitNote') }}</p>
      <fieldset class="mt-6">
        <legend class="font-display text-lg">{{ t('vocabNext.setup.mode') }}</legend>
        <div class="mt-3 grid gap-3 sm:grid-cols-2">
          @for (mode of modes; track mode) {
            <label
              class="app-card flex min-h-11 items-start gap-3 rounded-[12px] p-3"
              [class.opacity-60]="!available(mode)"
            >
              <input
                type="radio"
                name="studyMode"
                [value]="mode"
                [(ngModel)]="selectedMode"
                [disabled]="!available(mode)"
              />
              <span>
                <span class="block font-medium">{{ t('vocabNext.modes.' + mode) }}</span>
                @if (!available(mode)) {
                  <span class="text-sm text-[var(--color-on-surface-muted)]">{{
                    t('vocabNext.setup.modeLater')
                  }}</span>
                }
              </span>
            </label>
          }
        </div>
      </fieldset>
      <fieldset class="mt-6">
        <legend class="font-display text-lg">{{ t('vocabNext.setup.intent') }}</legend>
        <div class="mt-3 grid grid-cols-2 rounded-[12px] bg-[var(--color-surface-bright)] p-1">
          <label class="min-h-11 px-3 py-2 text-center"
            ><input type="radio" name="intent" value="SRS" [(ngModel)]="intent" />
            {{ t('vocabNext.setup.srs') }}</label
          >
          <label class="min-h-11 px-3 py-2 text-center"
            ><input type="radio" name="intent" value="CRAM" [(ngModel)]="intent" />
            {{ t('vocabNext.setup.cram') }}</label
          >
        </div>
        @if (intent === 'CRAM') {
          <p class="mt-2 text-sm text-[var(--color-on-surface-muted)]">
            {{ t('vocabNext.setup.cramCap') }}
          </p>
        }
      </fieldset>
      <button
        type="button"
        class="btn-primary mt-6 min-h-11"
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
                ? 'vocabNext.errors.validation'
                : store.state().phase === 'DEPENDENCY'
                  ? 'vocabNext.errors.dependency'
                  : 'vocabNext.errors.generic'
            )
          }}
        </p>
        <button type="button" class="btn-primary mt-3 min-h-11" (click)="store.retry()">
          {{ t('vocabNext.player.retry') }}
        </button>
      }
    </section>
  `,
})
export class SetupPage {
  readonly store = inject(SessionStudyStore);
  private readonly identity = inject(StudyIdentity);
  private readonly route = inject(ActivatedRoute);
  readonly modes = MODES;
  selectedMode: 'FLASHCARD' | 'TYPING' | 'LISTENING' | 'REVERSE' | 'CLOZE' | 'MIXED' = 'FLASHCARD';
  intent: 'SRS' | 'CRAM' = 'SRS';

  available(mode: string): boolean {
    return mode === 'FLASHCARD' || mode === 'REVERSE';
  }

  backLink(): string[] {
    const slug = this.route.snapshot.paramMap.get('slug');
    return slug ? ['/vocab', slug] : ['/vocab'];
  }

  start(): void {
    if (!this.identity.userId()) return;
    const source = this.route.snapshot.data['source'] === 'DAILY_DUE' ? 'DAILY_DUE' : 'WORD_SET';
    const rawId = this.route.snapshot.paramMap.get('wordSetId');
    const sourceId = source === 'WORD_SET' ? Number(rawId) : null;
    this.store.create({
      source,
      sourceId,
      intent: this.intent,
      mode: this.selectedMode,
      limit: 20,
      seed: 1,
    });
  }
}
