export interface SpeakingOptions {
  catalogEnabled: boolean;
  realtimeEnabled: boolean;
  realtimeTransport?: string;
  turnBasedEnabled: boolean;
  sttEnabled?: boolean;
  ttsEnabled?: boolean;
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
  voices?: string[];
  voiceOptions?: Array<{id: string; name: string; language: string}>;
  defaultVoice?: string;
  turnVoiceOptions?: Array<{id: string; name: string; language: string}>;
  defaultTurnVoice?: string;
  topicSpeakingEnabled?: boolean;
  freeTalkEnabled?: boolean;
  numericRubricEnabled?: boolean;
}
export interface SpeakingScenario {
  id: string;
  title: string;
  summary: string;
  level: string;
  learnerRole: string;
  partnerRole: string;
  background: string;
  lessonMode?: 'ROLEPLAY' | 'TOPIC';
  questions?: Array<{ id: string; prompt: string; targetSeconds: number }>;
  goals: string[];
  topicIds?: number[];
  learnerBrief?: string;
  estimatedMinutes?: number;
  objectives?: Array<{ id: string; title: string; required: boolean }>;
  vocabulary?: string[];
  samplePhrases?: string[];
  version: number;
  durations: number[];
}
export interface SpeakingSession {
  id: string;
  scenarioId: string | null;
  lessonMode?: 'ROLEPLAY' | 'TOPIC' | 'FREE_TALK';
  voiceName?: string;
  turnVoiceName?: string;
  purgedAt?: string | null;
  currentQuestion?: {
    id?: string;
    prompt?: string;
    index?: number;
    total?: number;
    hasNext?: boolean;
  };
  level: string;
  mode: 'REALTIME' | 'TURN_BASED';
  status: string;
  purpose?: 'LEARNER' | 'ADMIN_TEST';
  supportMode: string;
  plannedSeconds: number;
  createdAt?: string | null;
  startedAt?: string | null;
  finishedAt?: string | null;
  elapsedSeconds?: number | null;
  endReason?: string | null;
  serverNow: string;
  deadlineAt: string | null;
  conversationVersion: number;
  transcriptRevision: number;
  completeness: string | null;
  title: string;
  learnerBrief?: string;
  learnerRole?: string;
  partnerRole?: string;
  vocabulary?: string[];
  samplePhrases?: string[];
  objectiveProgress?: SpeakingObjectiveProgress;
}
export interface SpeakingObjectiveResult {
  id: string;
  status: 'ACHIEVED' | 'NOT_YET' | 'UNCERTAIN';
  reason: string;
  evidence: Array<{ turnId: string; quote: string }>;
}
export interface SpeakingCorrection {
  turnId: string;
  type: 'GRAMMAR' | 'VOCABULARY' | 'NATURALNESS';
  original: string;
  correction: string;
  explanation: string;
}
export interface SpeakingObjectiveProgress {
  items: Array<SpeakingObjectiveResult & { title: string; required: boolean }>;
  applicable: boolean;
  evaluationPending: boolean;
  requiredCount: number;
  achievedRequiredCount: number;
  allRequiredAchieved: boolean;
  suggestEnd: boolean;
}
export interface SpeakingEvaluation {
  feedback: string;
  objectives: SpeakingObjectiveResult[];
  corrections?: SpeakingCorrection[];
  suggestEnd?: boolean;
  rubricScores?: Record<string, number>;
}
export interface SpeakingTurn {
  id: string;
  renderKey?: string;
  streaming?: boolean;
  order: number;
  role: 'USER' | 'ASSISTANT' | 'SYSTEM';
  inputMode: string;
  text: string | null;
  learnerCorrection: string | null;
  interrupted: boolean;
  spoken?: boolean;
  correlationId?: string | null;
  evaluation?: SpeakingEvaluation | null;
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
  detail?: {
    rubricScores?: Record<string, number>;
    feedback?: string;
    strengths?: string[];
    nextStepTip?: string;
    corrections?: SpeakingCorrection[];
    objectives?: SpeakingObjectiveResult[];
    evidence?: Array<{ turnId: string; text: string }>;
    textOnlyPractice?: boolean;
    limit?: string;
  } | null;
}
export interface RealtimeGrant {
  transport?: 'PROVIDER_WSS' | 'WEBRTC_AGENT';
  roomName?: string;
  deadlineAt?: string;
  connectionId: string;
  endpoint: string;
  accessToken: string;
  expiresAt: string;
  sessionSetup?: Record<string, unknown>;
  inputAudio?: { sampleRate: number };
  outputAudio?: { sampleRate: number };
}
export interface ClientEvent {
  clientEventId: string;
  sequence: number;
  type: string;
  text?: string;
  correlationId?: string;
}
