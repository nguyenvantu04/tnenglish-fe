import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  afterNextRender,
  computed,
  inject,
  signal,
} from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { Title } from '@angular/platform-browser';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { DialogModule } from 'primeng/dialog';
import { combineLatest, map } from 'rxjs';
import { AuthService } from '../../../../core/services/auth.service';
import { AuthMode, AuthPageComponent } from '../../../auth/pages/auth-page/auth-page';
import { BrandLogoComponent } from '../../../../shared/components/brand-logo/brand-logo';
import { LanguageSwitcherComponent } from '../../../../shared/components/language-switcher/language-switcher';
import { StrokeIcon } from '../../../../shared/components/stroke-icon/stroke-icon';
import { LandingMotionHandle, createLandingMotion } from './landing-motion';

/** Query params that only exist to drive the account dialog. */
const DROPPED_QUERY_PARAMS = new Set(['auth', 'logout', 'error']);

/**
 * A vocabulary entry quoted verbatim from the project's open dataset
 * (`tools/vocab_open/open_dataset.json` — Oxford 3000/5000 + FVDP Anh–Việt GPL + ipa-dict +
 * Wiktionary CC-BY-SA). Keeping the real values on the page is what makes the vocabulary
 * section a product visualisation instead of filler copy.
 */
export interface DatasetWord {
  readonly text: string;
  readonly ipa: string;
  readonly pos: string;
  readonly vi: string;
  readonly example?: string;
  readonly exampleVi?: string;
  readonly cefr: string;
}

/** One word of the illustrative dictation transcript, with the correction the compare step reveals. */
interface TranscriptWord {
  readonly word: string;
  readonly fixed: string;
  readonly bad: boolean;
}

/** One word of the hero try-out sentence after the learner checks an answer. */
export interface TryWord {
  readonly text: string;
  readonly state: 'hit' | 'miss' | 'plain';
}

/** Playback speeds offered by the try-out, mirroring the speed pills of the real player. */
export type TryRate = 1 | 0.75;

