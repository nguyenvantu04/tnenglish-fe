import { ChangeDetectionStrategy, Component, inject, input, model, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { DialogModule } from 'primeng/dialog';
import { TranslocoDirective } from '@jsverse/transloco';
import { WordlistStore } from '../../wordlist/services/wordlist-store';
import { registerReadingTranslations } from '../reading.i18n';
import { isCapturableWord, trimContext } from '../../wordlist/capture/word-capture.service';

@Component({
  selector: 'app-reading-word-dialog',
  standalone: true,
  imports: [FormsModule, DialogModule, TranslocoDirective],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: ` <ng-container *transloco="let t"
    ><p-dialog
      [(visible)]="visible"
      [modal]="true"
      [header]="t('reading.saveWord')"
      [closeAriaLabel]="t('reading.close')"
      [closable]="!saving()"
      [closeOnEscape]="!saving()"
      [style]="{ width: '30rem', maxWidth: 'calc(100vw - 2rem)' }"
      (onShow)="prefill()"
      (onHide)="restoreFocus()"
    >
      <form (ngSubmit)="save()" class="space-y-4">
        <fieldset class="min-w-0 space-y-4" [disabled]="saving()">
          <div>
            <label for="reading-save-word" class="mb-2 block text-sm font-medium">{{
              t('reading.word')
            }}</label
            ><input
              id="reading-save-word"
              name="word"
              class="field-control w-full px-3 py-3"
              [(ngModel)]="word"
              maxlength="100"
              required
              [placeholder]="t('reading.wordPlaceholder')"
            />
          </div>
          <div>
            <label for="reading-save-context" class="mb-2 block text-sm font-medium">{{
              t('reading.context')
            }}</label
            ><textarea
              id="reading-save-context"
              name="context"
              class="field-control min-h-24 w-full px-3 py-3"
              [(ngModel)]="context"
              maxlength="1000"
              [placeholder]="t('reading.contextPlaceholder')"
            ></textarea>
          </div>
          <div>
            <label for="reading-save-meaning" class="mb-2 block text-sm font-medium">{{
              t('reading.meaning')
            }}</label
            ><input
              id="reading-save-meaning"
              name="meaning"
              class="field-control w-full px-3 py-3"
              [(ngModel)]="meaning"
              maxlength="1000"
              [placeholder]="t('reading.meaningPlaceholder')"
            />
          </div>
          @if (error()) {
            <p role="alert" class="text-sm text-[var(--color-danger-600)]">
              {{ t('reading.wordError') }}
            </p>
          }
          @if (saved()) {
            <p role="status" class="text-sm text-[var(--color-success-700)]">
              {{ t('reading.wordSaved') }}
            </p>
          }
          <div class="flex flex-wrap justify-end gap-3 pt-2">
            <button type="button" class="btn-secondary" (click)="visible.set(false)">
              {{ t('reading.close') }}</button
            ><button type="submit" class="btn-primary" [disabled]="saving() || !valid()">
              {{ t(saving() ? 'reading.saving' : 'reading.saveWord') }}
            </button>
          </div>
        </fieldset>
      </form>
    </p-dialog></ng-container
  >`,
})
export class ReadingWordDialog {
  readonly i18n = registerReadingTranslations();
  private readonly store = inject(WordlistStore);
  readonly visible = model(false);
  readonly sourceRef = input.required<string>();
  word = '';
  context = '';
  meaning = '';
  readonly error = signal(false);
  readonly saved = signal(false);
  readonly saving = signal(false);
  private selection = '';
  private selectionContext = '';
  private returnFocus: HTMLElement | null = null;
  captureSelection() {
    const active = document.activeElement;
    this.returnFocus =
      active instanceof HTMLElement && active !== document.body
        ? active
        : document.querySelector<HTMLElement>('[data-reading-word-trigger]');
    const selected = window.getSelection();
    const paragraph = selected?.anchorNode?.parentElement?.closest('app-reading-passage p');
    const inPassage =
      !!paragraph && !!selected?.focusNode && paragraph.contains(selected.focusNode);
    this.selection = inPassage ? (selected?.toString().trim() ?? '') : '';
    this.selectionContext = inPassage ? (paragraph?.textContent ?? '') : '';
  }
  restoreFocus() {
    if (this.returnFocus?.isConnected) this.returnFocus.focus({ preventScroll: true });
    this.returnFocus = null;
  }
  prefill() {
    this.word = isCapturableWord(this.selection) ? this.selection : '';
    this.context = trimContext(this.selectionContext, this.word) ?? '';
    this.meaning = '';
    this.error.set(false);
    this.saved.set(false);
  }
  valid() {
    return isCapturableWord(this.word.trim());
  }
  save() {
    if (this.saving() || !this.valid()) return;
    this.saving.set(true);
    this.error.set(false);
    this.saved.set(false);
    this.store
      .save({
        word: this.word.trim(),
        contextSentence: this.context.trim() || null,
        meaning: this.meaning.trim() || null,
        source: 'READING',
        sourceRef: this.sourceRef(),
      })
      .subscribe({
        next: () => {
          this.saving.set(false);
          this.saved.set(true);
        },
        error: () => {
          this.saving.set(false);
          this.error.set(true);
        },
      });
  }
}
