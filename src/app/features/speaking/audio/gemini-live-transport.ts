import { RealtimeGrant } from '../speaking.models';

export interface LiveHandlers {
  onSetup(): void;
  onAudio(pcm: ArrayBuffer): void;
  onTranscript(type: 'USER_TRANSCRIPT_FINAL' | 'ASSISTANT_TRANSCRIPT_FINAL' | 'ASSISTANT_INTERRUPTED', text: string, interrupted: boolean): void;
  onResumption(handle: string): void;
  onResumeCleared(): void;
  onGoAway(): void;
  onClose(reason: string): void;
  onError(error: Error): void;
}

/** Một generation. Chunk transcript chỉ được chốt khi provider báo finished, turnComplete, interruption hoặc đóng. */
export class GeminiLiveTransport {
  private socket?: WebSocket;
  private generation = 0;
  private ready = false;
  private timer = 0;
  private user = '';
  private assistant = '';
  private rejectSetup?: (error: Error) => void;
  connect(grant: RealtimeGrant, handlers: LiveHandlers, generation: number): Promise<void> {
    this.generation = generation;
    const url = new URL(grant.endpoint);
    url.searchParams.set('access_token', grant.accessToken);
    return new Promise((resolve, reject) => {
      this.rejectSetup = reject;
      const socket = new WebSocket(url);
      socket.binaryType = 'arraybuffer';
      this.socket = socket;
      this.timer = window.setTimeout(() => this.fail(generation, handlers, reject, 'SETUP_TIMEOUT'), 8000);
      socket.onopen = () => socket.send(JSON.stringify({ setup: grant.sessionSetup }));
      socket.onmessage = (event) => void this.read(event, generation, handlers, resolve);
      socket.onerror = () => this.fail(generation, handlers, reject, 'PROVIDER_UNAVAILABLE');
      socket.onclose = () => this.closed(generation, handlers);
    });
  }
  sendAudio(pcm: ArrayBuffer) {
    if (!this.ready || !this.socket || this.socket.readyState !== WebSocket.OPEN) return;
    if (this.socket.bufferedAmount > 256_000) throw new Error('BACKPRESSURE');
    this.socket.send(JSON.stringify({ realtimeInput: { audio: { mimeType: 'audio/pcm;rate=16000', data: bufferToBase64(pcm) } } }));
  }
  endAudio() {
    if (!this.ready || !this.socket || this.socket.readyState !== WebSocket.OPEN) return;
    this.socket.send(JSON.stringify({ realtimeInput: { audioStreamEnd: true } }));
  }
  finish(): { user: string; assistant: string } {
    try { this.endAudio(); } catch { /* Closing an already lost socket is safe. */ }
    const reject = this.rejectSetup;
    this.rejectSetup = undefined;
    reject?.(new Error('CONNECTION_CLOSED'));
    const pending = { user: this.user.trim(), assistant: this.assistant.trim() };
    this.user = '';
    this.assistant = '';
    this.ready = false;
    window.clearTimeout(this.timer);
    const socket = this.socket;
    this.socket = undefined;
    socket?.close();
    return pending;
  }
  close() { this.generation++; this.finish(); }
  private async read(event: MessageEvent, generation: number, handlers: LiveHandlers, resolve: () => void) {
    if (generation !== this.generation) return;
    try {
      const text = typeof event.data === 'string' ? event.data : await new Response(event.data).text();
      if (generation !== this.generation) return;
      const message = JSON.parse(text) as Record<string, any>;
      if (message['setupComplete'] && !this.ready) {
        this.ready = true;
        this.rejectSetup = undefined;
        window.clearTimeout(this.timer);
        handlers.onSetup();
        resolve();
      }
      if (message['goAway']) handlers.onGoAway();
      const content = message['serverContent'] ?? {};
      const parts = content['modelTurn']?.['parts'] ?? [];
      for (const part of parts) {
        const audio = part?.inlineData?.data;
        if (audio) handlers.onAudio(base64ToBuffer(audio));
      }
      this.append(content['inputTranscription'], 'user');
      this.append(content['outputTranscription'], 'assistant');
      if (content['interrupted']) {
        this.emit(handlers, 'USER_TRANSCRIPT_FINAL', this.user, false);
        handlers.onTranscript('ASSISTANT_INTERRUPTED', this.assistant.trim(), true);
        this.user = '';
        this.assistant = '';
      }
      const userDone = content['inputTranscription']?.['finished'] === true;
      const assistantDone = content['outputTranscription']?.['finished'] === true;
      if (userDone) { this.emit(handlers, 'USER_TRANSCRIPT_FINAL', this.user, false); this.user = ''; }
      if (assistantDone) { this.emit(handlers, 'ASSISTANT_TRANSCRIPT_FINAL', this.assistant, false); this.assistant = ''; }
      if (content['turnComplete']) {
        this.emit(handlers, 'USER_TRANSCRIPT_FINAL', this.user, false);
        this.emit(handlers, 'ASSISTANT_TRANSCRIPT_FINAL', this.assistant, false);
        this.user = '';
        this.assistant = '';
      }
      const update = message['sessionResumptionUpdate'];
      if (update?.['resumable'] === false) handlers.onResumeCleared();
      else if (update?.['newHandle']) handlers.onResumption(update['newHandle']);
    } catch {
      if (generation === this.generation) handlers.onError(new Error('MALFORMED_PROVIDER_MESSAGE'));
    }
  }
  private append(part: { text?: string; finished?: boolean } | undefined, target: 'user' | 'assistant') {
    if (!part?.text) return;
    if (target === 'user') this.user += part.text;
    else this.assistant += part.text;
  }
  private emit(handlers: LiveHandlers, type: 'USER_TRANSCRIPT_FINAL' | 'ASSISTANT_TRANSCRIPT_FINAL' | 'ASSISTANT_INTERRUPTED', text: string, interrupted: boolean) {
    if (text.trim()) handlers.onTranscript(type, text.trim(), interrupted);
  }
  private closed(generation: number, handlers: LiveHandlers) {
    if (generation !== this.generation) return;
    const pending = this.finish();
    if (pending.user) handlers.onTranscript('USER_TRANSCRIPT_FINAL', pending.user, false);
    if (pending.assistant) handlers.onTranscript('ASSISTANT_TRANSCRIPT_FINAL', pending.assistant, false);
    handlers.onClose('CLOSED');
  }
  private fail(generation: number, handlers: LiveHandlers, reject: (error: Error) => void, code: string) {
    if (generation !== this.generation) return;
    window.clearTimeout(this.timer);
    const error = new Error(code);
    handlers.onError(error);
    this.socket?.close();
    reject(error);
  }
}

function bufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let text = '';
  for (const byte of bytes) text += String.fromCharCode(byte);
  return btoa(text);
}
function base64ToBuffer(value: string): ArrayBuffer {
  const binary = atob(value);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index++) bytes[index] = binary.charCodeAt(index);
  return bytes.buffer;
}
