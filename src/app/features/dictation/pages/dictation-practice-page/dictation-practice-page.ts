import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  ElementRef,
  HostListener,
  inject,
  signal,
  ViewChild,
} from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { NavigationHistory } from '../../../../shared/navigation/navigation-history';
import { PageNavigation } from '../../../../shared/navigation/page-navigation';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { CommonModule } from '@angular/common';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { Title } from '@angular/platform-browser';
import { DictationService } from '../../services/dictation.service';
import { DictationLessonResponse, DictationSentenceResponse } from '../../dto/dictation-lesson.dto';
import { YoutubePlayerComponent } from '../../components/youtube-player/youtube-player';
import { DictationAudioPlayerComponent } from '../../components/dictation-audio-player/dictation-audio-player';
import { DictationSubmitResponse, WordTiming } from '../../dto/dictation-submit.dto';
import { API_CONFIG } from '../../../../core/config/api.config';
import { HomeSidebarComponent } from '../../../home/components/home-sidebar/home-sidebar';
import { tokenizeForDisplay } from '../../utils/word-normalization';
import { paddedSegmentBounds } from '../../utils/segment-padding';
import { ToastService } from '../../../../shared/services/toast.service';
import { StrokeIcon } from '../../../../shared/components/stroke-icon/stroke-icon';
import { WordCaptureDirective } from '../../../wordlist/capture/word-capture.directive';
import { ActiveStudyTracker } from '../../../home/services/active-study-tracker';

export type WordSlotState = 'correct' | 'partial' | 'wrong' | 'pending';
export type SidebarTab = 'transcript' | 'tips';

export interface WordSlot {
  index: number;
  text: string;
  typed: string;
  display: string;
  state: WordSlotState;
  isCurrent: boolean;
  /** Vị trí của từ này trong danh sách từ người học gõ (null = chưa gõ tới). */
  typedIndex: number | null;
}

/**
 * Một ô chấm trên hàng tiến độ khi câu còn bị ẩn transcript.
 * <p>Chỉ dùng độ dài từ do backend cung cấp (không có nội dung đáp án), hiển thị
 * các ký tự người học ĐÃ GÕ trước và số chấm còn lại của từ đích.
 */
export interface TypingSlot {
  index: number;
  typedChars: string[];
  dots: number[];
  isCurrent: boolean;
  /** Trạng thái so khớp tức thời với từ đích (khi backend trả answerWords). */
  state: WordSlotState;
  /** Chuỗi hiển thị kiểu S English: chữ đã gõ hoặc ký tự mask "•". */
  display: string;
  /** Trạng thái hiển thị đã gộp cả từ được mở bằng gợi ý. */
  visual: WordSlotState | 'hint';
  /** Từ đã được mở trọn bằng cách bấm chip / Alt+R. */
  isRevealed: boolean;
}

