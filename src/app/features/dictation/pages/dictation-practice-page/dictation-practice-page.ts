import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  ElementRef,
  HostListener,
  inject,
  signal,
  ViewChild,
} from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { Title } from '@angular/platform-browser';
import { DictationService } from '../../services/dictation.service';
import { DictationLessonResponse, DictationSentenceResponse } from '../../dto/dictation-lesson.dto';
import { YoutubePlayerComponent } from '../../components/youtube-player/youtube-player';
import { DictationAudioPlayerComponent } from '../../components/dictation-audio-player/dictation-audio-player';
import { DictationSubmitResponse } from '../../dto/dictation-submit.dto';
import { API_CONFIG } from '../../../../core/config/api.config';

export type WordSlotState = 'correct' | 'partial' | 'wrong' | 'pending';
export type DictationMode = 'shadowing' | 'dictation' | 'listen';
export type SidebarTab = 'transcript' | 'tips';

export interface WordSlot {
  index: number;
  text: string;
  typed: string;
  display: string;
  state: WordSlotState;
  isCurrent: boolean;
}

@Component({
  selector: 'app-dictation-practice-page',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    RouterLink,
    TranslocoDirective,
    YoutubePlayerComponent,
    DictationAudioPlayerComponent,
  ],
  templateUrl: './dictation-practice-page.html',
  styleUrl: './dictation-practice-page.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DictationPracticePageComponent {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly dictationService = inject(DictationService);
  private readonly title = inject(Title);
  private readonly transloco = inject(TranslocoService);

  @ViewChild(YoutubePlayerComponent) youtubePlayer?: YoutubePlayerComponent;
  @ViewChild(DictationAudioPlayerComponent) audioPlayer?: DictationAudioPlayerComponent;
  @ViewChild('answerInput') answerInput?: ElementRef<HTMLInputElement>;
  @ViewChild('segmentRail') segmentRail?: ElementRef<HTMLElement>;

  /** Trạng thái phát của player đang hoạt động (đồng bộ từ output isPlayingChange). */
  readonly isPlaying = signal(false);

  /** Vị trí phát hiện tại & tổng thời lượng media (giây). */
  readonly currentTime = signal(0);
  readonly duration = signal(0);

  // Chế độ phát: 'video' (YouTube) hoặc 'audio' (file mp3 tải sẵn) — giống SEnglish.
  readonly playbackMode = signal<'video' | 'audio'>(this.readStoredPlaybackMode());

  /** Chế độ luyện tập trên nhóm pill ở header. */
  readonly activeMode = signal<DictationMode>('dictation');

  /** Tab đang chọn trong sidebar phải. */
  readonly activeTab = signal<SidebarTab>('transcript');

  readonly lesson = signal<DictationLessonResponse | null>(null);
  readonly sentences = signal<DictationSentenceResponse[]>([]);
  readonly currentIndex = signal(0);
  readonly isLoading = signal(true);
  readonly error = signal<string | null>(null);

  // Live dictation state
  readonly userTyped = signal('');
  readonly submitResult = signal<DictationSubmitResponse | null>(null);
  readonly isSubmitting = signal(false);

  // Player options & Loop controls
  readonly autoLoop = signal<boolean>(false);
  readonly pauseDelay = signal<number>(1.5);
  readonly playbackRate = signal<number>(1.0);
  readonly autoAdvance = signal<boolean>(true);
  readonly showTranslation = signal<boolean>(false);
  readonly showAllTranscripts = signal<boolean>(false);
  readonly favorite = signal<boolean>(false);
  readonly reportedIndex = signal<number | null>(null);

  readonly pauseDelayOptions = [1.0, 1.5, 2.0, 3.0] as const;
  readonly speedPills: readonly number[] = [0.5, 0.75, 1.0, 1.25, 1.5];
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

  readonly typingMatchPercentage = computed(() => {
    const slots = this.getCharacterSlots();
    if (slots.length === 0) return 0;
    let totalChars = 0;
    let correctChars = 0;
    for (const slot of slots) {
      totalChars += slot.text.length;
      if (slot.state === 'correct') {
        correctChars += slot.text.length;
      } else if (slot.state === 'partial') {
        correctChars += slot.typed.length;
      }
    }
    return totalChars > 0 ? Math.min(100, Math.round((correctChars / totalChars) * 100)) : 0;
  });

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

  /** Độ chính xác tổng hợp (0-100). */
  readonly accuracyPercentage = computed(() => {
    const result = this.submitResult();
    if (result && typeof result.accuracy === 'number') {
      return Math.round(result.accuracy);
    }
    return this.wordMatchPercentage();
  });

  readonly isFinished = computed(() => {
    return (
      this.sentences().length > 0 &&
      this.currentIndex() === this.sentences().length - 1 &&
      this.submitResult() !== null
    );
  });

  // Live matching: longest correct normalized prefix.
  readonly matchedLength = computed(() => {
    const correct = this.normalize(this.effectiveTranscript());
    const typed = this.normalize(this.userTyped());
    let i = 0;
    while (i < correct.length && i < typed.length && correct[i] === typed[i]) {
      i++;
    }
    return i;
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

  readonly words = computed(() => {
    const text = this.effectiveTranscript().trim();
    if (!text) return [];
    return text.split(/\s+/).map((w) => w.replace(/[.,!?;:]$/, ''));
  });

  readonly targetWordTokens = computed<Array<{ raw: string; normalized: string }>>(() => {
    const text = this.effectiveTranscript().trim();
    if (!text) return [];
    return text
      .split(/\s+/)
      .map((token) => ({
        raw: token.replace(/^[^a-z0-9']+|[^a-z0-9']+$/gi, ''),
        normalized: this.normalize(token),
      }))
      .filter((token) => token.normalized.length > 0);
  });

  readonly targetWords = computed<string[]>(() =>
    this.targetWordTokens().map((token) => token.normalized),
  );

  readonly typedWords = computed<string[]>(() =>
    this.normalize(this.userTyped())
      .split(/\s+/)
      .filter((w) => w.length > 0),
  );

  /** Danh từ riêng trong câu (viết hoa, không ở đầu câu) — hiển thị badge gợi ý. */
  readonly properNouns = computed<string[]>(() => {
    const tokens = this.targetWordTokens();
    const found: string[] = [];
    tokens.forEach((token, i) => {
      if (i > 0 && /^[A-Z][A-Za-z'’-]+$/.test(token.raw) && !found.includes(token.raw)) {
        found.push(token.raw);
      }
    });
    return found;
  });

  readonly revealedWordCount = computed(() => {
    let count = 0;
    let pos = 0;
    const matched = this.matchedLength();

    for (const word of this.words()) {
      const w = this.normalize(word);
      if (pos + w.length <= matched) {
        count++;
        pos += w.length + 1;
      } else {
        break;
      }
    }
    return count;
  });

  constructor() {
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
      if (
        sentence &&
        player?.isReady() &&
        !this.initialPlaybackStarted &&
        this.activeMode() === 'dictation'
      ) {
        setTimeout(() => this.startInitialPlayback(), 80);
      }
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
    player.playFromBeginning(start, this.computeSegmentEnd(this.currentIndex()), this.currentIndex());
  }

  // ==========================================================================
  // Header controls (mode / playback mode / favourite / tabs)
  // ==========================================================================

  setMode(mode: DictationMode): void {
    if (this.activeMode() === mode) return;

    if (mode !== 'dictation') {
      this.youtubePlayer?.pause();
      this.audioPlayer?.pause();
    }

    this.activeMode.set(mode);

    if (mode === 'dictation') {
      this.replayActiveWhenReady();
      this.focusAnswerInput();
    }
  }

  setTab(tab: SidebarTab): void {
    this.activeTab.set(tab);
  }

  toggleFavorite(): void {
    this.favorite.update((v) => !v);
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

  private readStoredPlaybackMode(): 'video' | 'audio' {
    try {
      return localStorage.getItem('dictation_playback_mode') === 'audio' ? 'audio' : 'video';
    } catch {
      return 'video';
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
  private static readonly LEAD_OUT_MAX_SECONDS = 0.10;
  private static readonly LEAD_IN_MAX_SECONDS = 0.03;
  private static readonly SEAM_GUARD_SECONDS = 0.02;

  /**
   * Tính điểm bắt đầu phát cho câu tại `index`.
   * Đón âm đầu 30ms nếu có khoảng lặng phía trước, luôn chặn dưới bởi mốc kết thúc
   * của câu trước + 20ms sàn an toàn để không bao giờ nghe tiếng của câu trước.
   */
  private computeSegmentStart(index: number): number {
    const sentence = this.sentences()[index];
    if (!sentence) return 0;
    if (index === 0) {
      return Math.max(
        0,
        sentence.startTime - DictationPracticePageComponent.LEAD_IN_MAX_SECONDS,
      );
    }
    const prev = this.sentences()[index - 1];
    const gap = sentence.startTime - prev.endTime;
    const budget = Math.max(
      0,
      gap - DictationPracticePageComponent.SEAM_GUARD_SECONDS,
    );
    // 30% ngân sách khoảng lặng cho lead-in câu sau, tối đa 30ms
    const leadIn = Math.min(
      DictationPracticePageComponent.LEAD_IN_MAX_SECONDS,
      budget * 0.3,
    );
    return Math.max(
      prev.endTime + DictationPracticePageComponent.SEAM_GUARD_SECONDS,
      sentence.startTime - leadIn,
    );
  }

  /**
   * Tính điểm kết thúc phát cho câu tại `index`.
   * Nhả trọn vẹn 100ms âm cuối vào khoảng lặng phía sau (tránh cụt âm gió),
   * luôn chặn trên bởi mốc bắt đầu câu sau - 20ms sàn an toàn để không bao giờ
   * lọt sang từ đầu của câu kế tiếp.
   */
  private computeSegmentEnd(index: number): number {
    const sentence = this.sentences()[index];
    if (!sentence) return 0;
    const next = this.sentences()[index + 1];
    if (!next) {
      return (
        sentence.endTime + DictationPracticePageComponent.LEAD_OUT_MAX_SECONDS
      );
    }
    const gap = next.startTime - sentence.endTime;
    const budget = Math.max(
      0,
      gap - DictationPracticePageComponent.SEAM_GUARD_SECONDS,
    );
    // 70% ngân sách khoảng lặng cho lead-out câu trước, tối đa 100ms
    const leadOut = Math.min(
      DictationPracticePageComponent.LEAD_OUT_MAX_SECONDS,
      budget * 0.7,
    );
    return Math.min(
      next.startTime - DictationPracticePageComponent.SEAM_GUARD_SECONDS,
      sentence.endTime + leadOut,
    );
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
        this.currentIndex.set(0);
        this.userTyped.set('');
        this.submitResult.set(null);
        this.initialPlaybackStarted = false;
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

    this.currentIndex.set(index);
    this.userTyped.set('');
    this.submitResult.set(null);
    this.reportedIndex.set(null);

    this.playSentenceAt(index);
    this.focusAnswerInput();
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

  toggleAutoLoop(): void {
    this.autoLoop.update((v) => !v);
  }

  setPauseDelay(delay: number): void {
    this.pauseDelay.set(delay);
  }

  setPlaybackRate(speed: number): void {
    this.playbackRate.set(speed);
    this.youtubePlayer?.setPlaybackRate(speed);
    this.audioPlayer?.setPlaybackRate(speed);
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

  toggleAutoAdvance(): void {
    this.autoAdvance.update((v) => !v);
  }

  toggleShowTranslation(): void {
    this.showTranslation.update((v) => !v);
  }

  /** "Đặt lại tiến độ": quay về câu đầu và xoá trạng thái gõ hiện tại. */
  resetProgress(): void {
    this.currentIndex.set(0);
    this.userTyped.set('');
    this.submitResult.set(null);
    this.reportedIndex.set(null);
    this.initialPlaybackStarted = false;
    if (this.sentences().length > 0) {
      this.playSentenceAt(0);
    }
    this.focusAnswerInput();
  }

  /** "Hiện": bật/tắt hiển thị transcript của toàn bộ các câu đã mở khoá. */
  toggleShowAll(): void {
    this.showAllTranscripts.update((v) => !v);
  }

  /** "Báo cáo": đánh dấu câu hiện tại đã được báo cáo. */
  reportSentence(): void {
    this.reportedIndex.set(this.currentIndex());
  }

  /** "Lưu câu": chấm & lưu câu trả lời hiện tại. */
  saveSentence(): void {
    this.submitAnswer();
  }

  isReported(index: number): boolean {
    return this.reportedIndex() === index;
  }

  // ==========================================================================
  // Global keyboard shortcuts
  // ==========================================================================

  @HostListener('window:keydown', ['$event'])
  handleGlobalKeydown(event: KeyboardEvent): void {
    if (this.activeMode() !== 'dictation') return;

    // Đánh dấu đã dùng Control theo tổ hợp (Ctrl+phím khác) để không replay nhầm
    // khi người dùng nhả phím Control.
    if (event.ctrlKey && event.key !== 'Control') {
      this.controlComboPressed = true;
    }

    // Alt+H: gợi ý chữ cái đầu còn thiếu. Alt+R: xem (gợi ý) từ tiếp theo.
    if (event.altKey && event.code === 'KeyH') {
      event.preventDefault();
      this.hintFirstLetter();
      return;
    }
    if (event.altKey && event.code === 'KeyR') {
      event.preventDefault();
      this.hintShowNextWord();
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

    // Escape or Ctrl+Space: Replay current sentence without losing focus
    if (event.key === 'Escape' || (event.ctrlKey && event.code === 'Space')) {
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
    if (this.activeMode() !== 'dictation') return;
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

  onInputKeydown(event: KeyboardEvent): void {
    if (event.key === 'Tab') {
      event.preventDefault();
      this.hintShowNextWord();
    }
  }

  onTypingInput(value: string): void {
    this.userTyped.set(value);
    this.youtubePlayer?.clearLoopTimer();
    this.audioPlayer?.clearLoopTimer();
    if (
      this.autoAdvance() &&
      this.isSentenceComplete() &&
      !this.isSubmitting() &&
      !this.submitResult()
    ) {
      setTimeout(() => {
        if (this.isSentenceComplete() && !this.submitResult()) {
          this.submitAnswer();
        }
      }, 400);
    }
  }

  private focusAnswerInput(): void {
    setTimeout(() => {
      const input = this.answerInput?.nativeElement;
      if (!input || input.disabled) return;

      input.focus();
      const cursorPosition = input.value.length;
      input.setSelectionRange(cursorPosition, cursorPosition);
    });
  }

  onPrimaryAction(): void {
    if (this.isSentenceComplete()) {
      if (this.currentIndex() < this.sentences().length - 1) {
        this.nextSentence();
      } else {
        this.submitAnswer();
      }
    } else if (this.userTyped().trim()) {
      this.submitAnswer();
    }
  }

  onAnswerEnter(event: Event): void {
    event.preventDefault();
    if (this.isSubmitting()) return;
    this.onPrimaryAction();
  }

  hintFirstLetter(): void {
    const correct = this.normalize(this.effectiveTranscript());
    const matched = this.matchedLength();
    if (!correct || matched >= correct.length) return;

    this.userTyped.set(this.userTyped().trimEnd() + correct[matched]);
  }

  hintShowNextWord(): void {
    const correct = this.normalize(this.effectiveTranscript());
    let i = this.matchedLength();
    if (!correct || i >= correct.length) return;

    while (i < correct.length && correct[i] === ' ') i++;
    while (i < correct.length && correct[i] !== ' ') i++;

    this.userTyped.set(correct.slice(0, i).trim());
  }

  /** Mở cả câu: điền trọn transcript hiện có vào ô nhập để học sinh đối chiếu. */
  hintShowSentence(): void {
    const text = this.effectiveTranscript();
    if (!text) return;
    this.userTyped.set(text);
    this.focusAnswerInput();
  }

  submitAnswer(): void {
    const sentence = this.currentSentence();
    const answer = this.userTyped().trim();
    if (!sentence || !answer || this.isSubmitting()) return;

    this.isSubmitting.set(true);

    this.dictationService
      .submitSentence(sentence.id, {
        userAnswer: answer,
      })
      .subscribe({
        next: (res) => {
          const result = res.data!;
          this.submitResult.set(result);
          this.patchCurrentSentenceTranscript(sentence.id, result.correctTranscript);
          this.isSubmitting.set(false);
          this.focusAnswerInput();
        },
        error: (err: unknown) => {
          console.error('Submit failed', err);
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

  /** Nút tròn lớn trung tâm: đang phát thì tạm dừng, ngược lại phát lại câu từ đầu. */
  onPlayPauseClick(): void {
    const player = this.activePlayer;
    if (!player?.isReady()) return;
    if (this.isPlaying()) {
      player.pause();
    } else {
      this.replayCurrent();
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

  onWordClick(wordIndex: number): void {
    this.replayCurrent();
    const prefix = this.words()
      .slice(0, wordIndex + 1)
      .join(' ')
      .trim();
    if (prefix) {
      this.userTyped.set(prefix);
    }
    this.focusAnswerInput();
  }

  goBackToList(): void {
    this.router.navigate(['/home/dictation']);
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

  /** Độ chính xác hiển thị trên badge của từng câu trong sidebar. */
  sentenceAccuracy(index: number): number {
    if (index === this.currentIndex()) {
      return this.submitResult()
        ? this.accuracyPercentage()
        : Math.max(this.wordMatchPercentage(), this.isSentenceComplete() ? 100 : 0);
    }
    return this.isSentenceUnlocked(this.sentences()[index]) ? 100 : 0;
  }

  getSentencePreview(sentence: DictationSentenceResponse): string {
    const transcript = this.stripSpeakerMarkers(sentence.transcript ?? '').trim();
    if (transcript) {
      return transcript;
    }
    const duration = Math.max(1, Math.round(sentence.endTime - sentence.startTime));
    const approxWords = Math.min(12, Math.max(3, Math.round(duration * 2.2)));
    return Array.from({ length: approxWords }, () => '•••••').join(' ');
  }

  /** Số hàng chấm mờ cho câu chưa học (thu gọn). */
  collapsedDots(sentence: DictationSentenceResponse): string[] {
    const duration = Math.max(1, Math.round(sentence.endTime - sentence.startTime));
    const groups = Math.min(4, Math.max(1, Math.round(duration / 3)));
    return Array.from({ length: groups }, (_, i) => '••••'.slice(0, 3 + (i % 3)));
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
      };
    });
  }

  getWordHints(): Array<{ word: string; revealed: boolean; index: number }> {
    return this.words().map((w, i) => ({
      word: w,
      revealed: i < this.revealedWordCount(),
      index: i,
    }));
  }
}
