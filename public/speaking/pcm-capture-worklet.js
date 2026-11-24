class PcmCaptureProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this.pending = [];
  }
  process(inputs) {
    const channel = inputs[0] && inputs[0][0];
    if (channel) {
      this.pending.push(new Float32Array(channel));
      let count = this.pending.reduce((sum, chunk) => sum + chunk.length, 0);
      const frame = Math.round(sampleRate * 0.03);
      if (count >= frame) {
        const merged = new Float32Array(count);
        let offset = 0;
        for (const chunk of this.pending) {
          merged.set(chunk, offset);
          offset += chunk.length;
        }
        this.pending = [];
        this.port.postMessage(merged, [merged.buffer]);
      }
    }
    return true;
  }
}
registerProcessor('speaking-pcm-capture', PcmCaptureProcessor);
