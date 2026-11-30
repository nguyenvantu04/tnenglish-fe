import {
  ConnectionState,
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
  private healthTimer = 0;
  private requestedMuted = false;
  private reportState?: () => void;
  private playbackUnlocked?: () => void;

  async connect(
    grant: RealtimeGrant,
    state: (value: string) => void,
    failed: () => void,
    onTranscription?: (segment: LiveTranscriptSegment) => void,
    onSpeakerLevel?: (level: number) => void,
    onTurnSignal?: (signal: LiveTurnSignal) => void,
    initiallyMuted = false,
  ): Promise<void> {
    this.close();
    const generation = this.generation;
    const room = new Room({ adaptiveStream: false, dynacast: false });
    this.room = room;
    let audioBlocked = false;
    let ready = false;
    let reconnecting = false;
    let failedReported = false;
    let workerInputEnabled = false;
    let inputWarning = false;
    this.requestedMuted = initiallyMuted;
    const current = () => generation === this.generation && this.room === room;
    const fail = () => {
      if (!current() || failedReported) return;
      failedReported = true;
      failed();
    };
    const report = () => {
      if (!current() || failedReported) return;
      const mic = room.localParticipant.getTrackPublication(Track.Source.Microphone)?.audioTrack;
      if (reconnecting) state('RECONNECTING');
      else if (audioBlocked) state('AUDIO_BLOCKED');
      else if (!this.audio.size || !ready) state('CONNECTING');
      else if (this.requestedMuted) state('MUTED');
      else if (!mic || mic.isMuted || mic.mediaStreamTrack.readyState !== 'live' || mic.mediaStreamTrack.muted)
        state('MIC_BLOCKED');
      else if (!workerInputEnabled) state('WAITING_INPUT');
      else state(inputWarning ? 'INPUT_STALLED' : 'LIVE');
      if (reconnecting || !workerInputEnabled || this.requestedMuted || !mic
        || mic.isMuted || mic.mediaStreamTrack.readyState !== 'live' || mic.mediaStreamTrack.muted)
        onSpeakerLevel?.(0);
    };
    this.reportState = report;
    this.playbackUnlocked = () => {
      audioBlocked = !room.canPlaybackAudio;
      report();
    };
    const refreshInputGate = () => {
      const agent = [...room.remoteParticipants.values()].find((participant) => participant.isAgent);
      workerInputEnabled = agent?.attributes['tn.speaking.inputEnabled'] === 'true';
      inputWarning = agent?.attributes['tn.speaking.inputHealth'] === 'NO_TRANSCRIPT';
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
      const localSpeaking = workerInputEnabled && !reconnecting && !this.requestedMuted
        ? speakers.find((p) => p.isLocal) : undefined;
      onSpeakerLevel(
        localSpeaking ? Math.min(100, Math.max(25, Math.round(localSpeaking.audioLevel * 120))) : 0,
      );
    });

    room.on(RoomEvent.AudioPlaybackStatusChanged, () => {
      if (!current()) return;
      audioBlocked = !room.canPlaybackAudio;
      report();
    });
    room.on(RoomEvent.TrackSubscribed, (track, _publication, participant) => {
      if (!current() || track.kind !== Track.Kind.Audio || !participant.isAgent) return;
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
      if (!current()) return;
      for (const element of track.detach()) {
        element.remove();
        this.audio.delete(element);
      }
      report();
    });
    const onReconnecting = () => {
      if (!current()) return;
      reconnecting = true;
      report();
    };
    room.on(RoomEvent.Reconnecting, onReconnecting);
    room.on(RoomEvent.SignalReconnecting, onReconnecting);
    room.on(RoomEvent.Reconnected, () => {
      if (!current()) return;
      reconnecting = false;
      refreshInputGate();
    });
    room.on(RoomEvent.LocalTrackPublished, report);
    room.on(RoomEvent.LocalTrackUnpublished, report);
    room.on(RoomEvent.TrackMuted, report);
    room.on(RoomEvent.TrackUnmuted, report);
    room.on(RoomEvent.Disconnected, () => {
      if (!current()) return;
      window.clearTimeout(this.agentTimer);
      window.clearInterval(this.healthTimer);
      fail();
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
      await room.localParticipant.setMicrophoneEnabled(!this.requestedMuted, {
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
          if (current() && !this.audio.size) fail();
        }, 20000);
      }
      // SDK public getStats boundary only: metadata, no audio, transcript, SDP or addresses.
      // A packet counter is not proof of recognition. Never reconnect from these observations.
      let statsPending = false;
      let previous: { id: string; bytes: number; packets: number } | undefined;
      this.healthTimer = window.setInterval(() => {
        if (!current()) return;
        report();
        if (statsPending || reconnecting || room.state !== ConnectionState.Connected) return;
        const mic = room.localParticipant.getTrackPublication(Track.Source.Microphone)?.audioTrack;
        if (!mic) return;
        statsPending = true;
        void mic.getRTCStatsReport().then((stats) => {
          if (!current()) return;
          stats?.forEach((item) => {
            if (item.type !== 'outbound-rtp' || item.isRemote ||
                (item.kind !== 'audio' && item.mediaType !== 'audio')) return;
            const bytes = typeof item.bytesSent === 'number' ? item.bytesSent : 0;
            const packets = typeof item.packetsSent === 'number' ? item.packetsSent : 0;
            const baseline = previous;
            const comparable = baseline !== undefined && baseline.id === item.id
              && bytes >= baseline.bytes && packets >= baseline.packets;
            console.debug('speaking-mic-health', {
              connectionId: grant.connectionId,
              trackState: mic.mediaStreamTrack.readyState,
              captureMuted: mic.mediaStreamTrack.muted,
              requestedMuted: this.requestedMuted,
              workerInputEnabled,
              bytesSentDelta: comparable ? bytes - baseline.bytes : null,
              packetsSentDelta: comparable ? packets - baseline.packets : null,
            });
            previous = { id: item.id, bytes, packets };
          });
        }).catch(() => { /* Missing stats is not a media failure. */ })
          .finally(() => { statsPending = false; });
      }, 5000);
    } catch (error) {
      if (current()) this.close();
      else await room.disconnect();
      throw error;
    }
  }

  async mute(value: boolean): Promise<void> {
    this.requestedMuted = value;
    const room = this.room;
    try {
      const mic = room?.localParticipant.getTrackPublication(Track.Source.Microphone)?.audioTrack;
      // Explicit learner action can reacquire an ended/interrupted capture without
      // creating a new room, grant or Gemini session. setMicrophoneEnabled alone
      // is a no-op when the SDK still considers an ended track unmuted.
      if (!value && mic && (mic.mediaStreamTrack.readyState !== 'live' || mic.mediaStreamTrack.muted)) {
        await mic.restartTrack({ echoCancellation: true, noiseSuppression: true, autoGainControl: true });
        // Navigation/finish can happen during the permission prompt. Never leave
        // a newly acquired capture running after its room has been disposed.
        if (room !== this.room) { mic.stop(); return; }
      }
      if (room === this.room) await room?.localParticipant.setMicrophoneEnabled(!this.requestedMuted);
    } finally {
      if (room === this.room) this.reportState?.();
    }
  }
  async startAudio(): Promise<void> {
    const room = this.room;
    await room?.startAudio();
    if (room !== this.room) return;
    await Promise.all([...this.audio].map((element) => element.play()));
    // Successful play may not emit a new SDK event if its flag was already true.
    // Refresh playback only; report() still honors capture, input gate and reconnect.
    this.playbackUnlocked?.();
  }
  close(): void {
    this.generation++;
    window.clearTimeout(this.agentTimer);
    window.clearInterval(this.healthTimer);
    this.reportState = undefined;
    this.playbackUnlocked = undefined;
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
