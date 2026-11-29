import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  HostListener,
  computed,
  effect,
  inject,
  input,
  output,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { NgSelectComponent, NgOptionComponent } from '@ng-select/ng-select';
import { DropdownDefaultsDirective } from '../../../shared/directives/dropdown-defaults';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { DialogModule } from 'primeng/dialog';
import { ButtonModule } from 'primeng/button';
import { StrokeIcon } from '../../../shared/components/stroke-icon/stroke-icon';
import { ToastService } from '../../../shared/services/toast.service';
import { WordlistApi } from '../api/wordlist.api';
import { PersonalWordSet, SavedWordDto, UpdateWordRequest } from '../api/wordlist.models';
import { WORDLIST_EXAMPLES } from '../services/wordlist-examples';
import { WordlistStore, cleanSelectedWord } from '../services/wordlist-store';
import { isCapturableWord } from '../capture/word-capture.service';
import { Subject, Subscription, debounceTime, timeout } from 'rxjs';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { AuthService } from '../../../core/services/auth.service';
import { validWordImage, wordImageUrl } from '../services/word-image-url';

@Component({
  selector: 'app-wordlist-add-dialog',
  standalone: true,
  imports: [
    FormsModule,
    TranslocoDirective,
    DialogModule,
    ButtonModule,
    StrokeIcon,
    NgSelectComponent,
    NgOptionComponent,
    DropdownDefaultsDirective,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './wordlist-add-dialog.html',
  styleUrl: './wordlist-add-dialog.css',
})
export class WordlistAddDialog {
  readonly visible = input(false);
  readonly editWord = input<SavedWordDto | null>(null);
  readonly setId = input<number | null>(null);
  readonly sets = input<PersonalWordSet[]>([]);
  readonly targetSetId = signal<number | null>(null);
  readonly examples = WORDLIST_EXAMPLES;
  private readonly autofilled = new Map<string, string>();
  private readonly targetSelect = viewChild<NgSelectComponent>('targetSelect');
  readonly targetKeyDown = (event: KeyboardEvent): boolean =>
    event.key !== 'Escape' || !!this.targetSelect()?.isOpen();
  readonly closed = output<void>();
  readonly saved = output<SavedWordDto>();

  private readonly api = inject(WordlistApi);
  private readonly store = inject(WordlistStore);
  private readonly toast = inject(ToastService);
  private readonly transloco = inject(TranslocoService);
  private readonly auth = inject(AuthService);
  private readonly destroy = inject(DestroyRef);
  private lookupRequest?: Subscription;
  private operation?: Subscription;
  private generation = 0;
  private returnFocus: HTMLElement | null = null;
  private readonly uploads = new Set<string>();
  readonly imageUrl = signal('');
  readonly imageFailed = signal(false);
  readonly uploading = signal(false);
  readonly imageError = signal<string | null>(null);
  readonly imagePreview = computed(() => wordImageUrl(this.imageUrl()));
  readonly busy = computed(() => this.saving() || this.uploading());

  readonly wordInput = viewChild<ElementRef<HTMLInputElement>>('wordInputEl');
  readonly meaningInput = viewChild<ElementRef<HTMLInputElement>>('meaningInputEl');
  private readonly posSelect = viewChild<NgSelectComponent>('posSelect');
  readonly posKeyDown = (event: KeyboardEvent): boolean =>
    event.key !== 'Escape' || !!this.posSelect()?.isOpen();

  readonly isEdit = computed(() => !!this.editWord());
  readonly word = signal('');
  readonly meaning = signal('');
  readonly pronunciation = signal('');
  readonly partOfSpeech = signal('');
  readonly contextSentence = signal('');
  readonly note = signal('');

  readonly saving = signal(false);
  readonly lookingUp = signal(false);
  readonly foundInCatalog = signal(false);
  readonly wordError = signal<string | null>(null);

  private readonly lookup$ = new Subject<string>();

  readonly posOptions = [
    'noun',
    'verb',
    'adjective',
    'adverb',
    'phrase',
    'preposition',
    'other',
  ] as const;
  readonly customPartOfSpeech = computed(() => {
    const value = this.partOfSpeech();
    return value && !this.posOptions.some((option) => option === value) ? value : null;
  });

  constructor() {
    this.lookup$
      .pipe(debounceTime(350), takeUntilDestroyed(this.destroy))
      .subscribe((query) => this.performLookup(query));

    effect(() => {
      const visible = this.visible();
      const editing = this.editWord();
      this.auth.authRevision();
      untracked(() => {
        this.generation++;
        this.operation?.unsubscribe();
        this.lookupRequest?.unsubscribe();
        this.cleanupUploads();
        this.uploading.set(false);
        if (
          visible &&
          document.activeElement instanceof HTMLElement &&
          !document.activeElement.closest('[role="dialog"]')
        ) {
          this.returnFocus = document.activeElement;
        }
        if (!visible) {
          this.resetForm();
          return;
        }
        this.targetSetId.set(this.setId());
        if (editing) {
          this.word.set(editing.word);
          this.meaning.set(editing.meaning ?? '');
          this.pronunciation.set(editing.pronunciation ?? '');
          this.partOfSpeech.set(editing.partOfSpeech ?? '');
          this.contextSentence.set(editing.contextSentence ?? '');
          this.note.set(editing.note ?? '');
          this.imageUrl.set(editing.imageUrl ?? '');
          this.imageFailed.set(false);
          this.imageError.set(null);
          this.saving.set(false);
          this.foundInCatalog.set(false);
          setTimeout(() => this.meaningInput()?.nativeElement.focus({ preventScroll: true }), 50);
        } else {
          this.resetForm();
          setTimeout(() => this.wordInput()?.nativeElement.focus({ preventScroll: true }), 50);
        }
      });
    });
    this.destroy.onDestroy(() => this.cleanupUploads());
  }

  @HostListener('document:keydown.escape', ['$event'])
  onEscape(event: Event): void {
    if (!this.visible() || this.busy() || event.defaultPrevented) return;
    event.preventDefault();
    this.close();
  }

  onWordChange(val: string): void {
    this.lookupRequest?.unsubscribe();
    this.lookingUp.set(false);
    if (cleanSelectedWord(val) !== cleanSelectedWord(this.word())) {
      for (const [key, field] of Object.entries({
        meaning: this.meaning,
        pronunciation: this.pronunciation,
        partOfSpeech: this.partOfSpeech,
        contextSentence: this.contextSentence,
        imageUrl: this.imageUrl,
      })) {
        if (field() === this.autofilled.get(key)) field.set('');
      }
      this.autofilled.clear();
    }
    this.foundInCatalog.set(false);
    this.word.set(val);
    this.wordError.set(null);
    if (!this.isEdit()) {
      const cleaned = cleanSelectedWord(val);
      if (cleaned.length >= 2) {
        this.lookup$.next(cleaned);
      } else {
        this.foundInCatalog.set(false);
      }
    }
  }

  private performLookup(cleanWord: string): void {
    if (!this.visible() || this.isEdit() || cleanSelectedWord(this.word()) !== cleanWord) return;
    const generation = this.generation;
    this.lookingUp.set(true);
    this.lookupRequest = this.api
      .lookup(cleanWord)
      .pipe(takeUntilDestroyed(this.destroy))
      .subscribe({
        next: (res) => {
          if (generation !== this.generation || cleanSelectedWord(this.word()) !== cleanWord)
            return;
          this.lookingUp.set(false);
          if (res.catalog) {
            this.foundInCatalog.set(true);
            // Chỉ bổ sung ô trống; nhớ giá trị gợi ý để không giữ nhầm nội dung khi đổi từ.
            for (const [key, field] of Object.entries({
              meaning: this.meaning,
              pronunciation: this.pronunciation,
              partOfSpeech: this.partOfSpeech,
              contextSentence: this.contextSentence,
              imageUrl: this.imageUrl,
            })) {
              const value = res.catalog[key as keyof typeof res.catalog];
              if (
                !field().trim() &&
                typeof value === 'string' &&
                value &&
                (key !== 'imageUrl' || validWordImage(value))
              ) {
                field.set(value);
                this.autofilled.set(key, value);
              }
            }
          } else {
            this.foundInCatalog.set(false);
          }
        },
        error: () => {
          this.lookingUp.set(false);
        },
      });
  }

  useExample(example: (typeof WORDLIST_EXAMPLES)[number]): void {
    if (this.busy() || this.isEdit()) return;
    this.lookupRequest?.unsubscribe();
    this.lookingUp.set(false);
    this.word.set(example.word);
    this.meaning.set(example.meaning);
    this.pronunciation.set(example.pronunciation);
    this.partOfSpeech.set(example.partOfSpeech);
    this.contextSentence.set(example.contextSentence);
    this.note.set(example.note);
    this.setImage(example.imageUrl);
    this.autofilled.clear();
    this.wordError.set(null);
    this.foundInCatalog.set(false);
  }

  setImage(value: string): void {
    this.imageUrl.set(value);
    this.imageFailed.set(false);
    this.imageError.set(
      value.trim() && !validWordImage(value) ? 'wordlist.images.invalidUrl' : null,
    );
  }

  uploadImage(event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file || this.busy()) return;
    if (
      !['image/jpeg', 'image/png', 'image/gif'].includes(file.type) ||
      file.size > 5 * 1024 * 1024
    ) {
      this.imageError.set('wordlist.images.invalidFile');
      return;
    }
    const generation = this.generation;
    this.uploading.set(true);
    this.imageError.set(null);
    this.operation = this.api
      .uploadImage(file)
      .pipe(timeout(20000), takeUntilDestroyed(this.destroy))
      .subscribe({
        next: (url) => {
          if (generation !== this.generation) return;
          this.uploads.add(url);
          this.setImage(url);
          this.uploading.set(false);
        },
        error: () => {
          this.uploading.set(false);
          this.imageError.set('wordlist.images.uploadError');
        },
      });
  }

  private cleanupUploads(retain?: string | null): void {
    for (const url of this.uploads) {
      if (url !== retain)
        this.api.removeUnusedImage(url).subscribe({
          error: () => {
            /* Referenced assets are retained by server. */
          },
        });
    }
    this.uploads.clear();
  }

  close(): void {
    if (this.busy()) return;
    this.closed.emit();
    setTimeout(
      () => this.returnFocus?.isConnected && this.returnFocus.focus({ preventScroll: true }),
    );
  }

  submit(addMore = false): void {
    if (this.busy() || !this.visible()) return;
    if (!validWordImage(this.imageUrl())) {
      this.imageError.set('wordlist.images.invalidUrl');
      return;
    }
    const generation = this.generation;
    const rawWord = this.word();
    const cleaned = cleanSelectedWord(rawWord);
    if (!this.isEdit() && (!cleaned || !isCapturableWord(cleaned))) {
      this.wordError.set(this.transloco.translate('wordlist.add.wordRequired'));
      this.wordInput()?.nativeElement.focus({ preventScroll: true });
      return;
    }
    this.wordError.set(null);
    this.saving.set(true);

    if (this.isEdit()) {
      const editing = this.editWord()!;
      const updateReq: UpdateWordRequest = {
        meaning: this.meaning().trim(),
        pronunciation: this.pronunciation().trim(),
        partOfSpeech: this.partOfSpeech().trim(),
        note: this.note().trim(),
        contextSentence: this.contextSentence().trim(),
        imageUrl: this.imageUrl().trim() || null,
        replaceImage: true,
      };
      this.operation = this.api
        .update(editing.id, updateReq)
        .pipe(takeUntilDestroyed(this.destroy))
        .subscribe({
          next: (updated) => {
            if (generation !== this.generation) return;
            this.cleanupUploads(updated.imageUrl);
            this.saving.set(false);
            this.toast.success(
              this.transloco.translate('wordlist.toast.updated', { word: updated.word }),
            );
            this.saved.emit(updated);
            this.close();
          },
          error: () => {
            this.saving.set(false);
            this.toast.error(this.transloco.translate('wordlist.errors.update'));
          },
        });
    } else {
      this.operation = this.api
        .save(
          {
            word: cleaned,
            meaning: this.meaning().trim() || null,
            pronunciation: this.pronunciation().trim() || null,
            partOfSpeech: this.partOfSpeech().trim() || null,
            note: this.note().trim() || null,
            contextSentence: this.contextSentence().trim() || null,
            source: 'MANUAL',
            imageUrl: this.imageUrl().trim() || null,
          },
          this.targetSetId(),
        )
        .pipe(takeUntilDestroyed(this.destroy))
        .subscribe({
          next: (res) => {
            if (generation !== this.generation) return;
            this.cleanupUploads(res.word.imageUrl);
            this.store.markSaved(res.word.word);
            this.store.refreshCounts();
            this.saving.set(false);
            this.toast.success(
              this.transloco.translate(
                res.created ? 'wordlist.capture.saved' : 'wordlist.capture.alreadySaved',
                { word: res.word.word },
              ),
            );
            this.saved.emit(res.word);
            if (addMore) {
              this.resetForm();
              this.wordInput()?.nativeElement.focus({ preventScroll: true });
            } else {
              this.close();
            }
          },
          error: (err) => {
            this.saving.set(false);
            this.toast.error(
              this.transloco.translate(
                err.domainCode === 'WORDLIST_FULL'
                  ? 'wordlist.errors.full'
                  : 'wordlist.errors.save',
              ),
            );
          },
        });
    }
  }

  private resetForm(): void {
    this.autofilled.clear();
    this.lookingUp.set(false);
    this.word.set('');
    this.meaning.set('');
    this.pronunciation.set('');
    this.partOfSpeech.set('');
    this.contextSentence.set('');
    this.note.set('');
    this.imageUrl.set('');
    this.imageFailed.set(false);
    this.imageError.set(null);
    this.wordError.set(null);
    this.foundInCatalog.set(false);
    this.saving.set(false);
  }
}
