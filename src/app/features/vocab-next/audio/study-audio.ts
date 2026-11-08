import { Injectable } from '@angular/core';
import { safeMediaUrl } from './media-url';

@Injectable({ providedIn: 'root' })
export class StudyAudio {
  private current: HTMLAudioElement | null = null;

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
    if (typeof speechSynthesis !== 'undefined') {
      speechSynthesis.cancel();
    }
    if (!this.current) return;
    this.current.pause();
    this.current.src = '';
    this.current = null;
  }
}
