import { Injectable, inject, signal } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { map, of, timer } from 'rxjs';
import { ShadowingAttempt, ShadowingScorer, ShadowingWordDetail } from '../dto/shadowing.dto';
import { FEEDBACK_PREVIEW_SENTENCES } from './shadowing-feedback-preview.data';

/** In-memory preview adapter. Does not upload recordings, score speech or persist progress. */
@Injectable()
export class ShadowingFeedbackPreviewService {
  readonly premium = inject(ActivatedRoute).snapshot.queryParamMap.get('plan') !== 'free';
  private nextId = 10000;
  private readonly attempts = new Map<number, ShadowingAttempt>();
  readonly revision = signal(0);

  constructor() {
    this.makeAttempt(337, 'whisper');
    if (this.premium) this.makeAttempt(337, 'azure');
  }

  getShadowingContent() {
    return of({ code: 200, message: '', data: {
      id: 41, title: 'Unit 1 · A picnic by the river', description: null,
      youtubeUrl: 'https://www.youtube.com/watch?v=1SEp8N_5i3A',
      audioUrl: `${location.origin}/previews/shadowing-feedback/picnic-full.mp3`,
      thumbnailUrl: null, level: 'A1' as const, status: 'PUBLISHED' as const,
      sentenceCount: FEEDBACK_PREVIEW_SENTENCES.length, sentences: FEEDBACK_PREVIEW_SENTENCES,
      createdAt: '2026-11-28T00:00:00Z', updatedAt: '2026-11-28T00:00:00Z',
    } });
  }

  getScoringOptions() {
    return of({ code: 200, message: '', data: {
      premium: this.premium, whisperAvailable: true, azureAvailable: true,
    } });
  }

  getHistory(sentenceId: number, limit = 10) {
    return of({ code: 200, message: '', data: [...this.attempts.values()]
      .filter((row) => row.sentenceId === sentenceId)
      .sort((a, b) => b.id - a.id).slice(0, limit) });
  }

  getAttempt(id: number) {
    return of({ code: 200, message: '', data: this.attempts.get(id) });
  }

  submitAttempt(params: { sentenceId: number; durationMs: number; scorer: ShadowingScorer }) {
    // The real recorder/player remains usable, but the Blob is deliberately not read or uploaded.
    return timer(700).pipe(map(() => ({ code: 200, message: '',
      data: this.makeAttempt(params.sentenceId, params.scorer, params.durationMs),
    })));
  }

  deleteAttempt(id: number) {
    this.attempts.delete(id);
    this.revision.update((value) => value + 1);
    return of({ code: 200, message: '', data: undefined });
  }

  recordingUrl(url: string) { return url; }

  makeAttempt(sentenceId: number, requested: ShadowingScorer, durationMs: number | null = null): ShadowingAttempt {
    const sentence = FEEDBACK_PREVIEW_SENTENCES.find((row) => row.id === sentenceId)!;
    const scorer = this.premium ? requested : 'whisper';
    // Use a lexical mismatch in the visual example; do not present 1/one equivalence as an error.
    const reviewIndex = sentence.id === 337 ? 3 : 1;
    const words: ShadowingWordDetail[] = (sentence.transcript ?? '').split(/\s+/).map((word, index) => ({
      word, status: scorer === 'azure' || index !== reviewIndex ? 'correct' : 'substituted',
      accuracyScore: scorer === 'azure' ? index === 1 ? 88 : 100 : null,
      // Only the first sentence has the phoneme sample from the earlier verified assessment.
      phonemes: scorer === 'azure' && sentence.id === 337 ? this.firstSentencePhonemes(index) : null,
    }));
    const now = new Date().toISOString();
    const attempt: ShadowingAttempt = {
      id: this.nextId++, lessonId: 41, sentenceId, audioUrl: '', mimeType: null,
      durationMs, status: 'COMPLETED', scorer,
      accuracyScore: scorer === 'azure' ? 98 : Math.round((words.length - 1) / words.length * 100),
      fluencyScore: scorer === 'azure' ? 89 : null,
      completenessScore: scorer === 'azure' ? 100 : null,
      prosodyScore: scorer === 'azure' ? 85 : null,
      transcribedText: words.map((word, index) => scorer === 'whisper' && index === reviewIndex ? 'picture' : word.word).join(' '),
      wordDetails: { scorer, words, requestedScorer: scorer,
        pronScore: scorer === 'azure' ? 91.4 : null, phonemeAlphabet: scorer === 'azure' ? 'IPA' : null },
      errorMessage: null, createdAt: now, scoredAt: now,
    };
    this.attempts.set(attempt.id, attempt);
    this.revision.update((value) => value + 1);
    return attempt;
  }

  private firstSentencePhonemes(index: number) {
    const sounds = ['ju n ɪ t', 'w ʌ n', 'ə', 'p ɪ k n ɪ k', 'b aɪ', 'ð ə', 'r ɪ v ɚ'];
    return sounds[index]?.split(' ').map((phoneme) => ({
      phoneme, accuracyScore: index === 1 && phoneme === 'ʌ' ? 44 : index === 1 && phoneme === 'n' ? 83 : 100,
      heardAs: index === 1 && phoneme === 'ʌ' ? 'ɑ' : null,
    })) ?? null;
  }
}
