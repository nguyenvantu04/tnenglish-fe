import { describe, expect, it } from 'vitest';
import { SessionViewDto } from '../api/vocabulary-next.models';
import { emptyStudyState, parseCountSummary, reduceStudy } from './session-reducer';

describe('session reducer', () => {
  it('does not advance on error and retries the same event', () => {
    let state = reduceStudy(emptyStudyState(), { type: 'ack', view: view() });
    state = reduceStudy(state, { type: 'reveal', clientEventId: 'evt-1' });
    expect(state.phase).toBe('SUBMITTING');
    const pending = state.pending;
    state = reduceStudy(state, { type: 'fail', status: 503, domainCode: 'WRITES_DISABLED' });
    expect(state.phase).toBe('MAINTENANCE');
    expect(state.snapshot?.itemState).toBe('QUESTION');
    expect(state.pending).toEqual(pending);
    state = reduceStudy(state, { type: 'reveal', clientEventId: 'evt-2' });
    expect(state.pending?.clientEventId).toBe('evt-1');
  });

  it('blocks a second write while submitting and reloads conflict without a new event', () => {
    let state = reduceStudy(emptyStudyState(), {
      type: 'ack',
      view: view({ itemState: 'REVEALED' }),
    });
    state = reduceStudy(state, { type: 'rate', clientEventId: 'evt-rate', rating: 'GOOD' });
    const blocked = reduceStudy(state, {
      type: 'rate',
      clientEventId: 'evt-other',
      rating: 'EASY',
    });
    expect(blocked.pending?.clientEventId).toBe('evt-rate');
    state = reduceStudy(state, { type: 'fail', status: 409, domainCode: 'REVISION_CONFLICT' });
    expect(state.phase).toBe('CONFLICT');
    state = reduceStudy(state, {
      type: 'resume',
      view: view({ revision: 2, itemState: 'QUESTION' }),
    });
    expect(state.phase).toBe('QUESTION');
    expect(state.pending).toBeNull();
    expect(state.snapshot?.revision).toBe(2);
  });

  it('waits for an explicit complete ack and parses only a real count summary', () => {
    let state = reduceStudy(emptyStudyState(), {
      type: 'ack',
      view: view({ occurrenceId: null, itemState: null, summary: '1/1;reinforcement=1' }),
    });
    expect(state.phase).toBe('READY_TO_COMPLETE');
    state = reduceStudy(state, { type: 'complete', clientEventId: 'evt-done' });
    expect(state.phase).toBe('SUBMITTING');
    state = reduceStudy(state, {
      type: 'ack',
      view: view({ status: 'COMPLETED', occurrenceId: null, summary: '1/1;reinforcement=1' }),
    });
    expect(state.phase).toBe('COMPLETED');
    expect(parseCountSummary(state.snapshot?.summary ?? null)).toEqual({
      completed: 1,
      total: 1,
      reinforcement: 1,
    });
    expect(parseCountSummary('accuracy 100%')).toBeNull();
  });

  it('maps expiry and unauthorized without inventing a session', () => {
    const expired = reduceStudy(emptyStudyState(), {
      type: 'resume',
      view: view({ status: 'EXPIRED', prompt: 'secret', answer: 'secret' }),
    });
    expect(expired.phase).toBe('EXPIRED');
    const denied = reduceStudy(emptyStudyState(), {
      type: 'fail',
      status: 401,
      domainCode: 'AUTH_REQUIRED',
    });
    expect(denied.phase).toBe('UNAUTHORIZED');
    expect(denied.snapshot).toBeNull();
  });

  it('handles check action transitioning to submitting with text payload', () => {
    let state = reduceStudy(emptyStudyState(), { type: 'ack', view: view() });
    state = reduceStudy(state, { type: 'check', clientEventId: 'evt-check', text: 'apple' });
    expect(state.phase).toBe('SUBMITTING');
    expect(state.pending?.kind).toBe('CHECK');
    expect(state.pending?.text).toBe('apple');
  });
});

function view(overrides: Partial<SessionViewDto> = {}): SessionViewDto {
  return {
    sessionId: 'session-1',
    status: 'ACTIVE',
    revision: 1,
    intent: 'SRS',
    mode: 'REVERSE',
    source: 'WORD_SET',
    occurrenceId: 'occ-1',
    vocabularyId: 7,
    itemState: 'QUESTION',
    expectedProgressRevision: 0,
    prompt: 'meaning',
    ipa: 'ipa',
    answer: null,
    example: null,
    imageUrl: null,
    audioUrl: 'http://audio',
    ratingPreviews: [],
    uniqueTotal: 1,
    uniqueCompleted: 0,
    reinforcementCount: 0,
    againRequeued: false,
    againPolicy: 'PROVISIONAL_MAX_3_UNRESOLVED_PARITY',
    scheduleImpact: 'SRS',
    expiresAt: '2026-11-02T03:00:00Z',
    summary: '0/1;reinforcement=0',
    previewAsOf: null,
    asOf: '2026-11-01T03:00:00Z',
    itemMode: null,
    clozePrompt: null,
    checkOutcome: null,
    userAnswer: null,
    ...overrides,
  };
}
