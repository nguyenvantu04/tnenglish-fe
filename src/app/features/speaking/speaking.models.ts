export interface SpeakingOptions {
  catalogEnabled: boolean;
  realtimeEnabled: boolean;
  turnBasedEnabled: boolean;
  newSessionsEnabled: boolean;
  reportsEnabled: boolean;
  durations: number[];
  levels: string[];
  supportModes: string[];
  quotaSeconds: number;
  usedSeconds: number;
  remainingSeconds: number;
  consentVersion: string;
  retentionDays: number;
  directWebsocketLimits: string;
  pronunciationScoring: false;
}
export interface SpeakingScenario {
  id: string;
  title: string;
  summary: string;
  level: string;
  learnerRole: string;
  partnerRole: string;
  background: string;
  goals: string[];
  version: number;
  durations: number[];
}
export interface SpeakingSession {
  id: string;
  scenarioId: string;
  level: string;
  mode: 'REALTIME' | 'TURN_BASED';
  status: string;
  supportMode: string;
  plannedSeconds: number;
  serverNow: string;
  deadlineAt: string | null;
  conversationVersion: number;
  transcriptRevision: number;
  completeness: string | null;
  title: string;
}
export interface SpeakingTurn {
  id: string;
  order: number;
  role: 'USER' | 'ASSISTANT' | 'SYSTEM';
  inputMode: string;
  text: string | null;
  learnerCorrection: string | null;
  interrupted: boolean;
}
export interface SpeakingReport {
  status: string;
  retryable?: boolean;
  sessionStatus?: string;
  reportsEnabled?: boolean;
  summary?: string | null;
  evidenceSufficient?: boolean;
  completeness?: string;
  pronunciationScore: null;
  cefr: null;
  detail?: { feedback?: string; evidence?: Array<{ turnId: string; text: string }>; limit?: string } | null;
}
export interface RealtimeGrant {
  connectionId: string;
  endpoint: string;
  accessToken: string;
  expiresAt: string;
  sessionSetup: Record<string, unknown>;
  inputAudio: { sampleRate: number };
  outputAudio: { sampleRate: number };
}
export interface ClientEvent {
  clientEventId: string;
  sequence: number;
  type: string;
  text?: string;
  correlationId?: string;
}
