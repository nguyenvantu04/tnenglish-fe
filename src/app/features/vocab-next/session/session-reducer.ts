import { CreateSessionBody, SessionViewDto } from '../api/vocabulary-next.models';

export type StudyPhase =
  | 'IDLE'
  | 'QUESTION'
  | 'REVEALED'
  | 'READY_TO_COMPLETE'
  | 'SUBMITTING'
  | 'RETRY_PENDING'
  | 'ERROR'
  | 'CONFLICT'
  | 'EXPIRED'
  | 'UNAUTHORIZED'
  | 'PAYWALL'
  | 'ACCOUNT_BLOCKED'
  | 'MAINTENANCE'
  | 'DEPENDENCY'
  | 'NOT_FOUND'
  | 'RATE_LIMITED'
  | 'VALIDATION'
  | 'COMPLETED'
  | 'ABANDONED';

export type PendingKind = 'REVEAL' | 'RATE' | 'COMPLETE' | 'ABANDON' | 'CHECK';

export interface PendingCommand {
  kind: PendingKind;
  clientEventId: string;
  occurrenceId: string | null;
  expectedSessionRevision: number;
  expectedProgressRevision: number | null;
  rating: string | null;
  text?: string | null;
}

export interface StudyState {
  phase: StudyPhase;
  snapshot: SessionViewDto | null;
  pending: PendingCommand | null;
  createKey: string | null;
  createBody: CreateSessionBody | null;
  boundSessionId: string | null;
  userId: string | null;
  domainCode: string | null;
}

export const emptyStudyState = (): StudyState => ({
  phase: 'IDLE',
  snapshot: null,
  pending: null,
  createKey: null,
  createBody: null,
  boundSessionId: null,
  userId: null,
  domainCode: null,
});

export type StudyEvent =
  | { type: 'bind-user'; userId: string | null }
  | { type: 'reset' }
  | { type: 'create-start'; key: string; body: CreateSessionBody }
  | { type: 'ack'; view: SessionViewDto }
  | { type: 'resume'; view: SessionViewDto }
  | { type: 'fail'; status: number; domainCode: string }
  | { type: 'reveal'; clientEventId: string }
  | { type: 'rate'; clientEventId: string; rating: string }
  | { type: 'complete'; clientEventId: string }
  | { type: 'abandon'; clientEventId: string }
  | { type: 'check'; clientEventId: string; text: string }
  | { type: 'retry-pending' }
  | { type: 'open'; sessionId: string };

export function reduceStudy(state: StudyState, event: StudyEvent): StudyState {
  switch (event.type) {
    case 'reset':
      return emptyStudyState();
    case 'bind-user':
      return state.userId === event.userId ? state : { ...emptyStudyState(), userId: event.userId };
    case 'open':
      return {
        ...emptyStudyState(),
        userId: state.userId,
        boundSessionId: event.sessionId,
        phase: 'IDLE',
      };
    case 'create-start':
      if (state.phase === 'SUBMITTING') return state;
      return {
        ...state,
        phase: 'SUBMITTING',
        snapshot: null,
        pending: null,
        createKey: event.key,
        createBody: event.body,
        domainCode: null,
      };
    case 'retry-pending':
      if (!state.pending || state.phase === 'SUBMITTING') return state;
      return { ...state, phase: 'SUBMITTING', domainCode: null };
    case 'check':
    case 'reveal':
    case 'rate':
    case 'complete':
    case 'abandon':
      return beginWrite(state, event);
    case 'ack':
      return adopt(state, event.view, true);
    case 'resume':
      return adopt(state, event.view, false);
    case 'fail':
      return fail(state, event.status, event.domainCode);
    default:
      return state;
  }
}

function beginWrite(
  state: StudyState,
  event: Extract<StudyEvent, { type: 'check' | 'reveal' | 'rate' | 'complete' | 'abandon' }>,
): StudyState {
  if (!state.snapshot || state.pending || !actionAllowed(state.phase, event.type)) {
    return state;
  }
  const pending: PendingCommand = {
    kind:
      event.type === 'check'
        ? 'CHECK'
        : event.type === 'reveal'
          ? 'REVEAL'
          : event.type === 'rate'
            ? 'RATE'
            : event.type === 'complete'
              ? 'COMPLETE'
              : 'ABANDON',
    clientEventId: event.clientEventId,
    occurrenceId: state.snapshot.occurrenceId,
    expectedSessionRevision: state.snapshot.revision,
    expectedProgressRevision: state.snapshot.expectedProgressRevision,
    rating: event.type === 'rate' ? event.rating : null,
    text: event.type === 'check' ? event.text : null,
  };
  return { ...state, phase: 'SUBMITTING', pending, domainCode: null };
}

