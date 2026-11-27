import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { TranslocoDirective } from '@jsverse/transloco';
import { ButtonModule } from 'primeng/button';
import { InputText } from 'primeng/inputtext';
import { StudyFlashcard } from './study-flashcard';
import { SessionViewDto } from '../api/vocabulary-next.models';
import { SessionFeedback } from './session-feedback';

@Component({
  selector: 'app-session-question',
  standalone: true,
  imports: [TranslocoDirective, ButtonModule, InputText, StudyFlashcard, SessionFeedback],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ng-container *transloco="let t">
      @if (flashcard()) {
        <app-study-flashcard
          [card]="card()"
          [revealed]="revealed()"
          [disabled]="disabled()"
          [allowSave]="allowSave()"
          [shortcutKey]="flashcardShortcutKey()"
          (reveal)="requestReveal()"
          (play)="play.emit($event)"
        />
      } @else {
        <article class="app-card mt-6 rounded-xl p-6 sm:p-10">
          <p class="mb-4 text-sm font-semibold text-[var(--color-brand-600)]">
            {{ t('vocabNext.modes.' + mode()) }}
          </p>
          @if (mode() === 'LISTENING') {
            <div class="mb-4 flex flex-wrap items-center gap-3">
              <h1 class="text-sm font-medium">{{ t('vocabNext.player.listenPrompt') }}</h1>
              <button
                pButton
                [outlined]="true"
                size="small"
                type="button"
                class="relative h-8 before:absolute before:-inset-2 before:content-['']"
                [disabled]="disabled()"
                (click)="listen.emit()"
              >
                {{ t('vocabNext.player.listenAgain') }}
              </button>
            </div>
            @if (audioError()) {
              <p class="banner-error mt-3" role="alert">
                {{ t('vocabNext.player.audioUnavailable') }}
              </p>
            }
          } @else {
            <h1 class="font-display break-words text-3xl sm:text-4xl">{{ card().prompt }}</h1>
            @if (mode() === 'FLASHCARD' && card().ipa) {
              <p class="font-ipa mt-2 text-[var(--color-on-surface-muted)]">{{ card().ipa }}</p>
            }
          }

          @if (typing() && !revealed()) {
            <form class="mt-4" (submit)="$event.preventDefault(); submit()">
              <input
                pInputText
                class="w-full"
                [attr.aria-label]="
                  t(
                    mode() === 'CLOZE'
                      ? 'vocabNext.player.clozePlaceholder'
                      : 'vocabNext.player.typePlaceholder'
                  )
                "
                [placeholder]="
                  t(
                    mode() === 'CLOZE'
                      ? 'vocabNext.player.clozePlaceholder'
                      : 'vocabNext.player.typePlaceholder'
                  )
                "
                [disabled]="disabled()"
                maxlength="255"
                enterkeyhint="done"
                [value]="typedInput()"
                (input)="onInput($event)"
                autocomplete="off"
                autocapitalize="off"
                spellcheck="false"
              />
            </form>
          }

          @if (revealed()) {
            @if (card().checkOutcome) {
              <app-session-feedback [outcome]="card().checkOutcome!" [answer]="card().userAnswer" />
            }
            <p class="mt-4 break-words text-2xl font-bold" data-answer>{{ card().answer }}</p>
            @if (mode() !== 'FLASHCARD' && card().ipa) {
              <p class="font-ipa text-[var(--color-on-surface-muted)]">{{ card().ipa }}</p>
            }
            @if (card().example) {
              <p class="mt-2 text-sm">{{ card().example }}</p>
            }
            @if (card().imageUrl) {
              <div
                class="mt-3 flex h-40 w-full items-center justify-center overflow-hidden rounded-lg bg-[var(--color-surface-container)]"
              >
                <img
                  class="max-h-36 max-w-full object-contain"
                  [src]="card().imageUrl"
                  alt=""
                  referrerpolicy="no-referrer"
                />
              </div>
            }
            @if (card().audioUrl && mode() !== 'LISTENING') {
              <button
                pButton
                [outlined]="true"
                size="small"
                type="button"
                class="relative mt-3 h-8 before:absolute before:-inset-2 before:content-['']"
                [disabled]="disabled()"
                (click)="play.emit(card().audioUrl!)"
              >
                {{ t('vocabNext.player.play') }}
              </button>
            }
          }
        </article>
      }
    </ng-container>
  `,
})
export class SessionQuestion {
  readonly card = input.required<SessionViewDto>();
  readonly revealed = input(false);
  readonly disabled = input(false);
  readonly audioError = input(false);
  readonly allowSave = input(true);
  readonly flashcardShortcutKey = input('vocabNext.player.flashcardShortcut');
  readonly typedInput = input('');
  readonly typedInputChange = output<string>();
  readonly check = output<void>();
  readonly play = output<string>();
  readonly listen = output<void>();
  readonly reveal = output<void>();
  readonly mode = computed(() => this.card().itemMode ?? this.card().mode);
  readonly flashcard = computed(() => ['FLASHCARD', 'REVERSE'].includes(this.mode()));

  requestReveal(): void {
    if (!this.disabled() && !this.revealed()) this.reveal.emit();
  }

  readonly typing = computed(() => ['TYPING', 'LISTENING', 'CLOZE'].includes(this.mode()));

  submit(): void {
    if (!this.disabled() && !this.revealed() && this.typedInput().trim()) this.check.emit();
  }

  onInput(event: Event): void {
    if (this.disabled()) return;
    const target = event.target as HTMLInputElement | null;
    if (target) this.typedInputChange.emit(target.value);
  }
}
