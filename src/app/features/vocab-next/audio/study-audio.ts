import { Injectable, signal } from '@angular/core';
import { safeMediaUrl } from './media-url';

@Injectable({ providedIn: 'root' })
export class StudyAudio {
  private current: HTMLAudioElement | null = null;
  private playbackSequence = 0;
  readonly listeningError = signal(false);
  private listeningCleanup: (() => void) | null = null;

  playListening(url: string | null, text: string | null | undefined): void {
    this.stop();
    const sequence = this.playbackSequence;
    const active = () => sequence === this.playbackSequence;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let utterance: SpeechSynthesisUtterance | null = null;
    let voicesChanged: (() => void) | null = null;
    const clearPending = () => {
      clearTimeout(timer);
      if (voicesChanged && typeof speechSynthesis !== 'undefined') {
        speechSynthesis.removeEventListener('voiceschanged', voicesChanged);
        voicesChanged = null;
      }
    };
    this.listeningCleanup = () => {
      clearPending();
      if (utterance) utterance.onstart = utterance.onend = utterance.onerror = null;
    };
    const fail = () => {
      if (!active()) return;
      clearPending();
      this.listeningError.set(true);
    };
    let fallbackStarted = false;
    const fallback = () => {
      if (!active() || fallbackStarted) return;
      fallbackStarted = true;
      clearPending();
      if (this.current) {
        this.current.onerror = this.current.onplaying = null;
        this.current.pause();
        this.current.src = '';
        this.current = null;
      }
      const spoken = text?.trim();
      if (
        !spoken ||
        typeof speechSynthesis === 'undefined' ||
        typeof SpeechSynthesisUtterance !== 'function'
      ) {
        fail();
        return;
      }
      const speak = () => {
        if (!active()) return;
        const voice = speechSynthesis
          .getVoices()
          .find((candidate) => /^en[-_]/i.test(candidate.lang));
        if (!voice) {
          fail();
          return;
        }
        clearPending();
        try {
          utterance = new SpeechSynthesisUtterance(spoken);
          utterance.lang = voice.lang;
          utterance.voice = voice;
          utterance.onstart = clearPending;
          utterance.onend = clearPending;
          utterance.onerror = fail;
          // Some engines silently accept speak() without ever starting.
          timer = setTimeout(() => {
            if (!active()) return;
            fail();
            speechSynthesis.cancel();
          }, 6000);
          speechSynthesis.speak(utterance);
        } catch {
          fail();
        }
      };
      try {
        if (speechSynthesis.getVoices().some((voice) => /^en[-_]/i.test(voice.lang))) {
          speak();
        } else {
          voicesChanged = () => {
            if (speechSynthesis.getVoices().some((voice) => /^en[-_]/i.test(voice.lang))) speak();
          };
          speechSynthesis.addEventListener('voiceschanged', voicesChanged);
          timer = setTimeout(fail, 2500);
        }
      } catch {
        fail();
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
      audio.onplaying = clearPending;
      timer = setTimeout(fallback, 8000);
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
    this.listeningCleanup?.();
    this.listeningCleanup = null;
    this.listeningError.set(false);
    if (this.current) this.current.onerror = this.current.onplaying = null;
    if (typeof speechSynthesis !== 'undefined') {
      speechSynthesis.cancel();
    }
    if (!this.current) return;
    this.current.pause();
    this.current.src = '';
    this.current = null;
  }
}