function actionAllowed(
  phase: StudyPhase,
  kind: 'check' | 'reveal' | 'rate' | 'complete' | 'abandon',
): boolean {
  if (kind === 'check' || kind === 'reveal') return phase === 'QUESTION';
  if (kind === 'rate') return phase === 'REVEALED';
  if (kind === 'complete') return phase === 'READY_TO_COMPLETE';
  return phase === 'QUESTION' || phase === 'REVEALED' || phase === 'READY_TO_COMPLETE';
}

function adopt(state: StudyState, view: SessionViewDto, fromAck: boolean): StudyState {
  if (state.boundSessionId && view.sessionId !== state.boundSessionId) return state;
  if (
    state.snapshot &&
    view.sessionId === state.snapshot.sessionId &&
    view.revision < state.snapshot.revision
  ) {
    return state;
  }
  const pending =
    fromAck || !state.pending || state.pending.expectedSessionRevision !== view.revision
      ? null
      : state.pending;
  return {
    ...state,
    phase: pending ? 'RETRY_PENDING' : phaseOf(view),
    snapshot: view,
    pending,
    createKey: fromAck ? null : state.createKey,
    createBody: fromAck ? null : state.createBody,
    boundSessionId: view.sessionId,
    domainCode: null,
  };
}

function fail(state: StudyState, status: number, domainCode: string): StudyState {
  const phase = phaseForError(status, domainCode);
  const denial = phase === 'UNAUTHORIZED' || phase === 'PAYWALL' || phase === 'ACCOUNT_BLOCKED';
  return {
    ...state,
    phase,
    domainCode,
    snapshot: denial ? null : state.snapshot,
    pending: denial ? null : state.pending,
  };
}

export function phaseOf(view: SessionViewDto): StudyPhase {
  if (view.status === 'EXPIRED') return 'EXPIRED';
  if (view.status === 'COMPLETED') return 'COMPLETED';
  if (view.status === 'ABANDONED') return 'ABANDONED';
  if (!view.occurrenceId) return 'READY_TO_COMPLETE';
  if (view.itemState === 'REVEALED') return 'REVEALED';
  return 'QUESTION';
}

export function phaseForError(status: number, domainCode: string): StudyPhase {
  if (status === 401 || domainCode === 'AUTH_REQUIRED') return 'UNAUTHORIZED';
  if (domainCode === 'ACCOUNT_DEACTIVATED' || domainCode === 'ACCOUNT_NOT_FOUND')
    return 'ACCOUNT_BLOCKED';
  if (status === 403 || domainCode === 'PREMIUM_REQUIRED') return 'PAYWALL';
  if (status === 404 || domainCode === 'RESOURCE_NOT_FOUND') return 'NOT_FOUND';
  if (
    status === 409 ||
    domainCode === 'REVISION_CONFLICT' ||
    domainCode === 'IDEMPOTENCY_KEY_REUSED'
  )
    return 'CONFLICT';
  if (status === 410 || domainCode === 'SESSION_EXPIRED') return 'EXPIRED';
  if (
    status === 422 ||
    domainCode === 'REQUEST_INVALID' ||
    domainCode === 'INSUFFICIENT_ELIGIBLE_WORDS'
  )
    return 'VALIDATION';
  if (status === 429) return 'RATE_LIMITED';
  if (domainCode === 'WRITES_DISABLED') return 'MAINTENANCE';
  if (
    status === 503 ||
    domainCode === 'DEPENDENCY_UNAVAILABLE' ||
    domainCode === 'ENTITLEMENT_UNAVAILABLE'
  )
    return 'DEPENDENCY';
  return 'ERROR';
}

export function sameCreateBody(left: CreateSessionBody | null, right: CreateSessionBody): boolean {
  if (!left) return false;
  return (
    left.source === right.source &&
    left.sourceId === right.sourceId &&
    left.intent === right.intent &&
    left.mode === right.mode &&
    left.limit === right.limit &&
    left.seed === right.seed
  );
}

export function parseCountSummary(
  summary: string | null,
): { completed: number; total: number; reinforcement: number } | null {
  if (!summary) return null;
  const match = /^(\d+)\/(\d+);reinforcement=(\d+)$/.exec(summary.trim());
  if (!match) return null;
  return { completed: Number(match[1]), total: Number(match[2]), reinforcement: Number(match[3]) };
}

export function newEventId(): string {
  const cryptoApi = globalThis.crypto;
  if (!cryptoApi || typeof cryptoApi.getRandomValues !== 'function') {
    throw new Error('UUID unavailable');
  }
  const bytes = new Uint8Array(16);
  cryptoApi.getRandomValues(bytes);
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}