@Component({
  selector: 'app-dictation-practice-page',
  providers: [ActiveStudyTracker, PageNavigation],
  standalone: true,
  imports: [
    StrokeIcon,
    HomeSidebarComponent,
    CommonModule,
    RouterLink,
    TranslocoDirective,
    YoutubePlayerComponent,
    DictationAudioPlayerComponent,
    WordCaptureDirective,
  ],
  templateUrl: './dictation-practice-page.html',
  styleUrl: './dictation-practice-page.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DictationPracticePageComponent {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly navigationHistory = inject(NavigationHistory);
  private readonly dictationService = inject(DictationService);
  private readonly title = inject(Title);
  private readonly transloco = inject(TranslocoService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly toast = inject(ToastService);
  private readonly studyTracker = inject(ActiveStudyTracker);

  @ViewChild(YoutubePlayerComponent) youtubePlayer?: YoutubePlayerComponent;
  @ViewChild(DictationAudioPlayerComponent) audioPlayer?: DictationAudioPlayerComponent;
  @ViewChild('answerInput') answerInput?: ElementRef<HTMLTextAreaElement>;
  @ViewChild('segmentRail') segmentRail?: ElementRef<HTMLElement>;
  @ViewChild('shortcutsModal') shortcutsModal?: ElementRef<HTMLElement>;
  @ViewChild('resetModal') resetModal?: ElementRef<HTMLElement>;
  @ViewChild('revealConfirmButton') revealConfirmButton?: ElementRef<HTMLButtonElement>;

  /** Timer đếm ngược tự nộp / tự chuyển câu. */
  private countdownTimer: ReturnType<typeof setInterval> | null = null;

  /** Trạng thái phát của player đang hoạt động (đồng bộ từ output isPlayingChange). */
  readonly isPlaying = signal(false);

  /** Vị trí phát hiện tại & tổng thời lượng media (giây). */
  readonly currentTime = signal(0);
  readonly duration = signal(0);

  // Chế độ phát: 'video' (YouTube) hoặc 'audio' (file mp3 tải sẵn) — giống SEnglish.
  readonly playbackMode = signal<'video' | 'audio'>(this.readStoredPlaybackMode());

  /** Tab đang chọn trong sidebar phải. */
  readonly activeTab = signal<SidebarTab>('transcript');

  readonly railCollapsed = signal(this.readStoredBoolean('dictation_rail_collapsed', false));

  toggleRail(): void {
    this.railCollapsed.update((collapsed) => !collapsed);
    try {
      localStorage.setItem('dictation_rail_collapsed', String(this.railCollapsed()));
    } catch {
      // Thu gọn vẫn hoạt động khi trình duyệt chặn lưu trữ.
    }
  }

  readonly lesson = signal<DictationLessonResponse | null>(null);
  readonly sentences = signal<DictationSentenceResponse[]>([]);

  /** Thẻ gợi ý bài học cùng chủ đề (tab "Gợi ý bài học" ở panel phải). */
  readonly relatedLessons = signal<
    Array<{ id: number; title: string; level: string | null; thumbnail: string | null }>
  >([]);
  readonly currentIndex = signal(0);
  readonly isLoading = signal(true);
  readonly error = signal<string | null>(null);

  // Live dictation state
  readonly userTyped = signal('');
  readonly submitResult = signal<DictationSubmitResponse | null>(null);
  readonly isSubmitting = signal(false);
  readonly submitError = signal<string | null>(null);

  // Dialogs & Modals
  readonly isShortcutsModalOpen = signal(false);
  readonly isResetConfirmOpen = signal(false);
  readonly isResettingProgress = signal(false);

  // Player options & Loop controls (persisted in localStorage)
  /**
   * Auto-loop mặc định TẮT và KHÔNG ghi nhớ giữa các phiên — trước đây bật một lần là
   * localStorage giữ nguyên nên lần nào vào bài cũng tự lặp lại câu liên tục.
   * Người học muốn nghe lại thì bấm nút nghe lại, hoặc tự bật auto-loop cho phiên đó.
   */
  readonly autoLoop = signal<boolean>(false);
  readonly pauseDelay = signal<number>(this.readStoredNumber('dictation_pause_delay', 1.5));
  readonly playbackRate = signal<number>(this.readStoredNumber('dictation_playback_rate', 1.0));

  /**
   * Tự động nộp khi gõ đủ từ — TẮT mặc định.
   * <p>Trước đây một toggle duy nhất `autoAdvance` vừa tự nộp vừa tự chuyển câu và
   * mặc định BẬT, tước mất quyền kiểm soát của người học (không kịp sửa 1 từ)
   * và cuộn mất bảng diff trước khi đọc xong. Tách thành 2 hành vi độc lập,
   * mặc định tắt, khi bật có đếm ngược 3-2-1 huỷ được.
   */
  readonly autoSubmit = signal<boolean>(this.readStoredBoolean('dictation_auto_submit', false));
  readonly autoNext = signal<boolean>(this.readStoredBoolean('dictation_auto_next', false));

  /**
   * Khung "Dịch" mặc định TẮT và KHÔNG ghi nhớ giữa các phiên — trước đây bật một lần là
   * localStorage giữ nguyên nên lần nào vào bài khung cũng hiện sẵn.
   */
  readonly showTranslation = signal<boolean>(false);

  /** Đếm ngược 3-2-1 trước khi tự nộp / tự chuyển câu (null = không đếm). */
  readonly countdown = signal<number | null>(null);
  /** Các câu người học đã dùng gợi ý — câu đó không được tính là đã chinh phục. */
  readonly assistedSentenceIds = signal<ReadonlySet<number>>(new Set<number>());

  /** Các từ đã mở trọn bằng cách bấm chip hoặc Alt+R (chỉ ảnh hưởng hiển thị). */
  readonly revealedWordIndexes = signal<ReadonlySet<number>>(new Set<number>());

  /** Các từ đã mở chữ cái đầu bằng Alt+H (chỉ ảnh hưởng hiển thị). */
  readonly firstLetterWordIndexes = signal<ReadonlySet<number>>(new Set<number>());
  /** Hộp xác nhận 2 bước trước khi hiện toàn bộ đáp án. */
  readonly isRevealConfirmOpen = signal(false);
  /** Chiều cao bàn phím mềm che mất viewport (px) — dùng để đẩy ô nhập lên trên. */
  readonly keyboardInset = signal(0);

  /** Nội dung thông báo cho trình đọc màn hình (aria-live). */
  readonly announcement = signal('');

  /** Trạng thái mở taskbar (sidebar) trên mobile. */
  readonly drawerOpen = signal(false);

  openDrawer(): void {
    this.drawerOpen.set(true);
  }

  closeDrawer(): void {
    this.drawerOpen.set(false);
  }

  /** Bật animation ĐỎ cho hàng chip khi câu chưa đúng 100% (tự tắt sau ~0.6s). */
  readonly wrongFlash = signal(false);

  /**
   * Mốc thời gian từng từ, khoá theo sentence id.
   * <p>Có sẵn cho câu đã mở khoá (từ response của bài) và cho câu vừa nộp
   * (từ response của lần submit) — nhờ vậy người học bấm vào một từ gõ sai
   * sẽ nghe đúng từ đó thay vì phải nghe lại cả câu.
   */
  readonly wordTimings = signal<ReadonlyMap<number, readonly WordTiming[]>>(new Map());

  readonly speedOptions: readonly number[] = [0.5, 0.75, 1.0, 1.25, 1.5];

  // Lần mở bài đầu tiên: phát video từ 0s để nghe trọn intro, chỉ bám mốc segment
  // của câu khi câu đầu thực sự bắt đầu hoặc khi người dùng replay/chuyển câu.
  private initialPlaybackStarted = false;

  // Theo dõi phím Control: nhấn Control đơn thuần (không ghép tổ hợp) để replay câu
  // hiện tại — rất tiện khi chép chính tả mà không cần rời tay khỏi bàn phím.
  private controlComboPressed = false;

  // For YouTube
  readonly videoId = computed(() => {
    const url = this.lesson()?.youtubeUrl;
    if (!url) return '';
    if (/^[a-zA-Z0-9_-]{11}$/.test(url)) return url;
    const regExp =
      /(?:youtube\.com\/(?:[^\/]+\/.+\/|(?:v|e(?:mbed)?)\/|.*[?&]v=)|youtu\.be\/)([^"&?\/\s]{11})/i;
    const match = url.match(regExp);
    return match ? match[1] : '';
  });

  /** URL đầy đủ của file audio (mp3) đã tải sẵn, dùng cho chế độ Audio. */
  readonly audioSrc = computed(() => this.fullUrl(this.lesson()?.audioUrl ?? null));
  readonly hasAudio = computed(() => Boolean(this.lesson()?.audioUrl));

  /** Player đang hoạt động theo chế độ phát hiện tại. */
  private get activePlayer(): YoutubePlayerComponent | DictationAudioPlayerComponent | undefined {
    return this.playbackMode() === 'audio' ? this.audioPlayer : this.youtubePlayer;
  }

  readonly currentSentence = computed(() => {
    const list = this.sentences();
    const idx = this.currentIndex();
    return list[idx] ?? null;
  });

  readonly currentTranscript = computed(() => {
    const s = this.currentSentence();
    return s?.transcript || '';
  });

  // Backend hides transcript before first submit. After submit, use response transcript
  // immediately so the user can review feedback without reloading/resetting the page.
  readonly effectiveTranscript = computed(() => {
    const transcript = this.currentTranscript().trim();
    const raw = transcript || this.submitResult()?.correctTranscript?.trim() || '';
    return this.stripSpeakerMarkers(raw);
  });

  /**
   * YouTube auto-caption chèn dấu đổi người nói ">>" vào transcript. Học sinh chép chính
   * tả không bao giờ gõ ký tự này, nên lọc sạch để không hiện ra và không tính vào đáp án
   * (đặc biệt với dữ liệu cũ đã lưu trong DB trước khi backend lọc).
   */
  private stripSpeakerMarkers(text: string): string {
    return (text || '')
      .replace(/\s*(?:>{2,}|\u00bb)\s*/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  readonly completedCount = computed(() => {
    return this.sentences().filter((s) => Boolean(s.transcript?.trim())).length;
  });

  readonly overallProgressPercentage = computed(() => {
    const total = this.sentences().length;
    if (total <= 0) return 0;
    return Math.min(100, Math.round((this.completedCount() / total) * 100));
  });

  /** "1/27" — tiến độ câu hiện tại / tổng số câu. */
  readonly progress = computed(() => {
    const total = this.sentences().length;
    return total > 0 ? `${this.currentIndex() + 1}/${total}` : '0/0';
  });

  readonly isFinished = computed(() => {
    return (
      this.sentences().length > 0 &&
      this.currentIndex() === this.sentences().length - 1 &&
      this.submitResult() !== null
    );
  });

  readonly isSentenceComplete = computed(() => {
    const targets = this.targetWords();
    if (targets.length === 0) return false;
    const slots = this.getCharacterSlots();
    return slots.length === targets.length && slots.every((s) => s.state === 'correct');
  });

  /** Số từ đã gõ đúng trên tổng số từ của câu. */
  readonly correctWordCount = computed(
    () => this.getCharacterSlots().filter((slot) => slot.state === 'correct').length,
  );

  readonly totalWordCount = computed(() => this.getCharacterSlots().length);

  /** Tỉ lệ khớp theo từ (0-100). */
  readonly wordMatchPercentage = computed(() => {
    const total = this.totalWordCount();
    return total > 0 ? Math.round((this.correctWordCount() / total) * 100) : 0;
  });

  /** Số từ của câu theo backend — có sẵn cả khi transcript đang bị ẩn. */
  readonly expectedWordCount = computed<number | null>(() => {
    const sentence = this.currentSentence();
    if (!sentence) return null;
    if (typeof sentence.wordCount === 'number' && sentence.wordCount > 0) {
      return sentence.wordCount;
    }
    // Fallback cho backend cũ chưa gửi wordCount: suy ra từ transcript đã mở khoá.
    const total = this.totalWordCount();
    return total > 0 ? total : null;
  });

  /** Số từ người học đã gõ (đếm theo đúng quy tắc chấm điểm). */
  readonly typedWordCount = computed(() => this.typedWords().length);

  /** Các từ đích đã chuẩn hoá — có cả khi transcript còn bị ẩn. */
  readonly answerWords = computed<string[]>(() => {
    const words = this.currentSentence()?.answerWords;
    if (words && words.length > 0) return words;
    // Fallback: transcript đã mở khoá nhưng backend cũ chưa gửi answerWords.
    const transcript = this.effectiveTranscript();
    return transcript ? tokenizeForDisplay(transcript).map((token) => token.normalized) : [];
  });

  /** Độ dài từng từ của câu hiện tại (có cả khi transcript còn bị ẩn). */
  readonly sentenceWordLengths = computed<number[]>(() => {
    const lengths = this.currentSentence()?.wordLengths;
    if (lengths && lengths.length > 0) return lengths;
    const words = this.answerWords();
    if (words.length > 0) return words.map((word) => word.length);
    // Fallback khi transcript đã mở khoá nhưng backend cũ chưa gửi answerWords.
    return this.targetWordTokens().map((token) => token.normalized.length);
  });

  /**
   * Hàng ô chấm tiến độ hiển thị khi transcript còn bị ẩn.
   * <p>Mỗi ô ứng với một từ đích: các ký tự đã gõ hiện thành chữ, phần còn lại
   * hiện thành chấm. Ô đang gõ được tô sáng và chấm kế tiếp sáng màu brand để
   * tạo cảm giác "con trỏ chạy" theo thao tác gõ. Khi backend trả answerWords,
   * mỗi ô còn được tô màu ngay: xanh = đúng, vàng = đúng tiền tố, đỏ = sai.
   */
  readonly typingSlots = computed<TypingSlot[]>(() => {
    const lengths = this.sentenceWordLengths();
    if (lengths.length === 0) return [];

    const typed = this.typedWords();
    const targets = this.answerWords();
    const raw = this.userTyped();
    const revealed = this.revealedWordIndexes();
    const firstLetters = this.firstLetterWordIndexes();
    // Khi vừa gõ dấu cách, con trỏ đã sang từ kế tiếp; ngược lại vẫn đang ở từ cuối.
    const activeIndex = typed.length === 0 ? 0 : /\s$/.test(raw) ? typed.length : typed.length - 1;

    return lengths.map((length, index) => {
      const typedWord = typed[index] ?? '';
      const typedChars = typedWord.split('');
      const dotCount = Math.max(0, length - typedChars.length);
      const target = targets[index];
      const isRevealed = revealed.has(index);

      let state: WordSlotState = 'pending';
      if (typedWord) {
        if (target) {
          state =
            typedWord === target ? 'correct' : target.startsWith(typedWord) ? 'partial' : 'wrong';
        }
      }

      let visual: TypingSlot['visual'] = state;
      let display: string;
      if (isRevealed || state === 'correct') {
        visual = 'correct';
        display = target || typedWord;
      } else if (firstLetters.has(index)) {
        visual = 'hint';
        display = (target?.[0] ?? '') + '•'.repeat(Math.max(0, length - 1));
      } else if (state === 'partial') {
        display = typedWord + '•'.repeat(dotCount);
      } else if (state === 'wrong') {
        display = typedWord;
      } else {
        display = '•'.repeat(length);
      }

      return {
        index,
        typedChars,
        dots: Array.from({ length: dotCount }, () => 0),
        isCurrent: index === activeIndex,
        state,
        display,
        visual,
        isRevealed,
      };
    });
  });

  /** Tiến độ theo số từ đã gõ (0-100). */
  readonly wordProgressPercentage = computed(() => {
    const total = this.expectedWordCount();
    if (!total) return 0;
    return Math.min(100, Math.round((this.typedWordCount() / total) * 100));
  });

  /** Người học đã dùng gợi ý cho câu hiện tại chưa. */
  readonly isCurrentAssisted = computed(() => {
    const sentence = this.currentSentence();
    return sentence ? this.assistedSentenceIds().has(sentence.id) : false;
  });

  readonly targetWordTokens = computed<Array<{ raw: string; normalized: string }>>(() => {
    // Dùng chung hàm chuẩn hoá với backend để số từ luôn khớp (xem
    // features/dictation/utils/word-normalization.ts).
    const transcript = this.effectiveTranscript();
    if (transcript) {
      return tokenizeForDisplay(transcript);
    }
    // Transcript còn bị ẩn: dùng danh sách từ backend gửi kèm để so khớp tức thời,
    // phục vụ tô màu xanh/vàng/đỏ và phím tắt gợi ý trước khi nộp.
    return this.answerWords().map((word) => ({ raw: word, normalized: word }));
  });

  readonly targetWords = computed<string[]>(() =>
    this.targetWordTokens().map((token) => token.normalized),
  );

  readonly typedWords = computed<string[]>(() =>
    this.normalize(this.userTyped())
      .split(/\s+/)
      .filter((w) => w.length > 0),
  );

  constructor() {
    const navigation = inject(PageNavigation);
    navigation.panel('shortcuts', this.isShortcutsModalOpen, false);
    navigation.panel('reset', this.isResetConfirmOpen, false);
    navigation.panel('reveal', this.isRevealConfirmOpen, false);
    effect(() => {
      const lesson = this.lesson();
      if (lesson)
        this.studyTracker.bind('DICTATION', lesson.id, !this.isLoading() && !this.error());
    });
    this.watchKeyboardInset();

    // Nghe paramMap thay vì snapshot: bấm card gợi ý / đổi bài khác id thì
    // Angular TÁI DÙNG component (không chạy lại khởi tạo) ⇒ phải nạp lại theo param.
    this.route.paramMap.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((params) => {
      const changedId = Number(params.get('id'));
      if (changedId && changedId !== this.lesson()?.id) {
        this.loadLesson(changedId);
      }
    });
    const idParam = this.route.snapshot.paramMap.get('id');
    const lessonId = idParam ? Number(idParam) : null;

    if (!lessonId) {
      this.error.set('dictation.invalidLesson');
      this.isLoading.set(false);
      return;
    }

    this.loadLesson(lessonId);

    // Chỉ tự động phát cho LẦN MỞ BÀI ĐẦU TIÊN, và phát từ 0s (không nhảy vào
    // mốc câu đầu). Việc bám mốc segment khi replay/chuyển câu do các thao tác
    // của người dùng (goToSentence / replayCurrent / replaySentence) đảm nhiệm.
    // Effect theo dõi cả playbackMode để khi đổi chế độ sẽ phát lại câu hiện tại
    // bằng player vừa được kích hoạt.
    effect(() => {
      const sentence = this.currentSentence();
      // activePlayer đọc playbackMode() nên effect tự re-run khi đổi chế độ.
      const player = this.activePlayer;
      if (sentence && player?.isReady() && !this.initialPlaybackStarted) {
        setTimeout(() => this.startInitialPlayback(), 80);
      }
    });

    // Đổi câu thì xoá trạng thái mở từ của câu trước (chip trở về dạng mask).
    effect(() => {
      this.currentIndex();
      this.revealedWordIndexes.set(new Set());
      this.firstLetterWordIndexes.set(new Set());
    });

    // Tự động cuộn card câu đang học vào giữa tầm nhìn của danh sách câu bên phải.
    effect(() => {
      const index = this.currentIndex();
      queueMicrotask(() => this.scrollSegmentIntoView(index));
    });
  }

  private scrollSegmentIntoView(index: number): void {
    const rail = this.segmentRail?.nativeElement;
    if (!rail) return;
    const card = rail.querySelector<HTMLElement>(`[data-segment-index="${index}"]`);
    card?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }

  private startInitialPlayback(): void {
    const sentence = this.currentSentence();
    const player = this.activePlayer;
    if (!sentence || !player?.isReady() || this.initialPlaybackStarted) return;

    this.initialPlaybackStarted = true;
    const start = this.computeSegmentStart(this.currentIndex());
    player.playFromBeginning(
      start,
      this.computeSegmentEnd(this.currentIndex()),
      this.currentIndex(),
    );
  }

  // ==========================================================================
  // Header controls (playback mode / tabs)
  // ==========================================================================

  setTab(tab: SidebarTab): void {
    this.activeTab.set(tab);
  }

  openShortcutsModal(): void {
    this.isShortcutsModalOpen.set(true);
    setTimeout(() => {
      this.shortcutsModal?.nativeElement?.focus();
    });
  }

  closeShortcutsModal(): void {
    this.isShortcutsModalOpen.set(false);
    this.focusAnswerInput();
  }

  openResetConfirm(): void {
    this.isResetConfirmOpen.set(true);
    setTimeout(() => {
      this.resetModal?.nativeElement?.focus();
    });
  }

  closeResetConfirm(): void {
    this.isResetConfirmOpen.set(false);
    this.focusAnswerInput();
  }

  confirmResetProgress(): void {
    if (this.isResettingProgress()) return;
    this.closeResetConfirm();
    this.resetProgress();
  }

  retryCurrentSentence(): void {
    this.cancelCountdown();
    this.submitResult.set(null);
    this.submitError.set(null);
    this.revealedWordIndexes.set(new Set());
    this.firstLetterWordIndexes.set(new Set());
    // GIỮ NGUYÊN bài đã gõ: người học nhìn bảng diff để biết sai ở đâu rồi sửa
    // đúng từ đó, thay vì phải xoá và gõ lại cả câu.
    this.replayCurrent();
    this.focusAnswerInput();
  }

  setPlaybackMode(mode: 'video' | 'audio'): void {
    if (this.playbackMode() === mode) return;

    // Dừng player đang chạy trước khi đổi để tránh hai nguồn phát chồng tiếng.
    this.youtubePlayer?.pause();
    this.audioPlayer?.pause();

    this.playbackMode.set(mode);
    try {
      localStorage.setItem('dictation_playback_mode', mode);
    } catch {
      // Bỏ qua nếu localStorage không khả dụng (private mode...).
    }

    // Player mới có thể chưa render/ready ngay sau khi đổi chế độ -> chờ ready rồi phát lại.
    this.replayActiveWhenReady();
  }

  /**
   * Nghe lại N giây cuối vừa nghe.
   * <p>Trước đây mọi lần nghe lại đều phát lại CẢ CÂU từ đầu, nên gặp 1 từ khó
   * cũng phải nghe lại cả câu — rất chậm và phá flow. Nút này chỉ tua về 3 giây
   * cuối để nghe lại đúng chỗ vướng.
   */
  replayLastSeconds(seconds = 3): void {
    const sentence = this.currentSentence();
    const player = this.activePlayer;
    if (!sentence || !player?.isReady()) return;

    const segmentStart = this.computeSegmentStart(this.currentIndex());
    const target = Math.max(segmentStart, this.currentTime() - seconds);
    player.playSegment(target, this.computeSegmentEnd(this.currentIndex()), this.currentIndex());
  }

  /**
   * Cập nhật chiều cao bàn phím mềm đang che mất viewport.
   * <p>Chromium hỗ trợ `interactive-widget=resizes-content` (đã thêm vào meta
   * viewport) nên co gọn viewport luôn. iOS Safari chưa hỗ trợ, nên phải tự tính
   * khoảng che từ `visualViewport` (nghe cả resize lẫn scroll, đọc qua rAF để
   * lấy giá trị ổn định) rồi đặt vào biến `--kb-inset` trên thẻ gốc.
   */
  private watchKeyboardInset(): void {
    if (typeof window === 'undefined' || !window.visualViewport) return;

    const viewport = window.visualViewport;
    let frame = 0;

    const update = (): void => {
      frame = 0;
      const inset = Math.max(0, window.innerHeight - viewport.height - viewport.offsetTop);
      this.keyboardInset.set(inset);
    };

    const schedule = (): void => {
      if (!frame) frame = requestAnimationFrame(update);
    };

    viewport.addEventListener('resize', schedule);
    viewport.addEventListener('scroll', schedule);

    this.destroyRef.onDestroy(() => {
      viewport.removeEventListener('resize', schedule);
      viewport.removeEventListener('scroll', schedule);
      if (frame) cancelAnimationFrame(frame);
    });
  }

  /** Đẩy nội dung thông báo cho trình đọc màn hình (không announce theo keystroke). */
  announce(message: string): void {
    this.announcement.set(message);
  }

  private readStoredPlaybackMode(): 'video' | 'audio' {
    try {
      return localStorage.getItem('dictation_playback_mode') === 'audio' ? 'audio' : 'video';
    } catch {
      return 'video';
    }
  }

  private readStoredBoolean(key: string, defaultValue: boolean): boolean {
    try {
      const val = localStorage.getItem(key);
      if (val === 'true') return true;
      if (val === 'false') return false;
      return defaultValue;
    } catch {
      return defaultValue;
    }
  }

  private readStoredNumber(key: string, defaultValue: number): number {
    try {
      const val = localStorage.getItem(key);
      if (val) {
        const num = parseFloat(val);
        if (!Number.isNaN(num) && num > 0) return num;
      }
      return defaultValue;
    } catch {
      return defaultValue;
    }
  }

  private replayActiveWhenReady(attempt = 0): void {
    const player = this.activePlayer;
    if (player?.isReady()) {
      this.replayCurrent();
      return;
    }
    if (attempt < 40) {
      setTimeout(() => this.replayActiveWhenReady(attempt + 1), 100);
    }
  }

  fullUrl(path: string | null): string {
    if (!path) return '';
    if (path.startsWith('http')) return path;
    const clean = path.replace(/\\/g, '/').replace(/^\/+/, '');
    if (clean.startsWith('uploads/')) {
      return `${API_CONFIG.baseUrl}/${clean}`;
    }
    return `${API_CONFIG.baseUrl}/uploads/${clean}`;
  }

  // ==========================================================================
  // Dynamic Gap Sharing (Bộ thông số chuẩn âm học & DSP)
  // ==========================================================================
  // Trong ngữ âm học, các âm xát/âm gió (/s/, /z/, /ʃ/, /tʃ/) và âm tắt dần cần
  // 80-100ms để nhả trọn âm đuôi. Âm bật đầu (/p/, /b/, /d/, /t/) cần 20-30ms đón âm.
  // SEAM_GUARD là sàn im lặng an toàn tuyệt đối (20ms) ngăn 2 câu chạm nhau.
  private static readonly SEAM_GUARD_SECONDS = 0.02;

  /**
   * Tính điểm bắt đầu phát cho câu tại `index`.
   * Đón âm đầu 30ms nếu có khoảng lặng phía trước, luôn chặn dưới bởi mốc kết thúc
   * của câu trước + 20ms sàn an toàn; pre-roll 0.10s bị co xuống gap/2.
   */
  private computeSegmentStart(index: number): number {
    const sentence = this.sentences()[index];
    if (!sentence) return 0;
    // NGUỒN SỰ THẬT DUY NHẤT: page tự nới (0.10s) và tự chặn; hai player KHÔNG nới thêm.
    // Biên dùng Number.NaN để util dùng khoảng nới ĐẦY ĐỦ (câu đầu không có câu trước).
    const prev = index > 0 ? this.sentences()[index - 1] : undefined;
    const gapBefore = prev ? sentence.startTime - prev.endTime : Number.NaN;
    const bounds = paddedSegmentBounds(
      sentence.startTime,
      sentence.endTime,
      undefined,
      undefined,
      gapBefore,
      Number.NaN,
    );
    if (!prev) {
      return Math.max(0, bounds.seekFrom);
    }
    // F1: mốc từ của Whisper có thể CHỒNG LẤN (đo được 0.66s ở lesson 25). Khi đó hai bên
    // phải dùng CHUNG một "đường nối" là TRUNG ĐIỂM vùng chồng — nếu không mỗi bên cắt
    // một kiểu và có thể tạo cửa sổ rỗng.
    const seam =
      sentence.startTime < prev.endTime
        ? (prev.endTime + sentence.startTime) / 2
        : prev.endTime + DictationPracticePageComponent.SEAM_GUARD_SECONDS;
    return Math.max(seam, bounds.seekFrom);
  }

  /**
   * Tính điểm kết thúc phát cho câu tại `index`.
   * Nới tail 0.40s (bị co xuống gap/2, đo được mốc kết thúc từ của Whisper sớm hơn
   * tiếng nói thật 0.1-0.40s) rồi CHẶN CỨNG bởi mốc bắt đầu câu sau - 20ms sàn an toàn,
   * nên không bao giờ lọt sang từ đầu của câu kế tiếp.
   */
  private computeSegmentEnd(index: number): number {
    const sentence = this.sentences()[index];
    if (!sentence) return 0;
    // NGUỒN SỰ THẬT DUY NHẤT: page tự nới tail (0.40s, bị co xuống gap/2) và tự chặn;
    // hai player KHÔNG nới thêm. Dùng Number.NaN ở câu CUỐI để nới ĐẦY ĐỦ 0.40s
    // (trước đây truyền 0 nên câu cuối bị cụt từ tới ~0.30s).
    const next = this.sentences()[index + 1];
    const gapAfter = next ? next.startTime - sentence.endTime : Number.NaN;
    const bounds = paddedSegmentBounds(
      sentence.startTime,
      sentence.endTime,
      undefined,
      undefined,
      Number.NaN,
      gapAfter,
    );
    if (!next) {
      return bounds.stopAt;
    }
    // F1: đối xứng với computeSegmentStart — dùng CHUNG trung điểm khi mốc từ chồng lấn.
    const seam =
      next.startTime < sentence.endTime
        ? (sentence.endTime + next.startTime) / 2
        : next.startTime - DictationPracticePageComponent.SEAM_GUARD_SECONDS;
    // Không bao giờ lấn sang câu sau, và KHÔNG BAO GIỜ để cửa sổ rỗng/âm.
    return Math.max(Math.min(seam, bounds.stopAt), sentence.startTime + 0.01);
  }

  normalize(str: string): string {
    return (str || '')
      .toLowerCase()
      .replace(/[,.?!;:\"()[\]/\\—–-]/g, ' ')
      .replace(/[»>]+/g, ' ')
      .replace(/['’‘]/g, '')
      .replace(/\s+/g, ' ')
      .trim();
  }

  private loadLesson(id: number): void {
    this.isLoading.set(true);
    this.error.set(null);

    this.dictationService.getById(id).subscribe({
      next: (res) => {
        const data = res.data!;
        this.lesson.set(data);
        this.sentences.set(this.sanitizeSentenceTimestamps(data.sentences ?? []));
        this.loadRelatedLessons(data.id);
        const resumeSentence = Number(this.route.snapshot.queryParamMap.get('sentence'));
        const resumeIndex = this.sentences().findIndex(
          (sentence) => sentence.id === resumeSentence,
        );
        this.currentIndex.set(resumeIndex >= 0 ? resumeIndex : 0);
        this.userTyped.set('');
        this.submitResult.set(null);
        this.initialPlaybackStarted = false;

        // Nạp mốc thời gian theo từ của các câu đã mở khoá (backend chỉ trả cho câu đã học).
        const timings = new Map<number, readonly WordTiming[]>();
        for (const sentence of data.sentences ?? []) {
          if (sentence.wordTimings?.length) {
            timings.set(sentence.id, sentence.wordTimings);
          }
        }
        this.wordTimings.set(timings);

        const lessonTitle = this.transloco.translate('dictation.practiceTitle', {
          title: data.title,
        });
        this.title.setTitle(lessonTitle);
        this.isLoading.set(false);
      },
      error: (err: unknown) => {
        console.error('Failed to load dictation lesson', err);
        this.error.set('dictation.loadError');
        this.isLoading.set(false);
      },
    });
  }

  private sanitizeSentenceTimestamps(
    list: DictationSentenceResponse[],
  ): DictationSentenceResponse[] {
    if (!list || list.length === 0) return list ?? [];

    // Backend đã chuẩn hoá mốc thời gian (speechWindow + lead-in/lead-out), nên FE chỉ
    // giữ kiểm tra an toàn dữ liệu cơ bản: mốc hữu hạn, không âm, endTime > startTime.
    return list.map((sentence) => {
      const rawStart = Number(sentence.startTime);
      const rawEnd = Number(sentence.endTime);
      const startTime = Number.isFinite(rawStart) && rawStart >= 0 ? rawStart : 0;
      const endTime = Number.isFinite(rawEnd) && rawEnd > startTime ? rawEnd : startTime + 0.1;
      if (startTime === sentence.startTime && endTime === sentence.endTime) {
        return sentence;
      }
      return { ...sentence, startTime, endTime };
    });
  }

  // ==========================================================================
  // Sentence navigation & playback
  // ==========================================================================

  goToSentence(index: number): void {
    if (index < 0 || index >= this.sentences().length) return;

    this.cancelCountdown();
    this.currentIndex.set(index);
    this.userTyped.set('');
    this.submitResult.set(null);
    this.submitError.set(null);
    // Gợi ý đã mở là theo TỪNG CÂU: chuyển câu (kể cả quay lại câu cũ) thì các chip che lại
    // như ban đầu, bấm mới hiện. Nếu không xoá, chỉ số từ trùng nhau sẽ làm lộ từ ở câu khác.
    this.revealedWordIndexes.set(new Set());
    this.firstLetterWordIndexes.set(new Set());

    this.playSentenceAt(index);
    this.focusAnswerInput();
    this.announce(
      this.transloco.translate('dictation.sentenceAnnounce', {
        index: index + 1,
        total: this.sentences().length,
      }),
    );
  }

  /** Phát câu tại `index` bằng player đang hoạt động (video hoặc audio). */
  private playSentenceAt(index: number): void {
    const sentence = this.sentences()[index];
    const player = this.activePlayer;
    if (!sentence || !player?.isReady()) return;

    const start = this.computeSegmentStart(index);
    player.playSegment(start, this.computeSegmentEnd(index), index);
  }

  previousSentence(): void {
    const prev = this.currentIndex() - 1;
    if (prev >= 0) {
      this.goToSentence(prev);
    }
  }

  nextSentence(): void {
    const next = this.currentIndex() + 1;
    if (next < this.sentences().length) {
      this.goToSentence(next);
    }
  }

  /** Bật/tắt auto-loop cho RIÊNG phiên làm việc này (không ghi localStorage). */
  toggleAutoLoop(): void {
    this.autoLoop.update((v) => !v);
  }

  setPlaybackRate(speed: number): void {
    this.playbackRate.set(speed);
    this.youtubePlayer?.setPlaybackRate(speed);
    this.audioPlayer?.setPlaybackRate(speed);
    try {
      localStorage.setItem('dictation_playback_rate', String(speed));
    } catch (error) {
      void error;
    }
  }

  cycleSpeed(direction: number): void {
    const speeds = this.speedOptions;
    const cur = this.playbackRate();
    const idx = speeds.findIndex((s) => Math.abs(s - cur) < 0.01);
    let nextIdx = (idx >= 0 ? idx : 2) + direction;
    if (nextIdx < 0) nextIdx = 0;
    if (nextIdx >= speeds.length) nextIdx = speeds.length - 1;
    this.setPlaybackRate(speeds[nextIdx]);
  }

  toggleAutoSubmit(): void {
    this.autoSubmit.update((v) => {
      const next = !v;
      try {
        localStorage.setItem('dictation_auto_submit', String(next));
      } catch (error) {
        void error;
      }
      if (!next) this.cancelCountdown();
      return next;
    });
  }

  toggleAutoNext(): void {
    this.autoNext.update((v) => {
      const next = !v;
      try {
        localStorage.setItem('dictation_auto_next', String(next));
      } catch (error) {
        void error;
      }
      if (!next) this.cancelCountdown();
      return next;
    });
  }

  /**
   * Đếm ngược 3-2-1 trước khi tự động nộp / tự chuyển câu.
   * Người học huỷ được bằng cách gõ thêm hoặc bấm nút huỷ.
   */
  private startCountdown(onDone: () => void): void {
    this.cancelCountdown();
    let remaining = 3;
    this.countdown.set(remaining);
    this.countdownTimer = setInterval(() => {
      remaining -= 1;
      if (remaining <= 0) {
        this.cancelCountdown();
        onDone();
        return;
      }
      this.countdown.set(remaining);
    }, 1000);
  }

  cancelCountdown(): void {
    if (this.countdownTimer) {
      clearInterval(this.countdownTimer);
      this.countdownTimer = null;
    }
    if (this.countdown() !== null) {
      this.countdown.set(null);
      this.announce(this.transloco.translate('dictation.countdownCancelled'));
    }
  }

  /** Bật/tắt khung "Dịch" cho RIÊNG phiên làm việc này (không ghi localStorage). */
  toggleShowTranslation(): void {
    this.showTranslation.update((v) => !v);
  }

  /** "Đặt lại tiến độ": chỉ reset cục bộ sau khi backend xác nhận thành công. */
  resetProgress(): void {
    const curLesson = this.lesson();
    if (!curLesson?.id || this.isResettingProgress()) return;

    this.isResettingProgress.set(true);
    this.dictationService.resetProgress(curLesson.id).subscribe({
      next: () => {
        this.sentences.update((list) =>
          list.map((s) => ({ ...s, transcript: null, wordTimings: [] })),
        );
        this.wordTimings.set(new Map());
        this.revealedWordIndexes.set(new Set());
        this.firstLetterWordIndexes.set(new Set());
        this.assistedSentenceIds.set(new Set());
        this.cancelCountdown();
        this.currentIndex.set(0);
        this.userTyped.set('');
        this.submitResult.set(null);
        this.submitError.set(null);
        this.initialPlaybackStarted = false;
        this.isResettingProgress.set(false);
        this.toast.success(this.transloco.translate('dictation.resetSuccess'));
        this.announce(this.transloco.translate('dictation.resetSuccess'));
        if (this.sentences().length > 0) {
          this.playSentenceAt(0);
        }
        this.focusAnswerInput();
      },
      error: () => {
        this.isResettingProgress.set(false);
        this.toast.error(this.transloco.translate('dictation.resetError'));
        this.announce(this.transloco.translate('dictation.resetError'));
      },
    });
  }

  readonly segmentProgress = computed(() => {
    const s = this.currentSentence();
    if (!s || s.endTime <= s.startTime) return 0;
    const current = this.currentTime();
    const progress = ((current - s.startTime) / (s.endTime - s.startTime)) * 100;
    return Math.max(0, Math.min(100, progress));
  });

  seekToProgress(event: MouseEvent): void {
    const s = this.currentSentence();
    const player = this.activePlayer;
    if (!s || !player?.isReady()) return;
    const target = event.currentTarget as HTMLElement;
    if (!target) return;
    const rect = target.getBoundingClientRect();
    const clickX = event.clientX - rect.left;
    const ratio = Math.max(0, Math.min(1, clickX / rect.width));
    const targetTime = s.startTime + ratio * (s.endTime - s.startTime);
    player.seekTo(targetTime);
  }

  // ==========================================================================
  // Global keyboard shortcuts
  // ==========================================================================

  @HostListener('window:keydown', ['$event'])
  handleGlobalKeydown(event: KeyboardEvent): void {
    // Khi modal đang mở, chỉ nhận Escape để đóng modal, không kích hoạt shortcut học bài
    if (this.isShortcutsModalOpen() || this.isResetConfirmOpen()) {
      if (event.key === 'Escape') {
        event.preventDefault();
        this.closeShortcutsModal();
        this.closeResetConfirm();
      }
      return;
    }

    // Đánh dấu đã dùng Control theo tổ hợp (Ctrl+phím khác) để không replay nhầm
    // khi người dùng nhả phím Control.
    if (event.ctrlKey && event.key !== 'Control') {
      this.controlComboPressed = true;
    }

    // Alt+H: gợi ý chữ cái đầu còn thiếu.
    // Alt+R: điền từ đúng cho chỗ sai đầu tiên (không còn kẹt ở tiền tố).
    if (event.altKey && event.code === 'KeyH') {
      event.preventDefault();
      this.hintFirstLetter();
      return;
    }
    if (event.altKey && event.code === 'KeyR') {
      event.preventDefault();
      this.hintFixFirstWrong();
      return;
    }

    // Space (khi không gõ trong ô nhập liệu): Play/Pause player đang hoạt động.
    if (event.code === 'Space' && !event.ctrlKey && !event.altKey && !event.metaKey) {
      const target = event.target as HTMLElement | null;
      if (!target || target === document.body) {
        event.preventDefault();
        this.activePlayer?.toggle();
        return;
      }
    }

    // Escape: chỉ đóng modal. Trước đây Escape vừa đóng modal vừa replay câu,
    // khiến người dùng quen "Escape = thoát/hủy" bị phát lại audio bất ngờ.
    if (event.key === 'Escape') {
      if (this.isShortcutsModalOpen()) {
        event.preventDefault();
        this.closeShortcutsModal();
        return;
      }
      if (this.isResetConfirmOpen()) {
        event.preventDefault();
        this.closeResetConfirm();
        return;
      }
      if (this.isRevealConfirmOpen()) {
        event.preventDefault();
        this.cancelReveal();
        return;
      }
      return;
    }

    // Phím ?: mở modal phím tắt (chỉ khi không gõ trong input)
    if (event.key === '?' && (event.target as HTMLElement)?.tagName !== 'INPUT') {
      event.preventDefault();
      this.openShortcutsModal();
      return;
    }

    // Alt+L: bật/tắt loop khi không gõ trong input.
    // (Trước đây dùng phím "L" đơn — vi phạm WCAG 2.1.4 Character Key Shortcuts
    // vì bắt người dùng nhấn 1 phím chữ để kích hoạt chức năng.)
    if (event.altKey && (event.key === 'l' || event.key === 'L')) {
      event.preventDefault();
      this.toggleAutoLoop();
      return;
    }

    // Ctrl+Space: Replay câu hiện tại
    if (event.ctrlKey && event.code === 'Space') {
      event.preventDefault();
      this.replayCurrent();
      this.focusAnswerInput();
      return;
    }

    if (event.ctrlKey && event.key === 'ArrowLeft') {
      event.preventDefault();
      this.previousSentence();
      return;
    }

    if (event.ctrlKey && event.key === 'ArrowRight') {
      event.preventDefault();
      this.nextSentence();
      return;
    }

    if (event.ctrlKey && event.key === 'ArrowUp') {
      event.preventDefault();
      this.cycleSpeed(1);
      return;
    }

    if (event.ctrlKey && event.key === 'ArrowDown') {
      event.preventDefault();
      this.cycleSpeed(-1);
      return;
    }
  }

  @HostListener('window:keyup', ['$event'])
  handleGlobalKeyup(event: KeyboardEvent): void {
    if (event.key === 'Control') {
      // Chỉ replay khi Control được nhấn đơn thuần (không ghép Ctrl + phím khác),
      // tránh phá vỡ các tổ hợp Ctrl+Arrow/Ctrl+Space.
      if (!this.controlComboPressed) {
        this.replayCurrent();
        this.focusAnswerInput();
      }
      this.controlComboPressed = false;
    }
  }

  onInputKeydown(_event: KeyboardEvent): void {
    // Để phím Tab di chuyển focus tự nhiên theo chuẩn WCAG 2.1.2
  }

  onTypingInput(value: string): void {
    // Sửa lại ⇒ xoá trạng thái ĐÃ CHẤM để Enter tiếp theo nộp lại
    if (this.submitResult()) {
      this.submitResult.set(null);
      this.submitError.set(null);
    }
    this.userTyped.set(value);
    this.submitError.set(null);
    // Gõ thêm là hành động chủ động → huỷ đếm ngược tự động.
    this.cancelCountdown();
    this.youtubePlayer?.clearLoopTimer();
    this.audioPlayer?.clearLoopTimer();
    this.autoGrowTextarea();
    if (
      this.autoSubmit() &&
      this.isSentenceComplete() &&
      !this.isSubmitting() &&
      !this.submitResult()
    ) {
      this.startCountdown(() => {
        if (this.isSentenceComplete() && !this.submitResult() && !this.isSubmitting()) {
          this.submitAnswer();
        }
      });
    }
  }

  /**
   * Tự giãn chiều cao ô nhập theo nội dung (1-4 dòng) để câu dài không bị tràn
   * ngang và người học review lại được toàn bộ câu mình đã gõ.
   */
  autoGrowTextarea(): void {
    const el = this.answerInput?.nativeElement;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 160)}px`;
  }

  private focusAnswerInput(): void {
    setTimeout(() => {
      const input = this.answerInput?.nativeElement;
      if (!input || input.disabled) return;

      input.focus();
      const cursorPosition = input.value.length;
      input.setSelectionRange(cursorPosition, cursorPosition);
      this.autoGrowTextarea();
    });
  }

  onPrimaryAction(): void {
    if (this.submitResult()) {
      if (this.currentIndex() < this.sentences().length - 1) {
        this.nextSentence();
      } else {
        this.goBackToList();
      }
      return;
    }

    if (this.userTyped().trim()) {
      this.submitAnswer();
    }
  }

  onAnswerEnter(event: Event): void {
    const keyboardEvent = event as KeyboardEvent;
    // IME (Unikey/EVKey tiếng Việt): Enter đang compose chưa phải Enter thật.
    if (keyboardEvent.isComposing) return;
    event.preventDefault();
    if (this.isSubmitting()) return;
    this.onEnterAction();
  }

  /**
   * ENTER: chưa nộp ⇒ nộp. Đã nộp + đúng 100% ⇒ sang câu.
   * Còn lại (chưa đúng 100%) ⇒ NỘP LẠI (dù không sửa gì) — không tự sang câu.
   */
  onEnterAction(): void {
    if (this.submitResult() && this.isSentenceComplete()) {
      this.onPrimaryAction();
      return;
    }
    if (this.userTyped().trim()) {
      this.submitAnswer();
    }
  }

  /**
   * Alt+R — mở trọn từ chưa lộ đầu tiên (giống S English "Reveal word").
   * <p>Gợi ý chỉ thay đổi hiển thị của chip, không tự chèn chữ vào ô nhập.
   */
  hintFixFirstWrong(): void {
    const slot = this.typingSlots().find(
      (candidate) => !candidate.isRevealed && candidate.visual !== 'correct',
    );
    if (!slot) return;

    const next = new Set(this.revealedWordIndexes());
    next.add(slot.index);
    this.revealedWordIndexes.set(next);
    this.clearFirstLetter(slot.index);
    this.markAssisted();
    this.focusAnswerInput();
  }

  /** Alt+H — mở chữ cái đầu của từ chưa lộ đầu tiên (giống S English "1st letter"). */
  hintFirstLetter(): void {
    const slot = this.typingSlots().find(
      (candidate) =>
        !candidate.isRevealed && candidate.visual !== 'hint' && candidate.visual !== 'correct',
    );
    if (!slot) return;

    const next = new Set(this.firstLetterWordIndexes());
    next.add(slot.index);
    this.firstLetterWordIndexes.set(next);
    this.clearRevealed(slot.index);
    this.markAssisted();
    this.focusAnswerInput();
  }

  /**
   * Chip có thể bấm để ẩn/hiện từ.
   * <p>KHÔNG chặn theo "câu đã hoàn tất" nữa: khi quay lại một câu đã trả lời, ô nhập đã được
   * xoá trống nên các từ hiện lại dạng che ••• — người học vẫn phải bấm ra xem được.
   */
  canRevealWord(slot: TypingSlot): boolean {
    return slot.index < this.answerWords().length;
  }

  /** Bấm chip để ẩn/hiện trọn từ tại vị trí đó (đánh dấu đã dùng gợi ý khi mở). */
  revealWordAt(index: number): void {
    const target = this.answerWords()[index];
    if (!target) return;

    const revealed = this.revealedWordIndexes();
    const next = new Set(revealed);
    if (next.has(index)) {
      next.delete(index);
    } else {
      next.add(index);
      this.markAssisted();
    }
    this.revealedWordIndexes.set(next);
    this.clearFirstLetter(index);
  }

  /** Mở tất cả chip của câu hiện tại (giống nút "Show all" của S English). */
  showAllWords(): void {
    const total = this.typingSlots().length;
    if (total === 0) return;
    this.revealedWordIndexes.set(new Set(Array.from({ length: total }, (_, index) => index)));
    this.firstLetterWordIndexes.set(new Set());
    this.markAssisted();
  }

  private clearRevealed(index: number): void {
    this.revealedWordIndexes.update((set) => {
      if (!set.has(index)) return set;
      const next = new Set(set);
      next.delete(index);
      return next;
    });
  }

  private clearFirstLetter(index: number): void {
    this.firstLetterWordIndexes.update((set) => {
      if (!set.has(index)) return set;
      const next = new Set(set);
      next.delete(index);
      return next;
    });
  }

  /** Mở cả câu: điền trọn transcript hiện có vào ô nhập để học sinh đối chiếu. */
  hintShowSentence(): void {
    const text = this.effectiveTranscript();
    if (!text) return;
    this.userTyped.set(text);
    this.focusAnswerInput();
  }

  /**
   * "Hiện tất cả" giờ phải qua xác nhận 2 bước và đánh dấu câu là ĐÃ DÙNG GỢI Ý.
   * <p>Trước đây bấm một cái là điền thẳng đáp án vào ô nhập; nộp lên là đạt
   * 100% và câu bị mở khoá transcript vĩnh viễn mà học sinh chưa chép được từ nào.
   */
  openRevealConfirm(): void {
    if (!this.effectiveTranscript()) return;
    this.isRevealConfirmOpen.set(true);
    setTimeout(() => this.revealConfirmButton?.nativeElement?.focus());
  }

  cancelReveal(): void {
    this.isRevealConfirmOpen.set(false);
    this.focusAnswerInput();
  }

  confirmRevealAll(): void {
    this.isRevealConfirmOpen.set(false);
    this.markAssisted();
    this.hintShowSentence();
  }

  /** Ghi nhận người học đã dùng gợi ý cho câu hiện tại. */
  private markAssisted(): void {
    const sentence = this.currentSentence();
    if (!sentence) return;
    this.assistedSentenceIds.update((set) => {
      if (set.has(sentence.id)) return set;
      const next = new Set(set);
      next.add(sentence.id);
      return next;
    });
  }

  submitAnswer(): void {
    const sentence = this.currentSentence();
    const answer = this.userTyped().trim();
    if (!sentence || !answer || this.isSubmitting()) return;

    this.isSubmitting.set(true);
    this.submitError.set(null);

    this.dictationService
      .submitSentence(sentence.id, {
        userAnswer: answer,
        assisted: this.isCurrentAssisted(),
      })
      .subscribe({
        next: (res) => {
          const result = res.data!;
          this.submitResult.set(result);

          // Chưa đúng 100% ⇒ nháy ĐỎ toàn bộ chip rồi tự khôi phục
          if (result.accuracy < 100) {
            this.wrongFlash.set(false);
            setTimeout(() => this.wrongFlash.set(true));
            setTimeout(() => this.wrongFlash.set(false), 700);
          }

          // Lưu mốc thời gian theo từ của câu vừa nộp để bấm từ sai nghe đúng từ đó.
          if (result.wordTimings?.length) {
            this.wordTimings.update((current) => {
              const next = new Map(current);
              next.set(sentence.id, result.wordTimings!);
              return next;
            });
          }
          // Rail danh sách câu bên trái mở transcript khi câu chấm ĐÚNG 100% — kể cả khi có
          // dùng gợi ý (đã qua câu thì cần đối chiếu đáp án đầy đủ; backend cũng mở khoá như vậy).
          if (result.accuracy >= 100) {
            this.patchCurrentSentenceTranscript(sentence.id, result.correctTranscript);
          }
          this.isSubmitting.set(false);

          this.announce(
            this.transloco.translate('dictation.resultAnnounce', {
              pct: result.accuracy,
              wrong: (result.breakdown?.missing ?? 0) + (result.breakdown?.substituted ?? 0),
              extra: result.breakdown?.extra ?? 0,
            }),
          );

          if (
            this.autoNext() &&
            result.accuracy >= 80 &&
            this.currentIndex() < this.sentences().length - 1
          ) {
            this.startCountdown(() => {
              if (this.currentSentence()?.id === sentence.id) {
                this.nextSentence();
              }
            });
          } else {
            this.focusAnswerInput();
          }
        },
        error: (err: unknown) => {
          console.error('Submit failed', err);
          this.submitError.set('dictation.submitFailed');
          this.isSubmitting.set(false);
          this.focusAnswerInput();
        },
      });
  }

  private patchCurrentSentenceTranscript(
    sentenceId: number,
    transcript: string | null | undefined,
  ): void {
    const unlocked = transcript?.trim();
    if (!unlocked) return;

    this.sentences.update((list) =>
      this.sanitizeSentenceTimestamps(
        list.map((sentence) =>
          sentence.id === sentenceId ? { ...sentence, transcript: unlocked } : sentence,
        ),
      ),
    );
  }

  // ==========================================================================
  // Player event handlers
  // ==========================================================================

  onPlayerReady(): void {
    this.startInitialPlayback();
    this.syncDuration();
  }

  onTimeChange(time: number): void {
    this.currentTime.set(time);
    this.syncDuration();
  }

  private syncDuration(): void {
    const d = this.activePlayer?.duration?.();
    if (typeof d === 'number' && d > 0) {
      this.duration.set(d);
    }
  }

  replayCurrent(): void {
    const sentence = this.currentSentence();
    const player = this.activePlayer;
    if (!sentence || !player?.isReady()) return;

    const start = this.computeSegmentStart(this.currentIndex());
    player.playSegment(start, this.computeSegmentEnd(this.currentIndex()), this.currentIndex());
  }

  /** Nút tròn lớn trung tâm: đang phát thì tạm dừng, ngược lại tiếp tục phát hoặc phát lại từ đầu câu. */
  onPlayPauseClick(): void {
    const player = this.activePlayer;
    if (!player?.isReady()) return;
    if (this.isPlaying()) {
      player.pause();
    } else {
      const s = this.currentSentence();
      const current = this.currentTime();
      if (s && current >= s.startTime && current < s.endTime - 0.2) {
        player.play();
      } else {
        this.replayCurrent();
      }
    }
  }

  onScrubberKeydown(event: KeyboardEvent): void {
    const s = this.currentSentence();
    const player = this.activePlayer;
    if (!s || !player?.isReady()) return;
    const step = Math.max(0.5, (s.endTime - s.startTime) * 0.05);
    if (event.key === 'ArrowLeft' || event.key === 'ArrowDown') {
      event.preventDefault();
      player.seekTo(Math.max(s.startTime, this.currentTime() - step));
    } else if (event.key === 'ArrowRight' || event.key === 'ArrowUp') {
      event.preventDefault();
      player.seekTo(Math.min(s.endTime, this.currentTime() + step));
    } else if (event.key === 'Home') {
      event.preventDefault();
      player.seekTo(s.startTime);
    } else if (event.key === 'End') {
      event.preventDefault();
      player.seekTo(s.endTime);
    }
  }

  onModalKeydown(event: KeyboardEvent, modalEl: HTMLElement): void {
    if (event.key !== 'Tab') return;
    const focusable = modalEl.querySelectorAll<HTMLElement>(
      'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
    );
    if (focusable.length === 0) return;
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    if (event.shiftKey) {
      if (document.activeElement === first) {
        event.preventDefault();
        last.focus();
      }
    } else {
      if (document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    }
  }

  replaySentence(index: number, event: Event): void {
    event.stopPropagation();
    if (index < 0 || index >= this.sentences().length) return;

    if (index !== this.currentIndex()) {
      this.goToSentence(index);
      return;
    }

    this.playSentenceAt(index);
  }

  /**
   * Bấm vào một từ: nếu có mốc thời gian theo từ thì tua thẳng tới đúng từ đó
   * (nghe đúng từ mình gõ sai — thứ mà trước đây phải nghe lại cả câu),
   * ngược lại thì nghe lại cả câu.
   */
  /**
   * Bấm chip từ ở khối "Transcript đã mở khoá":
   *   - từ còn che (•••) ⇒ HIỆN từ đó (tính là đã dùng gợi ý, giống Alt+R);
   *   - từ đã hiện      ⇒ NGHE LẠI đúng từ đó.
   */
  onWordClick(wordIndex: number): void {
    const slot = this.getCharacterSlots()[wordIndex];
    if (slot && slot.display.includes('•')) {
      this.revealWordAt(wordIndex);
      this.focusAnswerInput();
      return;
    }

    const sentence = this.currentSentence();
    const player = this.activePlayer;
    if (!sentence || !player?.isReady()) {
      this.focusAnswerInput();
      return;
    }

    const timing = this.wordTimingFor(sentence.id, wordIndex);
    if (timing) {
      // Cap CẢ HAI đầu vào cửa sổ của CÂU: mốc từ của Whisper có thể lệch vài trăm ms,
      // nếu không cap thì có thể phát lấn sang câu trước/sau hoặc tạo cửa sổ rỗng.
      const wordFrom = Math.max(timing.start, this.computeSegmentStart(this.currentIndex()));
      const wordTo = Math.min(timing.end, this.computeSegmentEnd(this.currentIndex()));
      player.playSegment(wordFrom, Math.max(wordTo, wordFrom + 0.05), this.currentIndex());
    } else {
      this.replayCurrent();
    }
    this.focusAnswerInput();
  }

  /** Mốc thời gian của từ thứ `wordIndex` trong câu `sentenceId` (null nếu không có). */
  wordTimingFor(sentenceId: number, wordIndex: number): WordTiming | null {
    const timings = this.wordTimings().get(sentenceId);
    if (!timings) return null;
    return timings.find((timing) => timing.index === wordIndex) ?? null;
  }

  /** Nhãn/tooltip của nút từ: còn che ⇒ "Xem từ"; đã hiện ⇒ nghe lại theo mốc thời gian từ. */
  wordClickLabel(wordIndex: number): string {
    const slot = this.getCharacterSlots()[wordIndex];
    if (slot && slot.display.includes('•')) {
      return this.transloco.translate('dictation.wordHint');
    }
    const sentence = this.currentSentence();
    const hasTiming = sentence ? this.wordTimingFor(sentence.id, wordIndex) !== null : false;
    return hasTiming
      ? this.transloco.translate('dictation.replayThisWord')
      : this.transloco.translate('dictation.clickToReplayWord');
  }

  /** Tải danh sách bài cùng chủ đề; lỗi/không có thì để rỗng (tab hiện thông báo). */
  private loadRelatedLessons(lessonId: number): void {
    this.dictationService.getRelatedLessons(lessonId).subscribe({
      next: (res) =>
        this.relatedLessons.set(
          (res.data ?? []).map((item) => ({
            id: item.id,
            title: item.title,
            level: item.level ?? null,
            thumbnail: this.fullUrl(item.thumbnailUrl),
          })),
        ),
      error: () => this.relatedLessons.set([]),
    });
  }

  /** Mở bài gợi ý (cùng route luyện, đổi id). */
  openRelatedLesson(id: number): void {
    void this.router.navigate(['/home/dictation', id]);
  }

  goBackToList(): void {
    this.navigationHistory.parent('/home/dictation');
  }

  formatTime(seconds: number): string {
    if (Number.isNaN(seconds) || seconds < 0) return '00:00';
    const m = Math.floor(seconds / 60);
    const s = Math.floor(seconds % 60);
    return `${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
  }

  isSentenceUnlocked(sentence: DictationSentenceResponse): boolean {
    return Boolean(sentence.transcript?.trim());
  }

  /** Số từ của một câu (ưu tiên wordCount backend, sau đó wordLengths/transcript). */
  sentenceWordCount(sentence: DictationSentenceResponse): number {
    if (typeof sentence.wordCount === 'number' && sentence.wordCount > 0) {
      return sentence.wordCount;
    }
    if (sentence.wordLengths?.length) {
      return sentence.wordLengths.length;
    }
    return tokenizeForDisplay(this.stripSpeakerMarkers(sentence.transcript ?? '')).length;
  }

  /** Dải ô tiến độ (tối đa 20 ô) hiển thị trong rail bên phải. */
  segmentBars(sentence: DictationSentenceResponse): number[] {
    return Array.from(
      { length: Math.min(this.sentenceWordCount(sentence), 20) },
      (_, index) => index,
    );
  }

  /**
   * Số chấm của MỘT TỪ trong rail (kiểu S English): bằng số ký tự của từ đó.
   * Kẹp trong khoảng 2–10 chấm để từ rất ngắn/dài vẫn nhìn gọn.
   */
  sentenceDotOffsets(sentence: DictationSentenceResponse, wordIndex: number): number[] {
    const lengths = sentence.wordLengths ?? [];
    const length = lengths[wordIndex] ?? 3;
    return Array.from({ length: Math.min(Math.max(length, 2), 10) }, (_, index) => index);
  }

  /** Xem trước câu trong sidebar: transcript nếu đã mở khoá. */
  getSentencePreview(sentence: DictationSentenceResponse): string {
    return this.stripSpeakerMarkers(sentence.transcript ?? '').trim();
  }

  /**
   * Aligns typed words to target words with a word-level LCS so a skipped word
   * does not shift (and falsely mark wrong) every following word.
   */
  private alignWords(targets: string[], typed: string[]): Array<number | null> {
    const n = targets.length;
    const m = typed.length;
    const map: Array<number | null> = new Array(n).fill(null);
    if (n === 0 || m === 0) return map;

    const dp: number[][] = Array.from({ length: n + 1 }, () => new Array(m + 1).fill(0));
    for (let i = n - 1; i >= 0; i--) {
      for (let j = m - 1; j >= 0; j--) {
        dp[i][j] =
          targets[i] === typed[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
      }
    }

    let i = 0;
    let j = 0;
    while (i < n && j < m) {
      if (targets[i] === typed[j]) {
        map[i] = j;
        i++;
        j++;
      } else if (dp[i + 1][j] >= dp[i][j + 1]) {
        i++;
      } else {
        j++;
      }
    }

    const usedTyped = new Array(m).fill(false);
    for (const typedIndex of map) {
      if (typedIndex !== null) usedTyped[typedIndex] = true;
    }
    let cursor = 0;
    for (let ti = 0; ti < n; ti++) {
      if (map[ti] !== null) continue;
      while (cursor < m && usedTyped[cursor]) cursor++;
      if (cursor < m) {
        map[ti] = cursor;
        usedTyped[cursor] = true;
        cursor++;
      }
    }

    return map;
  }

  getCharacterSlots(): WordSlot[] {
    const targets = this.targetWords();
    const tokens = this.targetWordTokens();
    const typed = this.typedWords();
    const alignment = this.alignWords(targets, typed);
    let currentFound = false;

    return targets.map((target, index) => {
      const typedIndex = alignment[index];
      const typedWord = typedIndex !== null ? typed[typedIndex] : undefined;
      const rawText = tokens[index]?.raw || target;
      let state: WordSlotState;
      let display: string;

      if (typedWord === undefined) {
        state = 'pending';
        display = '•'.repeat(target.length);
      } else if (typedWord === target) {
        state = 'correct';
        display = rawText;
      } else if (typedWord.length > 0 && target.startsWith(typedWord)) {
        state = 'partial';
        display = typedWord + '•'.repeat(target.length - typedWord.length);
      } else {
        state = 'wrong';
        display =
          typedWord.length >= target.length
            ? typedWord
            : typedWord + '•'.repeat(target.length - typedWord.length);
      }

      const isCurrent = !currentFound && state !== 'correct';
      if (isCurrent) currentFound = true;

      return {
        index,
        text: state === 'correct' ? rawText : target,
        typed: typedWord ?? '',
        display,
        state,
        isCurrent,
        typedIndex,
      };
    });
  }
}
