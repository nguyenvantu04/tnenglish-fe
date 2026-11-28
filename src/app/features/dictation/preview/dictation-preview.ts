import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  HostListener,
  Injectable,
  Injector,
  afterNextRender,
  computed,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { NgTemplateOutlet } from '@angular/common';
import { CdkTrapFocus } from '@angular/cdk/a11y';
import { RouterLink } from '@angular/router';
import { TranslocoDirective, TranslocoService, provideTranslocoScope } from '@jsverse/transloco';
import { of } from 'rxjs';
import { HomeSidebarComponent } from '../../home/components/home-sidebar/home-sidebar';
import { UserService } from '../../user/services/user-service';
import { WordlistStore } from '../../wordlist/services/wordlist-store';
import { AuthService } from '../../../core/services/auth.service';
import { StrokeIcon } from '../../../shared/components/stroke-icon/stroke-icon';
import { YoutubePlayerComponent } from '../components/youtube-player/youtube-player';
import {
  DICTATION_PREVIEW_EN,
  DICTATION_PREVIEW_GLOSSARY,
  DICTATION_PREVIEW_KEY_VOCAB,
  DICTATION_PREVIEW_RELATED,
  DICTATION_PREVIEW_SENTENCES,
  DICTATION_PREVIEW_VI,
} from './dictation-preview.i18n';

type FeedbackToken = {
  kind: 'matched' | 'close' | 'wrong' | 'missing' | 'extra';
  typed: string;
  target?: string;
  masked?: string;
  targetIndex?: number;
};
type PreviewResult = {
  correct: number;
  close: number;
  total: number;
  perfect: boolean;
  tokens: FeedbackToken[];
};
type WordHintSlot = {
  index: number;
  word: string;
  display: string;
  unlocked: boolean;
  matched: boolean;
};

@Injectable()
class PreviewWordlistStore {
  readonly saved = signal<ReadonlySet<string>>(new Set());
  readonly learningCount = computed(() => this.saved().size);

