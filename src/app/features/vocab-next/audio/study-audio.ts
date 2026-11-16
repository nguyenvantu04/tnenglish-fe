import { Injectable, signal } from '@angular/core';
import { safeMediaUrl } from './media-url';

@Injectable({ providedIn: 'root' })
export class StudyAudio {
  private current: HTMLAudioElement | null = null;
  private playbackSequence = 0;
  readonly listeningError = signal(false);

  playListening(url: string | null, text: string | null | undefined): void {
    this.stop();
    const sequence = this.playbackSequence;
    let fallbackStarted = false;
    const fallback = () => {
      if (sequence !== this.playbackSequence || fallbackStarted) return;
      fallbackStarted = true;
      const spoken = text?.trim();
      if (!spoken || typeof speechSynthesis === 'undefined'
        || typeof SpeechSynthesisUtterance !== 'function') {
        this.listeningError.set(true);
        return;
      }
      try {
        if (this.current) {
          this.current.onerror = null;
          this.current.pause();
          this.current.src = '';
          this.current = null;
        }
        const utterance = new SpeechSynthesisUtterance(spoken);
        utterance.lang = 'en-US';
        const voice = speechSynthesis.getVoices().find((candidate) => /^en[-_]/i.test(candidate.lang));
        if (voice) utterance.voice = voice;
        utterance.onerror = () => {
          if (sequence === this.playbackSequence) this.listeningError.set(true);
        };
        speechSynthesis.speak(utterance);
      } catch {
        if (sequence === this.playbackSequence) this.listeningError.set(true);
      }
    };
    const safeUrl = safeMediaUrl(url);
    if (!safeUrl || typeof Audio === 'undefined') {
      fallback();
      return;
    }
    try {
      const audio = new Audio(safeUrl);
      this.current = audio;
      audio.onerror = fallback;
      void audio.play().catch(fallback);
    } catch {
      fallback();
    }
  }

  play(url: string | null): void {
    this.stop();
    const safeUrl = safeMediaUrl(url);
    if (!safeUrl || typeof Audio === 'undefined') {
      return;
    }
    try {
      const audio = new Audio(safeUrl);
      this.current = audio;
      void audio.play().catch(() => undefined);
    } catch {
      this.current = null;
    }
  }

  speak(text: string, lang: 'en-US' | 'en-GB' = 'en-US'): void {
    this.stop();
    const spoken = text.trim();
    if (!spoken || typeof speechSynthesis === 'undefined') {
      return;
    }
    if (typeof SpeechSynthesisUtterance !== 'function') {
      return;
    }
    const utterance = new SpeechSynthesisUtterance(spoken);
    utterance.lang = lang;
    speechSynthesis.cancel();
    speechSynthesis.speak(utterance);
  }

  stop(): void {
    this.playbackSequence++;
    this.listeningError.set(false);
    if (this.current) this.current.onerror = null;
    if (typeof speechSynthesis !== 'undefined') {
      speechSynthesis.cancel();
    }
    if (!this.current) return;
    this.current.pause();
    this.current.src = '';
    this.current = null;
  }
}
