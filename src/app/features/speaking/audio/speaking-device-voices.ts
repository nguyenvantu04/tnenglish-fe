import { DestroyRef, Injectable, inject, signal } from '@angular/core';

/** Device-specific preferences never become server TTS/provider voice IDs. */
@Injectable({ providedIn: 'root' })
export class SpeakingDeviceVoices {
  private readonly storageKey = 'tn_speaking_device_voice';
  private readonly sessionSelections = new Map<string, string>();
  readonly voices = signal<SpeechSynthesisVoice[]>([]);
  readonly selected = signal(this.read(this.storageKey) ?? '');
  readonly supported = typeof window !== 'undefined' && 'speechSynthesis' in window;

  constructor() {
    if (!this.supported) return;
    const refresh = () => {
      const unique = new Map<string, SpeechSynthesisVoice>();
      for (const voice of window.speechSynthesis.getVoices()) {
        if (/^en(?:[-_]|$)/i.test(voice.lang)) unique.set(this.key(voice), voice);
      }
      this.voices.set([...unique.values()]);
    };
    refresh();
    window.speechSynthesis.addEventListener('voiceschanged', refresh);
    inject(DestroyRef).onDestroy(() => window.speechSynthesis.removeEventListener('voiceschanged', refresh));
  }

  key(voice: SpeechSynthesisVoice): string {
    return JSON.stringify([voice.voiceURI, voice.lang, voice.name]);
  }

  select(key: string) {
    if (key && !this.voices().some((voice) => this.key(voice) === key)) return;
    this.selected.set(key);
    this.write(this.storageKey, key);
  }

  pinSession(id: string) {
    this.sessionSelections.set(id, this.selected());
    this.write(this.storageKey + ':' + id, this.selected());
  }

  requested(id?: string): string {
    return id ? this.sessionSelections.get(id) ?? this.read(this.storageKey + ':' + id) ?? this.selected() : this.selected();
  }

  resolve(id?: string): SpeechSynthesisVoice | undefined {
    const requested = this.requested(id);
    const voices = this.voices();
    return voices.find((voice) => this.key(voice) === requested)
      ?? voices.find((voice) => voice.default) ?? voices[0];
  }

  missing(id?: string): boolean {
    const requested = this.requested(id);
    return !!requested && !this.voices().some((voice) => this.key(voice) === requested);
  }

  private read(key: string): string | null {
    try { return localStorage.getItem(key); } catch { return null; }
  }

  private write(key: string, value: string) {
    try { localStorage.setItem(key, value); } catch { /* Playback still works when storage is unavailable. */ }
  }
}