  toggle(key: string): void {
    this.saved.update((current) => {
      const next = new Set(current);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }
}

/** Design sandbox: real public video, static sample answers, no account API or progress writes. */
@Component({
  selector: 'app-dictation-preview',
  standalone: true,
  imports: [
    RouterLink,
    NgTemplateOutlet,
    TranslocoDirective,
    CdkTrapFocus,
    HomeSidebarComponent,
    StrokeIcon,
    YoutubePlayerComponent,
  ],
  providers: [
    PreviewWordlistStore,
    { provide: WordlistStore, useExisting: PreviewWordlistStore },
    {
      provide: UserService,
      useValue: {
        getMe: () =>
          of({
            data: {
              userName: 'Minh Anh',
              email: 'preview@tnenglish.com',
              role: 'USER',
              premiumActive: true,
            },
          }),
      },
    },
    { provide: AuthService, useValue: { logout: () => of(null) } },
    provideTranslocoScope({
      scope: 'dictation-preview',
      alias: 'dictationPreview',
      loader: {
        vi: () => Promise.resolve(DICTATION_PREVIEW_VI),
        en: () => Promise.resolve(DICTATION_PREVIEW_EN),
      },
    }),
  ],
  templateUrl: './dictation-preview.html',
  styleUrl: './dictation-preview.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DictationPreviewComponent {
  private readonly destroyRef = inject(DestroyRef);
  private readonly injector = inject(Injector);
  private readonly transloco = inject(TranslocoService);
  private readonly wordlist = inject(PreviewWordlistStore);
  private listOpener: HTMLElement | null = null;
  private autoNextInterval: ReturnType<typeof setInterval> | null = null;
  private pulseTimeout: ReturnType<typeof setTimeout> | null = null;

  readonly videoPlayer = viewChild(YoutubePlayerComponent);
  readonly answerInput = viewChild<ElementRef<HTMLTextAreaElement>>('answerInput');
  readonly optionsMenu = viewChild<ElementRef<HTMLDetailsElement>>('optionsMenu');

  readonly videoId = 'pae_jccWYnA';
  readonly sentences = DICTATION_PREVIEW_SENTENCES;
  readonly relatedLessons = DICTATION_PREVIEW_RELATED;

  readonly activeLang = toSignal(this.transloco.langChanges$, {
    initialValue: this.transloco.getActiveLang(),
  });
  readonly mode = signal<'video' | 'audio'>('video');
  readonly playerReady = signal(false);
  readonly index = signal(1);
  readonly drafts = signal<ReadonlyMap<number, string>>(
    new Map([[0, DICTATION_PREVIEW_SENTENCES[0].text]]),
  );
  readonly completed = signal<ReadonlySet<number>>(new Set([0]));
  readonly results = signal<ReadonlyMap<number, PreviewResult>>(
    new Map([
      [
        0,
        {
          correct: 3,
          close: 0,
          total: 3,
          perfect: true,
          tokens: DICTATION_PREVIEW_SENTENCES[0].text.split(/\s+/).map((word, idx) => ({
            kind: 'matched' as const,
            typed: word,
            target: word,
            targetIndex: idx,
          })),
        },
      ],
    ]),
  );
  readonly assisted = signal<ReadonlySet<number>>(new Set());
  readonly tried = signal<ReadonlySet<number>>(new Set([0]));
  readonly revealedBySentence = signal<ReadonlyMap<number, ReadonlySet<number>>>(new Map());
  readonly lettersBySentence = signal<ReadonlySet<number>>(new Set());

  readonly drawerOpen = signal(false);
  readonly focusMode = signal(false);
  readonly autoCheck = signal(false);
  readonly autoNext = signal(false);
  readonly confirmingReset = signal(false);
  readonly autoNextSeconds = signal<number | null>(null);

  readonly listOpen = signal(false);
  readonly dialogTab = signal<'sentences' | 'tips'>('sentences');
  readonly hintsOpen = signal(false);
  readonly lookupKey = signal<string | null>(null);
  readonly feedbackPulse = signal<'none' | 'review' | 'success'>('none');

  readonly playing = signal(false);
  readonly elapsed = signal(0);
  readonly rate = signal(1);
  readonly loop = signal(false);
  readonly summary = signal(false);

  readonly savedWords = this.wordlist.saved;
  readonly sentence = computed(() => this.sentences[this.index()]);
  readonly words = computed(() => this.sentence().text.split(/\s+/));
  readonly draft = computed(() => this.drafts().get(this.index()) ?? '');
  readonly result = computed(() => this.results().get(this.index()) ?? null);
  readonly done = computed(() => this.completed().size);
  readonly percentage = computed(() => Math.round((this.done() / this.sentences.length) * 100));
  readonly progress = computed(() => (this.elapsed() / this.sentence().seconds) * 100);
  readonly lettersActive = computed(() => this.lettersBySentence().has(this.index()));
  readonly allWordsRevealed = computed(() => {
    const unlocked = this.revealedBySentence().get(this.index());
    return Boolean(unlocked && unlocked.size >= this.words().length);
  });

  readonly wordSlots = computed<readonly WordHintSlot[]>(() => {
    const target = this.words();
    const matched = this.computeMatchedIndices(target, this.draft());
    const unlockedSet = this.revealedBySentence().get(this.index()) ?? new Set<number>();
    const showFirst = this.lettersActive();
    return target.map((word, idx) => {
      const unlocked = unlockedSet.has(idx);
      const isMatched = matched.has(idx);
      return {
        index: idx,
        word,
        unlocked,
        matched: isMatched,
        display: unlocked || isMatched ? word : this.maskWord(word, showFirst),
      };
    });
  });

  readonly activeVocab = computed(() => {
    const key = this.lookupKey();
    if (!key) return null;
    const entry = DICTATION_PREVIEW_GLOSSARY[key];
    if (!entry) return null;
    const isEn = this.activeLang() === 'en';
    return {
      key,
      word: entry.word,
      ipa: entry.ipa,
      pos: isEn ? entry.posEn : entry.posVi,
      meaning: isEn ? entry.en : entry.vi,
      saved: this.savedWords().has(key),
    };
  });

  readonly keyVocabList = computed(() => {
    const isEn = this.activeLang() === 'en';
    return DICTATION_PREVIEW_KEY_VOCAB.map((key) => {
      const entry = DICTATION_PREVIEW_GLOSSARY[key];
      return {
        key,
        word: entry.word,
        ipa: entry.ipa,
        pos: isEn ? entry.posEn : entry.posVi,
        meaning: isEn ? entry.en : entry.vi,
        saved: this.savedWords().has(key),
      };
    });
  });

  readonly viewState = computed(() =>
    this.result() ? (this.result()!.perfect ? 'correct' : 'needsWork') : 'writing',
  );
  readonly bars = Array.from(
    { length: 60 },
    (_, i) => 16 + ((i * 19 + Math.floor(i / 4) * 13) % 39),
  );

  constructor() {
    this.destroyRef.onDestroy(() => {
      this.clearAutoNext();
      this.clearPulse();
      this.stopPlayback();
    });
  }

  updateDraft(value: string): void {
    this.clearAutoNext();
    this.clearPulse();
    this.lookupKey.set(null);
    this.drafts.update((drafts) => new Map(drafts).set(this.index(), value));
    this.results.update((results) => {
      const next = new Map(results);
      next.delete(this.index());
      return next;
    });
    if (this.autoCheck() && this.isExactAnswer(value)) {
      this.checkAnswer();
    }
  }

  selectSentence(index: number): void {
    if (index < 0 || index >= this.sentences.length) return;
    this.clearAutoNext();
    this.clearPulse();
    this.stopPlayback();
    this.index.set(index);
    this.elapsed.set(0);
    this.hintsOpen.set(false);
    this.lookupKey.set(null);
    this.summary.set(false);
    this.closeList();
  }

  showState(state: 'writing' | 'needsWork' | 'correct'): void {
    this.selectSentence(1);
    this.completed.update((completed) => new Set([...completed].filter((idx) => idx !== 1)));
    this.assisted.update((assisted) => new Set([...assisted].filter((idx) => idx !== 1)));
    this.tried.update((tried) => new Set([...tried].filter((idx) => idx !== 1)));
    this.revealedBySentence.update((map) => {
      const next = new Map(map);
      next.delete(1);
      return next;
    });
    this.lettersBySentence.update((set) => new Set([...set].filter((idx) => idx !== 1)));
    if (state === 'writing') this.updateDraft('');
    else {
      this.drafts.update((drafts) =>
        new Map(drafts).set(
          1,
          state === 'correct' ? this.sentence().text : 'I have a problm with my rose.',
        ),
      );
      this.checkAnswer(false);
    }
  }

  checkAnswer(allowAutoNext = true): void {
    if (!this.draft().trim()) return;
    this.clearAutoNext();
    const expectedPairs = this.words()
      .map((raw, idx) => ({ raw, norm: this.normalizeWord(raw), idx }))
      .filter((item) => item.norm.length > 0);
    const actualPairs = this.draft()
      .trim()
      .split(/\s+/)
      .map((raw) => ({ raw, norm: this.normalizeWord(raw) }))
      .filter((item) => item.norm.length > 0);
    if (!actualPairs.length) return;
    const expected = expectedPairs.map((item) => item.norm);
    const actual = actualPairs.map((item) => item.norm);
    const table = this.buildAlignmentTable(expected, actual);
    let i = 0;
    let j = 0;
    let correct = 0;
    let close = 0;
    const tokens: FeedbackToken[] = [];
    while (i < expected.length || j < actual.length) {
      if (i < expected.length && j < actual.length && expected[i] === actual[j]) {
        tokens.push({
          kind: 'matched',
          typed: expectedPairs[i].raw,
          target: expectedPairs[i].raw,
          targetIndex: expectedPairs[i].idx,
        });
        correct++;
        i++;
        j++;
      } else if (
        i < expected.length &&
        j < actual.length &&
        this.isNearMatch(expected[i], actual[j]) &&
        table[i][j] === 2 + table[i + 1][j + 1]
      ) {
        tokens.push({
          kind: 'close',
          typed: actualPairs[j].raw,
          target: expectedPairs[i].raw,
          targetIndex: expectedPairs[i].idx,
        });
        close++;
        i++;
        j++;
      } else if (i < expected.length && j < actual.length && table[i + 1][j] === table[i][j + 1]) {
        tokens.push({
          kind: 'wrong',
          typed: actualPairs[j].raw,
          target: expectedPairs[i].raw,
          targetIndex: expectedPairs[i].idx,
        });
        i++;
        j++;
      } else if (
        i < expected.length &&
        (j === actual.length || table[i + 1][j] >= table[i][j + 1])
      ) {
        tokens.push({
          kind: 'missing',
          typed: '',
          target: expectedPairs[i].raw,
          masked: this.maskWord(expectedPairs[i].raw, false),
          targetIndex: expectedPairs[i].idx,
        });
        i++;
      } else {
        tokens.push({ kind: 'extra', typed: actualPairs[j].raw });
        j++;
      }
    }
    const perfect = correct === expected.length && actual.length === expected.length;
    const result: PreviewResult = {
      correct,
      close,
      total: expected.length,
      perfect,
      tokens,
    };
    this.results.update((results) => new Map(results).set(this.index(), result));
    this.tried.update((tried) => new Set(tried).add(this.index()));
    this.triggerPulse(perfect ? 'success' : 'review');
    if (perfect) {
      this.completed.update((completed) => new Set(completed).add(this.index()));
      this.hintsOpen.set(false);
      if (allowAutoNext && this.autoNext() && this.index() < this.sentences.length - 1) {
        this.startAutoNext();
      }
    }
    this.stopPlayback();
  }

  primaryAction(): void {
    this.clearAutoNext();
    if (!this.result()?.perfect) this.checkAnswer();
    else if (this.index() < this.sentences.length - 1) this.selectSentence(this.index() + 1);
    else this.summary.set(true);
  }

  onAnswerKeydown(event: KeyboardEvent): void {
    if (event.isComposing) return;
    if (
      event.key === 'Enter' &&
      !event.shiftKey &&
      !event.altKey &&
      !event.ctrlKey &&
      !event.metaKey
    ) {
      event.preventDefault();
      this.primaryAction();
    }
  }

  toggleWordHint(wordIndex: number): void {
    const idx = this.index();
    const current = new Set(this.revealedBySentence().get(idx) ?? []);
    if (current.has(wordIndex)) {
      current.delete(wordIndex);
    } else {
      current.add(wordIndex);
      this.assisted.update((assisted) => new Set(assisted).add(idx));
    }
    this.revealedBySentence.update((map) => new Map(map).set(idx, current));
  }

  toggleFirstLetters(): void {
    const idx = this.index();
    const current = new Set(this.lettersBySentence());
    if (current.has(idx)) {
      current.delete(idx);
    } else {
      current.add(idx);
      this.assisted.update((assisted) => new Set(assisted).add(idx));
    }
    this.lettersBySentence.set(current);
  }

  revealAllWords(): void {
    const idx = this.index();
    this.assisted.update((assisted) => new Set(assisted).add(idx));
    const allIndices = new Set(this.words().map((_, i) => i));
    this.revealedBySentence.update((map) => new Map(map).set(idx, allIndices));
  }

  revealDiffToken(targetIndex?: number): void {
    if (targetIndex === undefined) return;
    const idx = this.index();
    const current = new Set(this.revealedBySentence().get(idx) ?? []);
    if (!current.has(targetIndex)) {
      current.add(targetIndex);
      this.assisted.update((assisted) => new Set(assisted).add(idx));
      this.revealedBySentence.update((map) => new Map(map).set(idx, current));
    }
  }

  isWordRevealed(targetIndex?: number): boolean {
    if (targetIndex === undefined) return false;
    return this.revealedBySentence().get(this.index())?.has(targetIndex) ?? false;
  }

  lookupWord(rawWord: string): void {
    this.clearAutoNext();
    const key = this.normalizeLookupKey(rawWord);
    if (!key || !DICTATION_PREVIEW_GLOSSARY[key]) return;
    this.lookupKey.set(this.lookupKey() === key ? null : key);
  }

  isActiveLookupWord(rawWord: string): boolean {
    return this.lookupKey() !== null && this.lookupKey() === this.normalizeLookupKey(rawWord);
  }

  isSavedWord(rawWord: string): boolean {
    const key = this.normalizeLookupKey(rawWord);
    return Boolean(key && this.savedWords().has(key));
  }

  toggleSaveWord(key: string): void {
    this.clearAutoNext();
    this.wordlist.toggle(key);
  }

  toggleAutoCheck(): void {
    const next = !this.autoCheck();
    this.autoCheck.set(next);
    if (next && !this.result()?.perfect && this.isExactAnswer(this.draft())) {
      this.checkAnswer();
    }
  }

  toggleAutoNext(): void {
    const next = !this.autoNext();
    this.autoNext.set(next);
    if (!next) this.clearAutoNext();
  }

  confirmResetProgress(): void {
    this.clearAutoNext();
    this.stopPlayback();
    this.drafts.set(new Map());
    this.results.set(new Map());
    this.completed.set(new Set());
    this.assisted.set(new Set());
    this.tried.set(new Set());
    this.revealedBySentence.set(new Map());
    this.lettersBySentence.set(new Set());
    this.lookupKey.set(null);
    this.hintsOpen.set(false);
    this.summary.set(false);
    this.confirmingReset.set(false);
    this.index.set(0);
    this.elapsed.set(0);
    const menu = this.optionsMenu()?.nativeElement;
    if (menu) menu.open = false;
  }

  cancelAutoNext(): void {
    this.clearAutoNext();
  }

  setMode(mode: 'video' | 'audio'): void {
    this.mode.set(mode);
  }

  onMediaReady(): void {
    this.playerReady.set(true);
    this.videoPlayer()?.setPlaybackRate(this.rate());
  }

  onMediaTime(time: number): void {
    this.elapsed.set(Math.max(0, Math.min(this.sentence().seconds, time - this.sentence().start)));
  }

  togglePlayback(): void {
    if (!this.playerReady()) return;
    if (this.playing()) {
      this.stopPlayback();
      return;
    }
    const player = this.videoPlayer();
    const sentence = this.sentence();
    player?.playSegment(sentence.start, sentence.start + sentence.seconds, this.index());
    if (this.elapsed() > 0 && this.elapsed() < sentence.seconds - 0.1) {
      player?.seekTo(sentence.start + this.elapsed());
    } else this.elapsed.set(0);
  }

  replay(): void {
    if (!this.playerReady()) return;
    this.elapsed.set(0);
    const sentence = this.sentence();
    this.videoPlayer()?.playSegment(
      sentence.start,
      sentence.start + sentence.seconds,
      this.index(),
    );
  }

  rewind3s(): void {
    if (!this.playerReady()) return;
    const target = Math.max(0, this.elapsed() - 3);
    this.elapsed.set(target);
    const sentence = this.sentence();
    const player = this.videoPlayer();
    player?.playSegment(sentence.start, sentence.start + sentence.seconds, this.index());
    if (target > 0) player?.seekTo(sentence.start + target);
  }

  seek(event: Event): void {
    const elapsed = Number((event.target as HTMLInputElement).value);
    this.elapsed.set(elapsed);
    const player = this.videoPlayer();
    if (player?.activeSegment()?.start !== this.sentence().start) return;
    if (!this.playing() && elapsed >= this.sentence().seconds - 0.1) return;
    player?.seekTo(this.sentence().start + elapsed);
  }

  cycleRate(): void {
    const rates = [0.5, 0.75, 1, 1.25, 1.5];
    this.rate.set(rates[(rates.indexOf(this.rate()) + 1) % rates.length]);
    this.videoPlayer()?.setPlaybackRate(this.rate());
  }

  sentenceStatus(index: number): 'completed' | 'current' | 'hasDraft' | 'unstarted' {
    if (index === this.index()) return 'current';
    if (this.completed().has(index)) return 'completed';
    return this.drafts().get(index)?.trim() ? 'hasDraft' : 'unstarted';
  }

  openList(tab: 'sentences' | 'tips' = 'sentences'): void {
    this.dialogTab.set(tab);
    this.listOpener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    this.listOpen.set(true);
  }

  closeList(): void {
    if (!this.listOpen()) return;
    this.listOpen.set(false);
    const opener = this.listOpener;
    this.listOpener = null;
    afterNextRender(() => opener?.focus({ preventScroll: true }), { injector: this.injector });
  }

  @HostListener('document:click', ['$event'])
  onDocumentClick(event: MouseEvent): void {
    const menu = this.optionsMenu()?.nativeElement;
    if (menu?.open && event.target instanceof Node && !menu.contains(event.target)) {
      menu.open = false;
      this.confirmingReset.set(false);
    }
  }

  @HostListener('window:keydown', ['$event'])
  onKeydown(event: KeyboardEvent): void {
    if (event.key === 'Escape') {
      this.closeList();
      this.confirmingReset.set(false);
      document
        .querySelectorAll<HTMLDetailsElement>('app-dictation-preview details[open]')
        .forEach((el) => (el.open = false));
    }
    if (event.isComposing || event.repeat || this.listOpen() || this.drawerOpen()) return;
    if (event.ctrlKey && event.code === 'Space') {
      event.preventDefault();
      this.replay();
    }
  }

  formatTime(seconds: number): string {
    return `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`;
  }

  private normalizeWord(word: string): string {
    return word
      .toLowerCase()
      .replace(/[’‘]/g, "'")
      .replace(/[^a-z0-9']/g, '');
  }

  private normalizeLookupKey(word: string): string {
    return word
      .toLowerCase()
      .replace(/[’‘]/g, "'")
      .replace(/^[^a-z0-9']+|[^a-z0-9']+$/g, '');
  }

  private isExactAnswer(value: string): boolean {
    if (!value.trim()) return false;
    const expected = this.words()
      .map((w) => this.normalizeWord(w))
      .filter(Boolean);
    const actual = value
      .trim()
      .split(/\s+/)
      .map((w) => this.normalizeWord(w))
      .filter(Boolean);
    return expected.length === actual.length && expected.every((word, idx) => word === actual[idx]);
  }

  private buildAlignmentTable(expected: string[], actual: string[]): number[][] {
    const table = Array.from({ length: expected.length + 1 }, () =>
      Array<number>(actual.length + 1).fill(0),
    );
    for (let i = expected.length - 1; i >= 0; i--) {
      for (let j = actual.length - 1; j >= 0; j--) {
        if (expected[i] === actual[j]) {
          table[i][j] = 3 + table[i + 1][j + 1];
        } else if (this.isNearMatch(expected[i], actual[j])) {
          table[i][j] = Math.max(2 + table[i + 1][j + 1], table[i + 1][j], table[i][j + 1]);
        } else {
          table[i][j] = Math.max(table[i + 1][j], table[i][j + 1]);
        }
      }
    }
    return table;
  }

  private buildLcsTable(expected: string[], actual: string[]): number[][] {
    const table = Array.from({ length: expected.length + 1 }, () =>
      Array<number>(actual.length + 1).fill(0),
    );
    for (let i = expected.length - 1; i >= 0; i--) {
      for (let j = actual.length - 1; j >= 0; j--) {
        table[i][j] =
          expected[i] === actual[j]
            ? 1 + table[i + 1][j + 1]
            : Math.max(table[i + 1][j], table[i][j + 1]);
      }
    }
    return table;
  }

  private editDistance(a: string, b: string): number {
    const dp = Array.from({ length: a.length + 1 }, (_, i) =>
      Array.from({ length: b.length + 1 }, (__, j) => (i === 0 ? j : j === 0 ? i : 0)),
    );
    for (let i = 1; i <= a.length; i++) {
      for (let j = 1; j <= b.length; j++) {
        dp[i][j] =
          a[i - 1] === b[j - 1]
            ? dp[i - 1][j - 1]
            : 1 + Math.min(dp[i - 1][j - 1], dp[i - 1][j], dp[i][j - 1]);
      }
    }
    return dp[a.length][b.length];
  }

  private isNearMatch(expected: string, actual: string): boolean {
    if (!expected || !actual || expected === actual) return false;
    if (expected.length <= 2 || actual.length < 2) return false;
    const dist = this.editDistance(expected, actual);
    if (expected.length <= 5) {
      return dist === 1 && expected[0] === actual[0];
    }
    return dist <= 2 && expected[0] === actual[0];
  }

  private computeMatchedIndices(target: string[], draft: string): ReadonlySet<number> {
    if (!draft.trim()) return new Set();
    const expected = target.map((w) => this.normalizeWord(w));
    const actual = draft
      .trim()
      .split(/\s+/)
      .map((w) => this.normalizeWord(w))
      .filter(Boolean);
    const table = this.buildLcsTable(expected, actual);
    const matched = new Set<number>();
    let i = 0;
    let j = 0;
    while (i < expected.length && j < actual.length) {
      if (expected[i] && expected[i] === actual[j]) {
        matched.add(i);
        i++;
        j++;
      } else if (table[i + 1][j] >= table[i][j + 1]) {
        i++;
      } else {
        j++;
      }
    }
    return matched;
  }

  private maskWord(word: string, firstLetter: boolean): string {
    let seenFirst = false;
    return Array.from(word)
      .map((ch) => {
        if (/[a-zA-Z0-9'’‘]/.test(ch)) {
          if (firstLetter && !seenFirst) {
            seenFirst = true;
            return ch;
          }
          return '•';
        }
        return ch;
      })
      .join('');
  }

  private startAutoNext(): void {
    this.clearAutoNext();
    this.autoNextSeconds.set(2);
    this.autoNextInterval = setInterval(() => {
      const current = this.autoNextSeconds();
      if (current === null) return;
      if (current <= 1) {
        this.clearAutoNext();
        this.selectSentence(this.index() + 1);
      } else {
        this.autoNextSeconds.set(current - 1);
      }
    }, 1000);
  }

  private clearAutoNext(): void {
    if (this.autoNextInterval !== null) {
      clearInterval(this.autoNextInterval);
      this.autoNextInterval = null;
    }
    this.autoNextSeconds.set(null);
  }

  private triggerPulse(kind: 'review' | 'success'): void {
    this.clearPulse();
    if (typeof requestAnimationFrame === 'function') {
      requestAnimationFrame(() => {
        this.feedbackPulse.set(kind);
        this.pulseTimeout = setTimeout(() => this.feedbackPulse.set('none'), 360);
      });
    } else {
      this.feedbackPulse.set(kind);
    }
  }

  private clearPulse(): void {
    if (this.pulseTimeout !== null) {
      clearTimeout(this.pulseTimeout);
      this.pulseTimeout = null;
    }
    this.feedbackPulse.set('none');
  }

  private stopPlayback(): void {
    this.videoPlayer()?.pause();
    this.playing.set(false);
  }
}