/** Lower-case word list without punctuation, so `Every-day.` and `every day` compare fairly. */
function normalizeWords(value: string): string[] {
  return value
    .toLowerCase()
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[^a-z0-9'\s]/g, ' ')
    .split(/\s+/)
    .filter(Boolean);
}

/**
 * Marks which target words the learner wrote, in order (longest common subsequence), so one
 * missing word does not shift every later word into an error.
 */
function markHeardWords(target: readonly string[], typed: readonly string[]): boolean[] {
  const rows = target.length;
  const cols = typed.length;
  const table = Array.from({ length: rows + 1 }, () => new Array<number>(cols + 1).fill(0));
  for (let i = rows - 1; i >= 0; i--) {
    for (let j = cols - 1; j >= 0; j--) {
      table[i][j] =
        target[i] === typed[j]
          ? table[i + 1][j + 1] + 1
          : Math.max(table[i + 1][j], table[i][j + 1]);
    }
  }
  const hits = new Array<boolean>(rows).fill(false);
  let i = 0;
  let j = 0;
  while (i < rows && j < cols) {
    if (target[i] === typed[j]) {
      hits[i] = true;
      i++;
      j++;
    } else if (table[i + 1][j] >= table[i][j + 1]) {
      i++;
    } else {
      j++;
    }
  }
  return hits;
}

/** Segment row of the sample dictation clip; filled dots mirror the app's per-sentence progress. */
function segmentDots(total: number, filled: number): readonly number[] {
  return Array.from({ length: total }, (_, index) => (index < filled ? 1 : 0));
}

/** Public entry point; auth deep links render the same landing with a route-driven dialog. */
@Component({
  selector: 'app-landing-page',
  standalone: true,
  imports: [
    RouterLink,
    TranslocoDirective,
    DialogModule,
    AuthPageComponent,
    BrandLogoComponent,
    LanguageSwitcherComponent,
    StrokeIcon,
  ],
  templateUrl: './landing-page.html',
  styleUrl: './landing-page.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class LandingPageComponent {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly transloco = inject(TranslocoService);
  private readonly host = inject(ElementRef<HTMLElement>);
  readonly auth = inject(AuthService);

  private readonly params = toSignal(this.route.queryParamMap, {
    initialValue: this.route.snapshot.queryParamMap,
  });

  readonly authMode = computed<AuthMode | null>(() => {
    const requested = this.params().get('auth');
    if (requested === 'login' || requested === 'register') return requested;
    return this.route.snapshot.data['authMode'] ?? null;
  });

  readonly activities = ['dictation', 'shadowing', 'vocabulary'] as const;
  /** Closing links open the real practice areas; guarded routes send guests to sign-in first. */
  readonly activityRoutes: Record<'dictation' | 'shadowing' | 'vocabulary', string> = {
    dictation: '/home/dictation',
    shadowing: '/home/shadowing',
    vocabulary: '/vocab',
  };

  /**
   * Hero try-out: one sentence read by the browser voice, typed by the visitor and compared
   * word by word. English content, identical in both languages, so it lives here.
   */
  readonly trySentence = 'I want to learn something new every day.';
  readonly tryRates: readonly TryRate[] = [1, 0.75];
  readonly tryInput = signal('');
  readonly tryRate = signal<TryRate>(1);
  readonly tryPlaying = signal(false);
  readonly tryVoiceMissing = signal(false);
  readonly tryEmpty = signal(false);
  readonly tryRevealed = signal(false);
  readonly tryHits = signal<readonly boolean[] | null>(null);
  readonly tryExtra = signal(0);
  readonly tryChecked = computed(() => this.tryHits() !== null);
  readonly tryHasExtra = computed(() => this.tryExtra() > 0);
  readonly tryRight = computed(() => this.tryHits()?.filter(Boolean).length ?? 0);
  readonly tryPerfect = computed(() => {
    const hits = this.tryHits();
    return !!hits && hits.every(Boolean) && this.tryExtra() === 0;
  });
  readonly tryWords = computed<readonly TryWord[]>(() => {
    const hits = this.tryHits();
    return this.trySentence.split(' ').map((text, index) => ({
      text,
      state: hits ? (hits[index] ? 'hit' : 'miss') : 'plain',
    }));
  });
  private tryUtterance: SpeechSynthesisUtterance | null = null;
  private tryTimer: ReturnType<typeof setTimeout> | null = null;
  readonly steps = ['listen', 'write', 'check'] as const;
  readonly questions = ['start', 'account', 'skills', 'mobile'] as const;
  readonly problemReasons = ['speed', 'linking', 'memory'] as const;
  readonly shadowFacts = ['words', 'phonemes', 'replay'] as const;

  /**
   * Connected speech chunks of the sample line. English content, identical in both languages,
   * so it lives here rather than in the translation files (the spoken line has its own i18n key).
   */
  readonly problemChunks = ['whaddya', 'wanna', 'do'] as const;

  /** Segment rows of the sample dictation clip (structure only — copy comes from i18n). */
  readonly dictationSegments = [
    { index: '01', words: 8, dots: segmentDots(8, 8) },
    { index: '02', words: 11, dots: segmentDots(11, 5) },
    { index: '03', words: 9, dots: segmentDots(9, 0) },
  ] as const;

  /** Waveform geometry for the product mock-ups (fixed shape, animated by `--energy`). */
  readonly waveBars = [
    13, 22, 32, 17, 27, 40, 24, 15, 34, 19, 29, 13, 22, 36, 17, 27, 15, 31, 19, 13, 29, 38, 22, 17,
    34, 24, 15, 27, 19, 36, 17, 29, 22, 13, 24, 19,
  ] as const;
  readonly waveFactors = this.waveBars.map((_, index) =>
    (0.2 + 0.35 * Math.abs(Math.sin(index * 1.7))).toFixed(2),
  );

  /** Real dictionary entries shown in the vocabulary strip. */
  readonly wordBank: readonly DatasetWord[] = [
    {
      text: 'progress',
      ipa: '/ˈpɹɑˌɡɹɛs/, /pɹəˈɡɹɛs/, /pɹoʊˈɡɹɛs/',
      pos: 'NOUN',
      vi: 'sự tiến tới, sự tiến bộ',
      example: "to make much progress in one's studies",
      exampleVi: 'tiến bộ nhiều trong học tập',
      cefr: 'A2',
    },
    {
      text: 'improve',
      ipa: '/ˌɪmˈpɹuv/',
      pos: 'VERB',
      vi: 'cải tiến, cải thiện, trau dồi (tư tưởng)',
      example: "to improve one's style of work",
      exampleVi: 'cải tiến lề lối làm việc',
      cefr: 'A1',
    },
    {
      text: 'journey',
      ipa: '/ˈdʒɝni/',
      pos: 'NOUN',
      vi: 'cuộc hành trình (thường là bằng đường bộ)',
      example: 'to go by easy journeys',
      exampleVi: 'đi từng chặng đường ngắn',
      cefr: 'A1',
    },
    {
      text: 'habit',
      ipa: '/ˈhæbət/',
      pos: 'NOUN',
      vi: 'thói quen, tập quán',
      example: 'to be in the habit of...',
      exampleVi: 'có thói quen...',
      cefr: 'A2',
    },
    {
      text: 'decision',
      ipa: '/dɪˈsɪʒən/',
      pos: 'NOUN',
      vi: 'sự giải quyết (một vấn đề)',
      example: 'to come to (arrive at) a decision',
      exampleVi: 'đi tới một quyết định',
      cefr: 'A2',
    },
  ];

  /** Recall test: every option is a real entry, so no filler meaning is invented. */
  private readonly quizPool: readonly DatasetWord[] = [
    ...this.wordBank,
    {
      text: 'describe',
      ipa: '/dɪsˈkɹaɪb/',
      pos: 'VERB',
      vi: 'tả, diễn tả, mô tả, miêu tả',
      cefr: 'A1',
    },
    { text: 'effort', ipa: '/ˈɛfɝt/', pos: 'NOUN', vi: 'sự cố gắng, sự ráng sức', cefr: 'B1' },
    {
      text: 'notice',
      ipa: '/ˈnoʊtəs/',
      pos: 'NOUN',
      vi: 'thông tri, yết thị, thông cáo',
      cefr: 'A2',
    },
  ];
  readonly quizIndex = signal(0);
  readonly quizAnswer = signal<number | null>(null);
  readonly quizRight = signal(0);
  readonly quizTotal = signal(0);
  readonly quizWord = computed(() => this.quizPool[this.quizIndex() % this.quizPool.length]);
  /** Deterministic shuffle so the correct option is not always first and rendering is stable. */
  readonly quizOptions = computed<readonly DatasetWord[]>(() => {
    const word = this.quizWord();
    const others = this.quizPool.filter((entry) => entry.text !== word.text);
    const stride = (this.quizIndex() * 3) % others.length;
    const distractors = [0, 1, 2].map((offset) => others[(stride + offset) % others.length]);
    const options = [word, ...distractors];
    const shift = this.quizIndex() % options.length;
    return [...options.slice(shift), ...options.slice(0, shift)];
  });
  readonly quizCorrectIndex = computed(() =>
    this.quizOptions().findIndex((entry) => entry.text === this.quizWord().text),
  );
  readonly quizAnswered = computed(() => this.quizAnswer() !== null);
  readonly quizWasRight = computed(() => this.quizAnswer() === this.quizCorrectIndex());

  /** Pronunciation panel: sample recording, clearly labelled as an illustration. */
  readonly shadowScore = 78;
  /** Stroke offset that renders the sample score on the ring (r = 52 ⇒ circumference 327). */
  readonly scoreOffset = Math.round(327 * (1 - this.shadowScore / 100));
  readonly shadowWords = [
    { text: 'I', ok: true },
    { text: 'practise', ok: true },
    { text: 'English', ok: false },
    { text: 'every', ok: true },
    { text: 'day', ok: true },
  ] as const;
  readonly shadowPhonemes = [
    { symbol: 'ɪŋ', score: 92 },
    { symbol: 'ɡl', score: 48 },
    { symbol: 'ɪʃ', score: 76 },
  ] as const;

  /** Transcript words come from the translations, so the compare step stays in sync with i18n. */
  readonly transcriptWords = toSignal(
    combineLatest([
      this.transloco.selectTranslate<string>('landing.dictation.typed'),
      this.transloco.selectTranslate<string>('landing.dictation.correct'),
    ]).pipe(
      map(([typed, correct]): TranscriptWord[] => {
        const typedWords = typed.split(' ');
        const correctWords = correct.split(' ');
        const mismatch = typedWords.findIndex((word, index) => word !== correctWords[index]);
        return typedWords.map((word, index) => ({
          word,
          fixed: correctWords[index] ?? word,
          bad: index === mismatch,
        }));
      }),
    ),
    { initialValue: [] as TranscriptWord[] },
  );
  readonly transcriptMistake = computed(
    () => this.transcriptWords().find((word) => word.bad) ?? null,
  );

  private motion: LandingMotionHandle | null = null;
  private mountedLanguage: string | null = null;
  private viewReady = false;

  constructor() {
    // selectTranslate waits for the new language to load, unlike an immediate translate().
    const title = inject(Title);
    this.transloco
      .selectTranslate<string>('landing.pageTitle')
      .pipe(takeUntilDestroyed())
      .subscribe((value) => title.setTitle(value));

    afterNextRender(() => {
      this.viewReady = true;
      this.mountMotion();
    });

    // Transloco recreates this template on a language change, so the motion system is rebuilt
    // against the fresh DOM instead of animating detached nodes.
    this.transloco.langChanges$.pipe(takeUntilDestroyed()).subscribe(() => {
      if (!this.viewReady) return;
      requestAnimationFrame(() => this.mountMotion());
    });

    inject(DestroyRef).onDestroy(() => {
      this.motion?.destroy();
      this.stopTry();
    });
  }

  /** Reads the try-out sentence with the browser voice, or stops it when already playing. */
  playTry(): void {
    if (this.tryPlaying()) {
      this.stopTry();
      return;
    }
    if (typeof speechSynthesis === 'undefined' || typeof SpeechSynthesisUtterance !== 'function') {
      this.tryVoiceMissing.set(true);
      return;
    }
    speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(this.trySentence);
    utterance.lang = 'en-US';
    utterance.rate = this.tryRate();
    const voice = speechSynthesis.getVoices().find((candidate) => /^en[-_]/i.test(candidate.lang));
    if (voice) utterance.voice = voice;
    const finish = () => {
      if (this.tryUtterance !== utterance) return;
      this.tryUtterance = null;
      this.tryPlaying.set(false);
      if (this.tryTimer) clearTimeout(this.tryTimer);
      this.tryTimer = null;
    };
    utterance.onend = finish;
    utterance.onerror = (event) => {
      finish();
      if (event.error !== 'canceled' && event.error !== 'interrupted') {
        this.tryVoiceMissing.set(true);
      }
    };
    this.tryUtterance = utterance;
    this.tryVoiceMissing.set(false);
    this.tryPlaying.set(true);
    // Some engines never fire `end` without an installed voice; the button must not stay stuck.
    this.tryTimer = setTimeout(finish, 12000);
    speechSynthesis.speak(utterance);
  }

  setTryRate(rate: TryRate): void {
    this.tryRate.set(rate);
    if (this.tryPlaying()) {
      this.stopTry();
      this.playTry();
    }
  }

  checkTry(): void {
    const typed = normalizeWords(this.tryInput());
    if (!typed.length) {
      this.tryEmpty.set(true);
      this.tryHits.set(null);
      return;
    }
    const hits = markHeardWords(normalizeWords(this.trySentence), typed);
    this.tryEmpty.set(false);
    this.tryHits.set(hits);
    this.tryExtra.set(typed.length - hits.filter(Boolean).length);
  }

  resetTry(): void {
    this.stopTry();
    this.tryInput.set('');
    this.tryHits.set(null);
    this.tryExtra.set(0);
    this.tryEmpty.set(false);
    this.tryRevealed.set(false);
  }

  /** Continues from the try-out into the real dictation library, through sign-up for guests. */
  openDictation(): void {
    if (this.auth.isAuthenticated()) {
      void this.router.navigateByUrl('/home/dictation');
      return;
    }
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { auth: 'register', returnUrl: '/home/dictation' },
      queryParamsHandling: 'merge',
    });
  }

  private stopTry(): void {
    if (this.tryTimer) clearTimeout(this.tryTimer);
    this.tryTimer = null;
    this.tryUtterance = null;
    this.tryPlaying.set(false);
    if (typeof speechSynthesis !== 'undefined') speechSynthesis.cancel();
  }

  openAuth(mode: AuthMode): void {
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { auth: mode },
      queryParamsHandling: 'merge',
      // Switching tabs should not add a history entry for every mode.
      replaceUrl: this.authMode() !== null,
    });
  }

  closeAuth(): void {
    // Drop the dialog-driving params but keep everything else (returnUrl, next, ...).
    const rest = Object.fromEntries(
      Object.entries(this.route.snapshot.queryParams).filter(
        ([key]) => !DROPPED_QUERY_PARAMS.has(key),
      ),
    );
    void this.router.navigate(['/'], { queryParams: rest, replaceUrl: true });
  }

  startLearning(): void {
    if (this.auth.isAuthenticated()) {
      void this.router.navigateByUrl('/home');
      return;
    }
    this.openAuth('register');
  }

  chooseQuizOption(index: number): void {
    if (this.quizAnswered()) return;
    this.quizAnswer.set(index);
    this.quizTotal.update((total) => total + 1);
    if (index === this.quizCorrectIndex()) this.quizRight.update((right) => right + 1);
  }

  nextQuizWord(): void {
    this.quizAnswer.set(null);
    this.quizIndex.update((index) => (index + 1) % this.quizPool.length);
  }

  private mountMotion(): void {
    // Skip layout-dependent animation where there is no viewport (unit tests, jsdom).
    if (!window.requestAnimationFrame || document.documentElement.clientHeight === 0) return;
    const language = this.transloco.getActiveLang();
    if (this.motion && this.mountedLanguage === language) return;
    this.motion?.destroy();
    this.motion = createLandingMotion(this.host.nativeElement);
    this.mountedLanguage = language;
  }
}
