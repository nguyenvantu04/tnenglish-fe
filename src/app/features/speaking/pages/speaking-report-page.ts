import { ChangeDetectionStrategy, Component, DestroyRef, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { TranslocoDirective } from '@jsverse/transloco';
import { finalize } from 'rxjs';
import { WordCaptureDirective } from '../../wordlist/capture/word-capture.directive';
import { SpeakingApi } from '../speaking.api';
import { SpeakingReport } from '../speaking.models';

@Component({
  selector: 'app-speaking-report-page', standalone: true, imports: [RouterLink, TranslocoDirective, WordCaptureDirective],
  changeDetection: ChangeDetectionStrategy.OnPush, templateUrl: './speaking-report-page.html',
})
export class SpeakingReportPage {
  private readonly api = inject(SpeakingApi);
  private readonly destroy = inject(DestroyRef);
  readonly id = inject(ActivatedRoute).snapshot.paramMap.get('id') ?? '';
  readonly report = signal<SpeakingReport | null>(null);
  readonly error = signal('');
  readonly busy = signal(false);
  readonly pollingEnded = signal(false);
  readonly practiceTarget = signal('');
  readonly practiceState = signal<'idle' | 'pending' | 'recording' | 'ready'>('idle');
  private alive = true;
  private loading = false;
  private attempts = 0;
  private timer = 0;
  private practiceTimer = 0;
  private practiceGeneration = 0;
  private practiceStream?: MediaStream;
  private practiceRecorder?: MediaRecorder;
  private practiceAudio?: HTMLAudioElement;
  private practiceUrl = '';

  constructor() {
    this.load();
    this.destroy.onDestroy(() => {
      this.alive = false;
      window.clearTimeout(this.timer);
      this.clearPractice();
    });
  }
  refresh() {
    if (this.loading || this.busy()) return;
    this.attempts = 0;
    this.pollingEnded.set(false);
    this.load();
  }
  private load() {
    if (!this.alive || this.loading || this.busy()) return;
    window.clearTimeout(this.timer);
    this.loading = true;
    this.api.report(this.id).pipe(takeUntilDestroyed(this.destroy), finalize(() => this.loading = false)).subscribe({
      next: (value) => {
        this.report.set(value);
        this.error.set('');
        if (value.status === 'PENDING' || value.status === 'WAITING') {
          if (++this.attempts < 8) this.timer = window.setTimeout(() => this.load(), Math.min(10000, this.attempts * 2000));
          else this.pollingEnded.set(true);
        }
      },
      error: () => { this.error.set('load'); this.pollingEnded.set(true); },
    });
  }
  retry() {
    if (this.busy() || this.loading || !this.report()?.retryable) return;
    window.clearTimeout(this.timer);
    this.busy.set(true);
    this.api.retryReport(this.id).pipe(takeUntilDestroyed(this.destroy)).subscribe({
      next: (value) => {
        this.report.set(value);
        this.busy.set(false);
        this.attempts = 0;
        this.pollingEnded.set(false);
        this.error.set('');
        this.load();
      },
      error: () => { this.busy.set(false); this.error.set('retry'); this.pollingEnded.set(true); },
    });
  }
  async practice(evidenceId: string) {
    if (this.practiceState() === 'pending' || this.practiceState() === 'recording') return;
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      this.error.set('practiceUnavailable'); return;
    }
    this.clearPractice();
    const generation = this.practiceGeneration;
    this.practiceTarget.set(evidenceId);
    this.practiceState.set('pending');
    let stream: MediaStream | undefined;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (!this.alive || generation !== this.practiceGeneration) { stream.getTracks().forEach(track => track.stop()); return; }
      const recorder = new MediaRecorder(stream);
      const chunks: Blob[] = [];
      this.practiceStream = stream;
      this.practiceRecorder = recorder;
      recorder.ondataavailable = event => { if (event.data.size) chunks.push(event.data); };
      recorder.onerror = () => { this.clearPractice(); this.error.set('practiceUnavailable'); };
      recorder.onstop = () => {
        stream?.getTracks().forEach(track => track.stop());
        window.clearTimeout(this.practiceTimer);
        if (!this.alive || generation !== this.practiceGeneration) return;
        this.practiceRecorder = undefined;
        this.practiceStream = undefined;
        if (!chunks.length) { this.practiceState.set('idle'); this.error.set('practiceUnavailable'); return; }
        this.practiceUrl = URL.createObjectURL(new Blob(chunks, { type: recorder.mimeType }));
        this.practiceAudio = new Audio(this.practiceUrl);
        this.practiceAudio.onerror = () => { this.clearPractice(); this.error.set('practiceUnavailable'); };
        this.practiceState.set('ready');
      };
      recorder.start();
      this.practiceState.set('recording');
      this.error.set('');
      this.practiceTimer = window.setTimeout(() => this.stopPractice(), 20000);
    } catch {
      stream?.getTracks().forEach(track => track.stop());
      if (this.alive && generation === this.practiceGeneration) { this.clearPractice(); this.error.set('mic'); }
    }
  }
  stopPractice() {
    window.clearTimeout(this.practiceTimer);
    if (this.practiceState() === 'pending') { this.clearPractice(); return; }
    if (this.practiceRecorder?.state === 'recording') this.practiceRecorder.stop();
  }
  listenPractice() {
    const audio = this.practiceAudio;
    if (!audio) return;
    audio.currentTime = 0;
    void audio.play().catch(() => { if (this.alive && this.practiceAudio === audio) this.error.set('practiceUnavailable'); });
  }
  private clearPractice() {
    this.practiceGeneration++;
    window.clearTimeout(this.practiceTimer);
    const recorder = this.practiceRecorder;
    this.practiceRecorder = undefined;
    if (recorder?.state === 'recording') recorder.stop();
    this.practiceStream?.getTracks().forEach(track => track.stop());
    this.practiceStream = undefined;
    this.practiceAudio?.pause();
    this.practiceAudio = undefined;
    if (this.practiceUrl) URL.revokeObjectURL(this.practiceUrl);
    this.practiceUrl = '';
    this.practiceState.set('idle');
  }
}
