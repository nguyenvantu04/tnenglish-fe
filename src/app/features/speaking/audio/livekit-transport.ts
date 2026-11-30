import {
  Participant,
  Room,
  RoomEvent,
  Track,
  TrackPublication,
  TranscriptionSegment,
} from 'livekit-client';
import { RealtimeGrant } from '../speaking.models';

export interface LiveTranscriptSegment {
  id: string;
  role: 'USER' | 'ASSISTANT';
  text: string;
  final: boolean;
}

export interface LiveTurnSignal {
  kind: 'turn_final' | 'turn_committed';
  correlationId: string;
  role?: 'USER' | 'ASSISTANT';
  text?: string;
  interrupted?: boolean;
}

/** WebRTC media + ephemeral live transcription preview. Provider credentials and authoritative transcript remain on the server. */
export class LiveKitTransport {
  private room?: Room;
  private generation = 0;
  private audio = new Set<HTMLMediaElement>();
  private agentTimer = 0;

  async connect(
    grant: RealtimeGrant,
    state: (value: string) => void,
    failed: () => void,
    onTranscription?: (segment: LiveTranscriptSegment) => void,
    onSpeakerLevel?: (level: number) => void,
    onTurnSignal?: (signal: LiveTurnSignal) => void,
  ): Promise<void> {
    this.close();
    const generation = this.generation;
    const room = new Room({ adaptiveStream: false, dynacast: false });
    this.room = room;
    let audioBlocked = false;
    let ready = false;
    let workerInputEnabled = false;
    const current = () => generation === this.generation;
    const report = () => {
      if (!current()) return;
      if (audioBlocked) state('AUDIO_BLOCKED');
      else if (!this.audio.size || !ready) state('CONNECTING');
      else state(workerInputEnabled ? 'LIVE' : 'WAITING_INPUT');
    };
    const refreshInputGate = () => {
      const agent = [...room.remoteParticipants.values()].find((participant) => participant.isAgent);
      workerInputEnabled = agent?.attributes['tn.speaking.inputEnabled'] === 'true';
      if (!workerInputEnabled) onSpeakerLevel?.(0);
      report();
    };
    room.on(RoomEvent.ParticipantAttributesChanged, (_attributes, participant) => {
      if (current() && participant.isAgent) refreshInputGate();
    });
    room.on(RoomEvent.ParticipantConnected, (participant) => {
      if (current() && participant.isAgent) refreshInputGate();
    });
    room.on(RoomEvent.ParticipantDisconnected, (participant) => {
      if (current() && participant.isAgent) refreshInputGate();
    });

    room.on(
      RoomEvent.TranscriptionReceived,
      (
        segments: TranscriptionSegment[],
        participant?: Participant,
        publication?: TrackPublication,
      ) => {
        if (!current() || !onTranscription) return;
        const localMicSid = room.localParticipant.getTrackPublication(
          Track.Source.Microphone,
        )?.trackSid;
        const isUser = Boolean(
          participant?.isLocal ||
          (participant?.identity && participant.identity === room.localParticipant.identity) ||
          (localMicSid && publication?.trackSid === localMicSid),
        );
        const role: 'USER' | 'ASSISTANT' = isUser ? 'USER' : 'ASSISTANT';
        for (const seg of segments) {
          const clean = seg.text?.trim() ?? '';
          if (!clean) continue;
          onTranscription({
            id: `${role}:${seg.id}`,
            role,
            text: clean,
            final: Boolean(seg.final),
          });
        }
      },
    );

    room.on(
      RoomEvent.DataReceived,
      (payload, participant, _kind, topic, _enc, participantIdentity) => {
        if (!current() || !onTurnSignal || topic !== 'tn.speaking.turn') return;
        if (
          participant?.isLocal ||
          (participantIdentity && participantIdentity === room.localParticipant.identity)
        )
          return;
        try {
          const parsed = JSON.parse(new TextDecoder().decode(payload)) as Partial<LiveTurnSignal>;
          if (!parsed || typeof parsed.correlationId !== 'string' || !parsed.correlationId) return;
          if (parsed.kind !== 'turn_final' && parsed.kind !== 'turn_committed') return;
          onTurnSignal({
            kind: parsed.kind,
            correlationId: parsed.correlationId,
            role: parsed.role === 'USER' || parsed.role === 'ASSISTANT' ? parsed.role : undefined,
            text: typeof parsed.text === 'string' ? parsed.text : undefined,
            interrupted: Boolean(parsed.interrupted),
          });
        } catch {
          // Ignore malformed non-signal payloads.
        }
      },
    );

    room.on(RoomEvent.ActiveSpeakersChanged, (speakers) => {
      if (!current() || !onSpeakerLevel) return;
      const localSpeaking = workerInputEnabled ? speakers.find((p) => p.isLocal) : undefined;
      onSpeakerLevel(
        localSpeaking ? Math.min(100, Math.max(25, Math.round(localSpeaking.audioLevel * 120))) : 0,
      );
    });

    room.on(RoomEvent.AudioPlaybackStatusChanged, () => {
      if (!current()) return;
      audioBlocked = !room.canPlaybackAudio;
      report();
    });
    room.on(RoomEvent.TrackSubscribed, (track) => {
      if (!current() || track.kind !== Track.Kind.Audio) return;
      window.clearTimeout(this.agentTimer);
      const element = track.attach();
      element.hidden = true;
      document.body.appendChild(element);
      this.audio.add(element);
      void element.play().catch(() => {
        if (current()) {
          audioBlocked = true;
          report();
        }
      });
      report();
    });
    room.on(RoomEvent.TrackUnsubscribed, (track) => {
      for (const element of track.detach()) {
        element.remove();
        this.audio.delete(element);
      }
    });
    room.on(RoomEvent.Reconnecting, () => {
      if (current()) state('RECONNECTING');
    });
    room.on(RoomEvent.Reconnected, refreshInputGate);
    room.on(RoomEvent.Disconnected, () => {
      window.clearTimeout(this.agentTimer);
      if (current()) failed();
    });
    try {
      await room.connect(grant.endpoint, grant.accessToken, { autoSubscribe: true });
      if (!current()) {
        await room.disconnect();
        return;
      }
      // Autoplay denial is recoverable with a user gesture, not a provider failure.
      try {
        await room.startAudio();
      } catch {
        audioBlocked = true;
      }
      if (!current()) {
        await room.disconnect();
        return;
      }
      await room.localParticipant.setMicrophoneEnabled(true, {
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true,
      });
      if (!current()) {
        await room.disconnect();
        return;
      }
      ready = true;
      refreshInputGate();
      if (!this.audio.size) {
        this.agentTimer = window.setTimeout(() => {
          if (current() && !this.audio.size) failed();
        }, 20000);
      }
    } catch (error) {
      if (current()) this.close();
      else await room.disconnect();
      throw error;
    }
  }

  async mute(value: boolean): Promise<void> {
    await this.room?.localParticipant.setMicrophoneEnabled(!value);
  }
  async startAudio(): Promise<void> {
    await this.room?.startAudio();
    await Promise.all([...this.audio].map((element) => element.play()));
  }
  close(): void {
    this.generation++;
    window.clearTimeout(this.agentTimer);
    const room = this.room;
    this.room = undefined;
    if (room) void room.disconnect().catch(() => undefined);
    for (const element of this.audio) {
      element.pause();
      element.srcObject = null;
      element.remove();
    }
    this.audio.clear();
  }
}
