import { Injectable } from '@angular/core';

@Injectable({ providedIn: 'root' })
export class StudyAudio {
  private current: HTMLAudioElement | null = null;

  play(url: string | null): void {
    this.stop();
    if (!url || typeof Audio === 'undefined') {
      return;
    }
    try {
      const audio = new Audio(url);
      this.current = audio;
      void audio.play().catch(() => undefined);
    } catch {
      this.current = null;
    }
  }

  stop(): void {
    if (!this.current) return;
    this.current.pause();
    this.current.src = '';
    this.current = null;
  }
}
