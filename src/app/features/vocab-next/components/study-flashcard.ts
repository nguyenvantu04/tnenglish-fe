import {
  afterRenderEffect,
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  ElementRef,
  inject,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { WordCaptureService } from '../../wordlist/capture/word-capture.service';
import { TranslocoDirective } from '@jsverse/transloco';
import { NebularFlipCard } from '../../../shared/vendor/nebular-flip-card/flip-card';
import { ButtonModule } from 'primeng/button';
import { StrokeIcon } from '../../../shared/components/stroke-icon/stroke-icon';
import { SessionViewDto } from '../api/vocabulary-next.models';

/** Quizlet-inspired presentation using Nebular's MIT-licensed flip-card. Server owns reveal. */
@Component({
  selector: 'app-study-flashcard',
  standalone: true,
  imports: [TranslocoDirective, NebularFlipCard, ButtonModule, StrokeIcon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section #flashcardHost class="mt-6" *transloco="let t">
      <div
        class="mb-3 flex items-center justify-between gap-3 text-sm text-[var(--color-on-surface-muted)]"
      >
        <span>{{ t('vocabNext.modes.' + (card().itemMode ?? card().mode)) }}</span>
        <span>{{
          t(
            flipped() !== ((card().itemMode ?? card().mode) === 'REVERSE')
              ? 'vocabNext.player.cardMeaning'
              : 'vocabNext.player.cardWord'
          )
        }}</span>
      </div>
      @for (occurrence of [card().occurrenceId]; track occurrence) {
        <app-nebular-flip-card
          class="tn-study-flashcard"
          [flipped]="flipped()"
          [attr.aria-busy]="disabled()"
        >
          <div flipFront [attr.aria-hidden]="flipped()" [attr.inert]="flipped() ? '' : null">
            <div class="tn-study-flashcard-surface">
              <button
                type="button"
                class="tn-study-flashcard-face"
                data-reveal
                [disabled]="disabled()"
                (click)="openAnswer()"
              >
                <span class="sr-only">{{ t('vocabNext.player.cardRecall') }}</span>
                <span
                  class="max-w-full font-display text-4xl font-medium leading-snug [overflow-wrap:anywhere] sm:text-5xl"
                  >{{ card().prompt }}</span
                >
                @if ((card().itemMode ?? card().mode) === 'FLASHCARD' && card().ipa) {
                  <span class="font-ipa mt-4 text-lg text-[var(--color-on-surface-muted)]">{{
                    card().ipa
                  }}</span>
                }
                <span
                  class="mt-10 inline-flex items-center gap-2 text-sm text-[var(--color-on-surface-muted)]"
                >
                  <app-stroke-icon name="refresh" />{{ t('vocabNext.player.tapToFlip') }}
                </span>
              </button>
              @if (card().audioUrl && (card().itemMode ?? card().mode) === 'FLASHCARD') {
                <button
                  pButton
                  [text]="true"
                  [rounded]="true"
                  type="button"
                  size="small"
                  class="absolute right-4 top-4 h-8 w-8 before:absolute before:-inset-2 before:content-['']"
                  [disabled]="disabled()"
                  [attr.aria-label]="t('vocabNext.player.play')"
                  (click)="play.emit(card().audioUrl!)"
                >
                  <app-stroke-icon name="volume" />
                </button>
              }
            </div>
          </div>
          <div flipBack [attr.aria-hidden]="!flipped()" [attr.inert]="!flipped() ? '' : null">
            <div class="tn-study-flashcard-surface">
              @if (revealed()) {
                <button
                  type="button"
                  class="tn-study-flashcard-face"
                  [disabled]="disabled()"
                  (click)="showFront.set(true)"
                >
                  <span
                    class="max-w-full font-display text-3xl font-medium leading-snug [overflow-wrap:anywhere] sm:text-4xl"
                    data-answer
                    >{{ card().answer }}</span
                  >
                  @if ((card().itemMode ?? card().mode) === 'REVERSE' && card().ipa) {
                    <span class="font-ipa mt-4 text-lg text-[var(--color-on-surface-muted)]">{{
                      card().ipa
                    }}</span>
                  }
                  @if (card().example) {
                    <span
                      class="mt-6 max-w-lg text-base leading-relaxed text-[var(--color-on-surface-muted)]"
                      >{{ card().example }}</span
                    >
                  }
                  @if (card().imageUrl) {
                    <img
                      class="mt-5 max-h-32 max-w-full rounded-xl object-contain"
                      [src]="card().imageUrl"
                      referrerpolicy="no-referrer"
                      alt=""
                    />
                  }
                  <span
                    class="mt-8 inline-flex items-center gap-2 text-sm text-[var(--color-on-surface-muted)]"
                  >
                    <app-stroke-icon name="refresh" />{{ t('vocabNext.player.backToQuestion') }}
                  </span>
                </button>
                @if (card().audioUrl) {
                  <button
                    pButton
                    [text]="true"
                    [rounded]="true"
                    type="button"
                    size="small"
                    class="absolute right-4 top-4 h-8 w-8 before:absolute before:-inset-2 before:content-['']"
                    [disabled]="disabled()"
                    [attr.aria-label]="t('vocabNext.player.play')"
                    (click)="play.emit(card().audioUrl!)"
                  >
                    <app-stroke-icon name="volume" />
                  </button>
                }
                @if (allowSave()) {
                  <button
                    pButton
                    [text]="true"
                    [rounded]="true"
                    type="button"
                    size="small"
                    class="absolute left-4 top-4 h-8 w-8 before:absolute before:-inset-2 before:content-['']"
                    [disabled]="disabled()"
                    [attr.aria-label]="t('wordlist.capture.saveWordAria', { word: cardWord() })"
                    [title]="t('wordlist.capture.saveChip')"
                    (click)="saveToWordlist($event)"
                  >
                    <app-stroke-icon name="bookmark" />
                  </button>
                }
              }
            </div>
          </div>
        </app-nebular-flip-card>
      }
      <p
        class="mt-4 flex items-center justify-center gap-2 text-xs text-[var(--color-on-surface-muted)]"
      >
        <app-stroke-icon name="keyboard" iconClass="h-4 w-4" />{{ t(shortcutKey()) }}
      </p>
    </section>
  `,
})
export class StudyFlashcard {
  readonly card = input.required<SessionViewDto>();
  readonly revealed = input(false);
  readonly disabled = input(false);
  readonly allowSave = input(true);
  readonly shortcutKey = input('vocabNext.player.flashcardShortcut');
  readonly reveal = output<void>();
  readonly play = output<string>();
  readonly showFront = signal(false);
  readonly flipped = computed(() => this.revealed() && !this.showFront());
  private readonly flipCard = viewChild<ElementRef<HTMLElement>>('flashcardHost');
  private readonly capture = inject(WordCaptureService);
  private readonly isReverse = computed(
    () => (this.card().itemMode ?? this.card().mode) === 'REVERSE',
  );
  /** Từ tiếng Anh của thẻ: FLASHCARD hỏi từ → nghĩa, REVERSE hỏi nghĩa → từ. */
  readonly cardWord = computed(
    () => (this.isReverse() ? this.card().answer : this.card().prompt) ?? '',
  );
  private readonly cardMeaning = computed(
    () => (this.isReverse() ? this.card().prompt : this.card().answer) ?? null,
  );

  saveToWordlist(event: MouseEvent): void {
    event.stopPropagation();
    const target = event.currentTarget as HTMLElement | null;
    const rect = target?.getBoundingClientRect();
    this.capture.open({
      word: this.cardWord(),
      meaning: this.cardMeaning(),
      pronunciation: this.card().ipa,
      context: this.card().example,
      source: 'VOCABULARY',
      sourceRef: this.card().vocabularyId === null ? null : String(this.card().vocabularyId),
      anchor: rect ? { x: rect.left + rect.width / 2, y: rect.top, bottom: rect.bottom } : null,
      mode: 'card',
      returnFocus: target,
    });
  }

  constructor() {
    effect(() => {
      void this.card().occurrenceId;
      this.revealed();
      this.showFront.set(false);
    });
    afterRenderEffect(() => {
      this.flipped();
      const host = this.flipCard()?.nativeElement;
      const active = host?.ownerDocument.activeElement;
      if (host && active && host.contains(active) && active.closest('[inert]')) {
        host
          .querySelector<HTMLButtonElement>(
            '[flipFront]:not([inert]) button, [flipBack]:not([inert]) button',
          )
          ?.focus();
      }
    });
  }

  openAnswer(): void {
    if (this.disabled()) return;
    if (this.revealed()) this.showFront.set(false);
    else this.reveal.emit();
  }
}
