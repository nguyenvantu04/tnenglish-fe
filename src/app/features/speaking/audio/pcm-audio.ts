export function downsampleToPcm16(input: Float32Array, inputRate: number, outputRate = 16000): ArrayBuffer {
  if (inputRate === outputRate) return floatToPcm(input);
  const ratio = inputRate / outputRate;
  const length = Math.floor(input.length / ratio);
  const output = new Float32Array(length);
  for (let index = 0; index < length; index++) output[index] = input[Math.floor(index * ratio)] ?? 0;
  return floatToPcm(output);
}

function floatToPcm(input: Float32Array): ArrayBuffer {
  const pcm = new Int16Array(input.length);
  for (let index = 0; index < input.length; index++) {
    const sample = Math.max(-1, Math.min(1, input[index] ?? 0));
    pcm[index] = sample < 0 ? sample * 0x8000 : sample * 0x7fff;
  }
  return pcm.buffer;
}

export class PcmPlayer {
  private next = 0;
  private sources: AudioBufferSourceNode[] = [];
  constructor(private readonly context: AudioContext, private readonly sampleRate: number) {}
  push(pcm: ArrayBuffer) {
    const samples = new Int16Array(pcm);
    const audio = new Float32Array(samples.length);
    for (let index = 0; index < samples.length; index++) audio[index] = (samples[index] ?? 0) / 0x8000;
    const buffer = this.context.createBuffer(1, audio.length, this.sampleRate);
    buffer.copyToChannel(audio, 0);
    const source = this.context.createBufferSource();
    source.buffer = buffer;
    source.connect(this.context.destination);
    const start = Math.max(this.context.currentTime + 0.05, this.next);
    source.start(start);
    this.next = start + buffer.duration;
    this.sources.push(source);
    source.onended = () => { this.sources = this.sources.filter((item) => item !== source); };
  }
  stop() {
    for (const source of this.sources) source.stop();
    this.sources = [];
    this.next = 0;
  }
}
