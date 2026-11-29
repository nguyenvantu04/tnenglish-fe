import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  HostListener,
  computed,
  effect,
  inject,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { provideTranslocoScope, TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { firstValueFrom } from 'rxjs';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import {
  PersonalMediaApi,
  PersonalDetail,
  PersonalOverview,
  PersonalPlayback,
  PersonalResult,
  PersonalSentence,
  personalError,
} from './personal-media.api';
import { PERSONAL_VI } from './personal-media.i18n';
import { ShadowingSamplePlayerComponent } from '../shadowing/components/shadowing-sample-player/shadowing-sample-player';
import {
  ShadowingRecorderComponent,
  ShadowingRecording,
} from '../shadowing/components/shadowing-recorder/shadowing-recorder';
import { ShadowingScorePanelComponent } from '../shadowing/components/shadowing-score-panel/shadowing-score-panel';
import { ShadowingAttempt } from '../shadowing/dto/shadowing.dto';
import {
  SHADOWING_PRACTICE_EN,
  SHADOWING_PRACTICE_VI,
} from '../shadowing/pages/shadowing-practice-page/shadowing-practice.i18n';
import { StrokeIcon } from '../../shared/components/stroke-icon/stroke-icon';
import { AuthService } from '../../core/services/auth.service';
@Component({
  selector: 'app-personal-media-workspace',
  imports: [
    FormsModule,
    RouterLink,
    TranslocoDirective,
    StrokeIcon,
    ShadowingSamplePlayerComponent,
    ShadowingRecorderComponent,
    ShadowingScorePanelComponent,
  ],
  providers: [
    provideTranslocoScope({
      scope: 'shadowing-practice',
      alias: 'shadowingPractice',
      loader: {
        vi: () => Promise.resolve(SHADOWING_PRACTICE_VI),
        en: () => Promise.resolve(SHADOWING_PRACTICE_EN),
      },
    }),
  ],
  templateUrl: './personal-media-workspace.html',
  styleUrl: './personal-media.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PersonalMediaWorkspace {
  private readonly api = inject(PersonalMediaApi);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly destroy = inject(DestroyRef);
  private readonly auth = inject(AuthService);
  readonly i18n = inject(TranslocoService);
  readonly item = signal<PersonalDetail | null>(null);
  readonly overview = signal<PersonalOverview | null>(null);
  readonly loading = signal(true);
  readonly error = signal('');
  readonly busy = signal(false);
  readonly mode = signal<'edit' | 'DICTATION' | 'SHADOWING'>('SHADOWING');
  readonly index = signal(0);
  readonly playback = signal<PersonalPlayback | null>(null);
  readonly videoMode = signal(false);
  readonly playbackError = signal(false);
  readonly dirty = signal(false);
  readonly progressError = signal(false);
  readonly revealed = signal(false);
  readonly result = signal<PersonalResult | null>(null);
  readonly scoring = signal(false);
  readonly completed = signal<number[]>([]);
  readonly recording = signal<ShadowingRecording | null>(null);
  readonly recordingUrl = signal<string | null>(null);
  readonly microphoneBusy = signal(false);
  readonly sample = viewChild(ShadowingSamplePlayerComponent);
  readonly recorder = viewChild(ShadowingRecorderComponent);
  readonly video = viewChild<ElementRef<HTMLVideoElement>>('video');
  readonly discardDialog = viewChild<ElementRef<HTMLDialogElement>>('discardDialog');
  editTitle = '';
  editRows: PersonalSentence[] = [];
  answer = '';
  engine = 'whisper';
  private id = '';
  private generation = 0;
  private poll: ReturnType<typeof setTimeout> | null = null;
  private pendingNavigation: (() => void) | null = null;
  private editKey = crypto.randomUUID();
  private editSignature = '';
  private answerKey = crypto.randomUUID();
  private answerSignature = '';
  private scoreKey = crypto.randomUUID();
  private scoreEngine = '';
  private destroyed = false;
  private readonly editRevision = signal(0);
  readonly sentence = computed(() => {
    this.editRevision();
    return this.mode() === 'edit'
      ? (this.editRows[this.index()] ?? null)
      : (this.item()?.sentences[this.index()] ?? null);
  });
  readonly audioSrc = computed(() => this.api.media(this.playback()?.audioUrl ?? null));
  readonly videoSrc = computed(() => this.api.media(this.playback()?.videoUrl ?? null));
  readonly graded = computed<ShadowingAttempt | null>(() => {
    const r = this.result();
    return r?.wordDetails
      ? {
          id: 0,
          lessonId: 0,
          sentenceId: 0,
          audioUrl: '',
          mimeType: null,
          durationMs: null,
          status: 'COMPLETED',
          scorer: r.scorer ?? null,
          accuracyScore: r.accuracyScore ?? null,
          fluencyScore: r.fluencyScore ?? null,
          completenessScore: r.completenessScore ?? null,
          prosodyScore: r.prosodyScore ?? null,
          transcribedText: r.transcribedText ?? null,
          wordDetails: r.wordDetails,
          errorMessage: null,
          createdAt: '',
          scoredAt: null,
        }
      : null;
  });
  constructor() {
    this.route.paramMap.pipe(takeUntilDestroyed()).subscribe((params) => {
      this.id = params.get('id') ?? '';
      void this.load();
    });
    this.route.queryParamMap.pipe(takeUntilDestroyed()).subscribe((params) => {
      const next = params.get('mode');
      this.mode.set(next === 'edit' ? 'edit' : next === 'DICTATION' ? 'DICTATION' : 'SHADOWING');
      this.restoreProgress();
    });
    let authRevision = this.auth.authRevision();
    effect(() => {
      const revision = this.auth.authRevision();
      if (revision === authRevision) return;
      authRevision = revision;
      untracked(() => {
        ++this.generation;
        this.item.set(null);
        this.playback.set(null);
        this.cancelRecording();
        this.editRows = [];
        this.editTitle = '';
        this.answer = '';
        this.dirty.set(false);
        this.busy.set(false);
        this.result.set(null);
        this.completed.set([]);
        this.pendingNavigation = null;
        this.discardDialog()?.nativeElement.close();
        void this.load();
      });
    });
    this.destroy.onDestroy(() => {
      this.destroyed = true;
      ++this.generation;
      if (this.poll) clearTimeout(this.poll);
      this.cancelRecording();
    });
  }
  message(code: string) {
    return this.i18n.translate(
      'personal.errors.' + (Object.hasOwn(PERSONAL_VI.errors, code) ? code : 'generic'),
    );
  }
  async load() {
    const generation = ++this.generation;
    if (this.poll) clearTimeout(this.poll);
    this.scoring.set(false);
    this.loading.set(true);
    this.error.set('');
    try {
      const [item, overview] = await Promise.all([
        firstValueFrom(this.api.get(this.id)),
        firstValueFrom(this.api.overview()),
      ]);
      if (generation !== this.generation) return;
      this.item.set(item);
      this.overview.set(overview);
      if (this.mode() !== 'edit' && item.state === 'READY') {
        void this.router.navigate(
          ['/home', this.mode() === 'DICTATION' ? 'dictation' : 'shadowing', 'personal', item.id],
          { replaceUrl: true },
        );
        return;
      }
      this.editTitle = item.title;
      this.editRows = item.sentences.map((s) => ({ ...s, wordTimings: [] }));
      this.editKey = crypto.randomUUID();
      this.editSignature = '';
      this.dirty.set(false);
      this.editRevision.update((v) => v + 1);
      this.restoreProgress();
      await this.refreshPlayback();
      const pending = item.history.find(
        (h) => h.mode === 'SHADOWING' && ['PENDING', 'RUNNING'].includes(h.state),
      );
      if (pending) {
        this.scoring.set(true);
        this.pollAttempt(pending.id, generation, pending.sentenceIndex, pending.version);
      }
    } catch (e) {
      if (generation === this.generation) this.error.set(personalError(e));
    } finally {
      if (generation === this.generation) this.loading.set(false);
    }
  }
  async refreshPlayback() {
    const generation = this.generation;
    this.sample()?.pause();
    this.video()?.nativeElement.pause();
    this.playbackError.set(false);
    try {
      const playback = await firstValueFrom(this.api.playback(this.id));
      if (generation === this.generation) this.playback.set(playback);
    } catch {
      if (generation === this.generation) this.playbackError.set(true);
    }
  }
  restoreProgress() {
    const item = this.item();
    if (!item) return;
    this.cancelRecording();
    this.sample()?.pause();
    this.video()?.nativeElement.pause();
    this.result.set(null);
    this.revealed.set(false);
    this.answer = '';
    const progress = item.progress.find((p) => p.mode === this.mode());
    this.index.set(
      this.mode() === 'edit'
        ? 0
        : Math.min(progress?.sentenceIndex ?? 0, Math.max(0, item.sentences.length - 1)),
    );
    this.completed.set(progress?.completed ?? []);
  }
  async changeMode(mode: 'edit' | 'DICTATION' | 'SHADOWING') {
    if (this.busy() || this.microphoneBusy()) return;
    const change = () => {
      if (mode === 'edit')
        void this.router.navigate([], { relativeTo: this.route, queryParams: { mode } });
      else
        void this.router.navigate([
          '/home',
          mode === 'DICTATION' ? 'dictation' : 'shadowing',
          'personal',
          this.id,
        ]);
    };
    if (this.dirty() || this.recording() || this.answer) {
      this.pendingNavigation = change;
      this.discardDialog()?.nativeElement.showModal();
      return;
    }
    change();
  }
  markDirty() {
    this.dirty.set(true);
    this.editRevision.update((v) => v + 1);
  }
  async save() {
    const item = this.item(),
      generation = this.generation;
    if (!item || this.busy()) return;
    this.error.set('');
    this.busy.set(true);
    const body = {
      revision: item.revision,
      title: this.editTitle,
      sentences: this.editRows.map((s, i) => ({ ...s, orderIndex: i, wordTimings: [] })),
    };
    const signature = JSON.stringify(body);
    if (this.editSignature && signature !== this.editSignature) this.editKey = crypto.randomUUID();
    this.editSignature = signature;
    try {
      await firstValueFrom(this.api.edit(item.id, body, this.editKey));
      if (generation !== this.generation) return;
      this.dirty.set(false);
      await this.load();
      if (this.item()?.id !== item.id) return;
      this.busy.set(false);
      void this.router.navigate(['/home/shadowing/personal', this.id]);
    } catch (e) {
      if (generation === this.generation) this.error.set(personalError(e));
    } finally {
      if (this.item()?.id === item.id) this.busy.set(false);
    }
  }
  addSentence() {
    const start = this.editRows.at(-1)?.endTime ?? 0;
    this.editRows = [
      ...this.editRows,
      {
        orderIndex: this.editRows.length,
        startTime: start,
        endTime: Math.min(start + 5, this.item()?.duration ?? start + 5),
        transcript: '',
        wordTimings: [],
      },
    ];
    this.markDirty();
  }
  removeSentence(i: number) {
    this.editRows = this.editRows.filter((_, n) => n !== i);
    this.index.set(Math.min(this.index(), Math.max(0, this.editRows.length - 1)));
    this.markDirty();
  }
  split(i: number, textarea: HTMLTextAreaElement) {
    const row = this.editRows[i],
      cursor = textarea.selectionStart;
    const left = row.transcript.slice(0, cursor).trim(),
      right = row.transcript.slice(cursor).trim();
    if (!left || !right) return;
    const middle =
      Math.round(
        (row.startTime + ((row.endTime - row.startTime) * left.length) / row.transcript.length) *
          1000,
      ) / 1000;
    this.editRows.splice(
      i,
      1,
      { ...row, endTime: middle, transcript: left, wordTimings: [] },
      { ...row, startTime: middle, transcript: right, wordTimings: [] },
    );
    this.markDirty();
  }
  merge(i: number) {
    const row = this.editRows[i],
      next = this.editRows[i + 1];
    if (!next) return;
    this.editRows.splice(i, 2, {
      ...row,
      endTime: next.endTime,
      transcript: row.transcript + ' ' + next.transcript,
      wordTimings: [],
    });
    this.markDirty();
  }
  listen(i: number) {
    this.index.set(i);
    this.sample()?.pause();
    this.video()?.nativeElement.pause();
    setTimeout(() => this.sample()?.replay(), 0);
  }
  async select(index: number) {
    if (
      this.busy() ||
      this.microphoneBusy() ||
      index < 0 ||
      index >= (this.item()?.sentences.length ?? 0)
    )
      return;
    if (this.recording() || this.answer) {
      this.pendingNavigation = () => this.selectNow(index);
      this.discardDialog()?.nativeElement.showModal();
      return;
    }
    this.selectNow(index);
  }
  private selectNow(index: number) {
    this.sample()?.pause();
    this.video()?.nativeElement.pause();
    this.cancelRecording();
    this.index.set(index);
    this.answer = '';
    this.result.set(null);
    this.revealed.set(false);
    this.answerKey = crypto.randomUUID();
    this.scoreKey = crypto.randomUUID();
    void this.saveProgress(false);
  }
  async check() {
    const item = this.item(),
      generation = this.generation;
    if (!item || this.busy()) return;
    this.busy.set(true);
    this.error.set('');
    const signature = `${item.version}:${this.index()}:${this.answer}`;
    if (this.answerSignature && signature !== this.answerSignature)
      this.answerKey = crypto.randomUUID();
    this.answerSignature = signature;
    try {
      const r = await firstValueFrom(
        this.api.answer(item.id, item.version, this.index(), this.answer, this.answerKey),
      );
      if (generation !== this.generation) return;
      this.result.set(r.result);
      await this.saveProgress(true);
      await this.reloadHistory();
    } catch (e) {
      if (generation === this.generation) this.error.set(personalError(e));
    } finally {
      if (generation === this.generation) this.busy.set(false);
    }
  }
  async saveProgress(mark: boolean) {
    const item = this.item(),
      mode = this.mode(),
      index = this.index(),
      generation = this.generation;
    if (!item || mode === 'edit') return;
    const completed = mark ? [...new Set([...this.completed(), index])] : this.completed();
    try {
      await firstValueFrom(this.api.progress(item.id, item.version, mode, index, completed));
      if (generation !== this.generation) return;
      item.progress = item.progress
        .filter((p) => p.mode !== mode)
        .concat({ mode, sentenceIndex: index, completed });
      if (this.mode() === mode && this.index() === index) {
        this.completed.set(completed);
        this.progressError.set(false);
      }
    } catch {
      if (generation === this.generation && this.mode() === mode) this.progressError.set(true);
    }
  }
  received(recording: ShadowingRecording) {
    this.cancelRecording(false);
    this.recording.set(recording);
    this.recordingUrl.set(URL.createObjectURL(recording.blob));
    this.scoreKey = crypto.randomUUID();
  }
  cancelRecording(cancel = true) {
    if (cancel) this.recorder()?.cancel();
    const url = this.recordingUrl();
    if (url) URL.revokeObjectURL(url);
    this.recordingUrl.set(null);
    this.recording.set(null);
    this.microphoneBusy.set(false);
  }
  async score() {
    const item = this.item(),
      recording = this.recording(),
      generation = this.generation;
    if (!item || !recording || this.busy() || this.scoring() || !this.overview()?.premium) return;
    this.busy.set(true);
    this.error.set('');
    this.sample()?.pause();
    if (this.scoreEngine && this.scoreEngine !== this.engine) this.scoreKey = crypto.randomUUID();
    this.scoreEngine = this.engine;
    const form = new FormData();
    form.append('version', String(item.version));
    form.append('sentenceIndex', String(this.index()));
    form.append('scorer', this.engine);
    form.append(
      'audio',
      recording.blob,
      'recording.' + (recording.mimeType.includes('mp4') ? 'mp4' : 'webm'),
    );
    try {
      const r = await firstValueFrom(this.api.score(item.id, form, this.scoreKey));
      if (generation !== this.generation) return;
      this.scoring.set(true);
      this.pollAttempt(r.id, this.generation, this.index(), item.version);
    } catch (e) {
      if (generation === this.generation) this.error.set(personalError(e));
    } finally {
      if (generation === this.generation) this.busy.set(false);
    }
  }
  private pollAttempt(id: string, generation: number, index: number, version: number) {
    if (this.poll) clearTimeout(this.poll);
    this.poll = setTimeout(async () => {
      if (this.destroyed || generation !== this.generation) return;
      try {
        const attempt = await firstValueFrom(this.api.attempt(this.id, id));
        if (generation !== this.generation) return;
        if (['PENDING', 'RUNNING'].includes(attempt.state)) {
          this.pollAttempt(id, generation, index, version);
          return;
        }
        this.scoring.set(false);
        if (
          this.mode() === 'SHADOWING' &&
          this.index() === index &&
          this.item()?.version === version
        ) {
          this.result.set(attempt.result);
          if (attempt.state === 'FAILED') this.error.set('PERSONAL_SCORING_FAILED');
          else await this.saveProgress(true);
        }
        await this.reloadHistory();
      } catch (e) {
        if (generation === this.generation) {
          this.scoring.set(false);
          this.error.set(personalError(e));
        }
      }
    }, 2500);
  }
  private async reloadHistory() {
    const generation = this.generation;
    try {
      const fresh = await firstValueFrom(this.api.get(this.id));
      if (generation === this.generation)
        this.item.update((item) => (item ? { ...item, history: fresh.history } : item));
    } catch {
      /* Keep current practice on history failure. */
    }
  }
  playVideo() {
    this.sample()?.pause();
    const video = this.video()?.nativeElement,
      s = this.sentence();
    if (video && s) {
      video.currentTime = s.startTime;
      void video.play().catch(() => this.playbackError.set(true));
    }
  }
  videoTime() {
    const video = this.video()?.nativeElement,
      s = this.sentence();
    if (video && s && video.currentTime >= s.endTime) video.pause();
  }
  duration(seconds: number) {
    return `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`;
  }
  downloadDraft() {
    const blob = new Blob(
      [JSON.stringify({ title: this.editTitle, sentences: this.editRows }, null, 2)],
      { type: 'application/json' },
    );
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'transcript-draft.json';
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  canLeave(destination = '/home/videos') {
    if (this.busy() || this.microphoneBusy()) return false;
    if (this.dirty() || this.recording() || this.answer) {
      this.pendingNavigation = () => {
        this.dirty.set(false);
        this.answer = '';
        this.cancelRecording();
        void this.router.navigateByUrl(destination);
      };
      this.discardDialog()?.nativeElement.showModal();
      return false;
    }
    return true;
  }
  discard() {
    this.dirty.set(false);
    this.answer = '';
    this.cancelRecording();
    this.discardDialog()?.nativeElement.close();
    const next = this.pendingNavigation;
    this.pendingNavigation = null;
    next?.();
  }
  keepEditing() {
    this.discardDialog()?.nativeElement.close();
    this.pendingNavigation = null;
  }
  @HostListener('window:beforeunload', ['$event']) beforeUnload(event: BeforeUnloadEvent) {
    if (this.dirty() || this.recording() || this.answer || this.busy()) {
      event.preventDefault();
      event.returnValue = '';
    }
  }
}
