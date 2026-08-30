import { ChangeDetectionStrategy, Component, computed, inject, input, output, signal, HostListener } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { Router } from '@angular/router';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { trigger, state, style, transition, animate } from '@angular/animations';

import { VocabProgressService } from '../../services/vocab-progress.service';
import { VocabAccessUiService } from '../../services/vocab-access-ui.service';
import { DueWordResponse, ReviewQuality } from '../../dto/vocab-progress.dto';
import { API_CONFIG } from '../../../../core/config/api.config';

/** Delay before advancing to next card after review submission (ms) */
const REVIEW_SUCCESS_DELAY_MS = 650;

/** Audio playback volume level (0.0 - 1.0) */
const AUDIO_VOLUME = 0.85;

@Component({
    selector: 'app-flashcard-practice',
    standalone: true,
    imports: [TranslocoDirective],
    templateUrl: './flashcard-practice.html',
    styleUrl: './flashcard-practice.css',
    changeDetection: ChangeDetectionStrategy.OnPush,
    animations: [
        trigger('flipCard', [
            state('front', style({
                transform: 'rotateY(0deg)'
            })),
            state('back', style({
                transform: 'rotateY(180deg)'
            })),
            transition('front <=> back', [
                animate('600ms cubic-bezier(0.23, 1, 0.32, 1)')
            ])
        ])
    ]
})
export class FlashcardPracticeComponent {
    private readonly progressService = inject(VocabProgressService);
    private readonly router = inject(Router);
    private readonly vocabAccessUi = inject(VocabAccessUiService);
    private readonly transloco = inject(TranslocoService);

    readonly dueWords = input.required<DueWordResponse[]>();
    readonly wordSetId = input.required<number>();
    readonly close = output<void>();
    readonly reviewComplete = output<void>();

    readonly currentIndex = signal(0);
    readonly showAnswer = signal(false);
    readonly isSubmitting = signal(false);
    readonly sessionComplete = signal(false);
    readonly reviewedCount = signal(0);
    readonly selectedQuality = signal<ReviewQuality | null>(null);
    readonly isFlipping = signal(false);
    readonly isPlayingAudio = signal(false);

    readonly currentWord = computed(() => {
        const words = this.dueWords();
        const idx = this.currentIndex();
        return idx < words.length ? words[idx] : null;
    });

    readonly progress = computed(() => ({
        current: Math.min(this.currentIndex() + 1, this.dueWords().length),
        total: this.dueWords().length,
    }));

    @HostListener('window:keydown', ['$event'])
    handleKeyboard(event: KeyboardEvent): void {
        if (this.sessionComplete() || this.isSubmitting()) return;
        const word = this.currentWord();
        if (!word) return;

        switch (event.key.toLowerCase()) {
            case ' ':
            case 'f':
                event.preventDefault();
                this.flipCard();
                break;
            case '1': this.submitReview('AGAIN'); break;
            case '2': this.submitReview('HARD'); break;
            case '3': this.submitReview('GOOD'); break;
            case '4': this.submitReview('EASY'); break;
        }
    }

    flipCard(): void {
        if (this.isFlipping()) return;

        this.isFlipping.set(true);
        this.showAnswer.update(v => !v);

        setTimeout(() => {
            this.isFlipping.set(false);
        }, 600);
    }

    submitReview(quality: ReviewQuality): void {
        const word = this.currentWord();
        if (!word || this.isSubmitting()) return;

        this.selectedQuality.set(quality);
        this.isSubmitting.set(true);

        this.progressService.submitReview(word.vocabularyId, { quality }).subscribe({
            next: () => {
                this.reviewedCount.update(c => c + 1);
                setTimeout(() => {
                    this.selectedQuality.set(null);
                    this.nextCard();
                }, 650);
            },
            error: (err: HttpErrorResponse) => {
                this.isSubmitting.set(false);
                this.selectedQuality.set(null);
                if (err.status === 401) {
                    this.vocabAccessUi.redirectToLogin(this.router.url || '/vocab');
                    this.close.emit();
                    return;
                }
                if (err.status === 403) {
                    this.vocabAccessUi.goToUpgrade();
                    this.close.emit();
                    return;
                }
                this.nextCard();
            },
            complete: () => this.isSubmitting.set(false)
        });
    }

    private nextCard(): void {
        const nextIdx = this.currentIndex() + 1;
        if (nextIdx >= this.dueWords().length) {
            this.sessionComplete.set(true);
        } else {
            this.currentIndex.set(nextIdx);
            this.showAnswer.set(false);
        }
    }

    finishSession(): void {
        this.reviewComplete.emit();
        this.close.emit();
    }

    playAudio(url: string | null, word?: string): void {
        if (this.isPlayingAudio()) return; // Prevent double-click

        this.isPlayingAudio.set(true);

        // Try audioUrl first
        if (url) {
            try {
                const audioUrl = this.fullUrl(url);
                const audio = new Audio(audioUrl);
                audio.volume = AUDIO_VOLUME;
                audio.onended = () => this.isPlayingAudio.set(false);
                audio.onerror = () => {
                    this.isPlayingAudio.set(false);
                    this.speakWithTTS(word);
                };
                audio.play().catch((err: unknown) => {
                    console.warn('Audio playback failed, falling back to TTS:', err);
                    this.isPlayingAudio.set(false);
                    this.speakWithTTS(word);
                });
            } catch (e) {
                console.warn('Audio error, falling back to TTS:', e);
                this.speakWithTTS(word);
            }
            return;
        }

        // Fallback to Web Speech API (Google TTS)
        this.speakWithTTS(word);
    }

    private speakWithTTS(word?: string): void {
        if (!word) {
            console.warn('No word provided for TTS');
            this.isPlayingAudio.set(false);
            return;
        }

        try {
            if (!('speechSynthesis' in window)) {
                console.warn('Speech synthesis not supported');
                this.isPlayingAudio.set(false);
                return;
            }

            speechSynthesis.cancel();
            const utterance = new SpeechSynthesisUtterance(word);
            utterance.lang = 'en-US';
            utterance.rate = 0.9;
            utterance.pitch = 1.0;
            utterance.volume = 0.9;

            utterance.onend = () => this.isPlayingAudio.set(false);
            utterance.onerror = () => this.isPlayingAudio.set(false);

            speechSynthesis.speak(utterance);
        } catch (e) {
            console.error('TTS error:', e);
            this.isPlayingAudio.set(false);
        }
    }

    fullUrl(path: string): string {
        if (!path) return '';
        if (path.startsWith('http')) return path;
        return `${API_CONFIG.baseUrl}${path.startsWith('/') ? '' : '/'}${path}`;
    }
}
