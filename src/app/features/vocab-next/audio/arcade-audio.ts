export type ArcadeTone = 'select' | 'correct' | 'wrong' | 'laser' | 'victory';

/**
 * One reusable AudioContext for short arcade tones.
 * Callers never see thrown browser/audio errors.
 */
export class ArcadeAudio {
  private context: AudioContext | null = null;
  private enabled = true;
  private created = 0;
  private readonly liveNodes: OscillatorNode[] = [];

  constructor(private readonly factory: () => AudioContext | null = defaultFactory) {}

  setEnabled(enabled: boolean): void {
    this.enabled = enabled;
  }

  contextCount(): number {
    return this.created;
  }

  playTone(kind: ArcadeTone): void {
    if (!this.enabled) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    if (ctx.state === 'suspended') {
      void ctx
        .resume()
        .then(() => {
          if (ctx.state === 'running') this.playTone(kind);
        })
        .catch(() => undefined);
      return;
    }
    try {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.connect(gain);
      gain.connect(ctx.destination);
      const now = ctx.currentTime;
      scheduleTone(osc, gain, now, kind);
      this.liveNodes.push(osc);
      osc.onended = () => {
        const index = this.liveNodes.indexOf(osc);
        if (index >= 0) this.liveNodes.splice(index, 1);
      };
      osc.start(now);
      osc.stop(now + durationFor(kind));
    } catch {
      // Missing oscillator support must not break the round.
    }
  }

  async close(): Promise<void> {
    for (const osc of this.liveNodes) {
      try {
        osc.stop();
      } catch {
        // Already stopped.
      }
    }
    this.liveNodes.length = 0;
    const current = this.context;
    this.context = null;
    if (!current) return;
    await current.close().catch(() => undefined);
  }

  private ensureContext(): AudioContext | null {
    if (this.context) return this.context;
    try {
      const created = this.factory();
      if (!created) return null;
      this.context = created;
      this.created += 1;
      return created;
    } catch {
      return null;
    }
  }
}

function durationFor(kind: ArcadeTone): number {
  if (kind === 'select') return 0.05;
  if (kind === 'laser') return 0.12;
  if (kind === 'victory') return 0.28;
  return 0.18;
}

function scheduleTone(osc: OscillatorNode, gain: GainNode, now: number, kind: ArcadeTone): void {
  if (kind === 'select') {
    osc.type = 'sine';
    osc.frequency.setValueAtTime(520, now);
    gain.gain.setValueAtTime(0.05, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.05);
    return;
  }
  if (kind === 'laser') {
    osc.type = 'square';
    osc.frequency.setValueAtTime(880, now);
    osc.frequency.exponentialRampToValueAtTime(220, now + 0.12);
    gain.gain.setValueAtTime(0.05, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
    return;
  }
  if (kind === 'wrong') {
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(196, now);
    gain.gain.setValueAtTime(0.05, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
    return;
  }
  osc.type = 'triangle';
  osc.frequency.setValueAtTime(kind === 'victory' ? 523.25 : 660, now);
  gain.gain.setValueAtTime(0.06, now);
  gain.gain.exponentialRampToValueAtTime(0.001, now + durationFor(kind));
}

function defaultFactory(): AudioContext | null {
  if (typeof window === 'undefined' || typeof window.AudioContext !== 'function') return null;
  return new window.AudioContext();
}
