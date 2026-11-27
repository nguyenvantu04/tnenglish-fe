import { Injectable, OnDestroy, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { Subscription } from 'rxjs';
import { VocabularyNextApi } from '../api/vocabulary-next.api';
import {
  CreateSessionBody,
  SessionViewDto,
  VocabularyApiError,
} from '../api/vocabulary-next.models';
import {
  PendingCommand,
  StudyEvent,
  StudyState,
  emptyStudyState,
  newEventId,
  reduceStudy,
  sameCreateBody,
} from './session-reducer';

@Injectable()
export class SessionStudyStore implements OnDestroy {
  private readonly api = inject(VocabularyNextApi);
  private readonly router = inject(Router);
  readonly state = signal<StudyState>(emptyStudyState());
  private generation = 0;
  private inflight: Subscription | null = null;

  bindUser(userId: string | null): void {
    const next = reduceStudy(this.state(), { type: 'bind-user', userId });
    if (next !== this.state()) {
      this.cancel();
      this.state.set(next);
    }
  }

  reset(): void {
    this.cancel();
    this.state.set(emptyStudyState());
  }

  ngOnDestroy(): void {
    this.reset();
  }

  create(body: CreateSessionBody, onCreated?: () => void): void {
    const current = this.state();
    if (current.phase === 'SUBMITTING') return;
    const reuse = sameCreateBody(current.createBody, body) && current.createKey;
    const key = reuse ? current.createKey! : newEventId();
    const next = reduceStudy(current, { type: 'create-start', key, body });
    if (next === current) return;
    const token = this.arm(next);
    this.track(
      this.api.createSession(body, key).subscribe({
        next: (view) => {
          if (!this.current(token)) return;
          // CREATE is acknowledged before navigating: never leave its owner SUBMITTING.
          // A new session must not be rejected by a previous session's binding.
          this.state.update((state) =>
            reduceStudy({ ...state, boundSessionId: null }, { type: 'ack', view }),
          );
          // Persist setup preferences before navigation destroys the dialog owner.
          onCreated?.();
          void this.router.navigate(['/vocab', 'sessions', view.sessionId]);
        },
        error: (error: VocabularyApiError) => this.onFail(error, token),
      }),
    );
  }

  open(sessionId: string): void {
    const token = this.arm(reduceStudy(this.state(), { type: 'open', sessionId }));
    this.track(
      this.api.getSession(sessionId).subscribe({
        next: (view) => this.onResume(view, token, sessionId),
        error: (error: VocabularyApiError) => this.onFail(error, token),
      }),
    );
  }

  reveal(): void {
    this.dispatch({ type: 'reveal', clientEventId: newEventId() });
  }
  check(text: string): void {
    this.dispatch({ type: 'check', clientEventId: newEventId(), text });
  }
  rate(rating: string): void {
    this.dispatch({ type: 'rate', clientEventId: newEventId(), rating });
  }
  complete(): void {
    this.dispatch({ type: 'complete', clientEventId: newEventId() });
  }
  abandon(): void {
    this.dispatch({ type: 'abandon', clientEventId: newEventId() });
  }

  retry(): void {
    const current = this.state();
    if (current.phase === 'SUBMITTING') return;
    if (current.pending && current.snapshot && current.phase !== 'CONFLICT') {
      const next = reduceStudy(current, { type: 'retry-pending' });
      if (next === current) return;
      const token = this.arm(next);
      this.send(current.snapshot.sessionId, current.pending, token, true);
      return;
    }
    if (current.createKey && current.createBody && current.phase !== 'CONFLICT') {
      this.create(current.createBody);
      return;
    }
    if (current.boundSessionId) {
      this.open(current.boundSessionId);
    }
  }

  reload(): void {
    const id = this.state().boundSessionId ?? this.state().snapshot?.sessionId;
    if (!id) return;
    this.open(id);
  }

  loginNext(): string {
    const id = this.state().boundSessionId ?? this.state().snapshot?.sessionId;
    return id ? `/vocab/sessions/${id}` : '/vocab';
  }

  private dispatch(
    event: Extract<StudyEvent, { type: 'check' | 'reveal' | 'rate' | 'complete' | 'abandon' }>,
  ): void {
    const before = this.state();
    const next = reduceStudy(before, event);
    if (next === before || !next.pending || !before.snapshot) return;
    const token = this.arm(next);
    this.send(before.snapshot.sessionId, next.pending, token, false);
  }

  private send(
    sessionId: string,
    pending: PendingCommand,
    token: number,
    reconcile: boolean,
  ): void {
    const request =
      pending.kind === 'REVEAL' || pending.kind === 'RATE' || pending.kind === 'CHECK'
        ? this.api.action(sessionId, {
            clientEventId: pending.clientEventId,
            occurrenceId: pending.occurrenceId ?? '',
            expectedSessionRevision: pending.expectedSessionRevision,
            expectedProgressRevision: pending.expectedProgressRevision,
            action: pending.kind,
            rating: pending.rating,
            text: pending.text,
          })
        : pending.kind === 'COMPLETE'
          ? this.api.complete(sessionId, {
              clientEventId: pending.clientEventId,
              expectedSessionRevision: pending.expectedSessionRevision,
            })
          : this.api.abandon(sessionId, {
              clientEventId: pending.clientEventId,
              expectedSessionRevision: pending.expectedSessionRevision,
            });
    this.track(
      request.subscribe({
        next: (view) => (reconcile ? this.reconcile(view, token) : this.onAck(view, token)),
        error: (error: VocabularyApiError) => this.onFail(error, token),
      }),
    );
  }

  private reconcile(receipt: SessionViewDto, token: number): void {
    if (!this.current(token)) return;
    this.track(
      this.api.getSession(receipt.sessionId).subscribe({
        next: (view) => this.onResume(view, token, receipt.sessionId),
        error: (error: VocabularyApiError) => this.onFail(error, token),
      }),
    );
  }

  private onAck(view: SessionViewDto, token: number): void {
    if (
      !this.current(token) ||
      (view.sessionId !== this.state().boundSessionId && this.state().boundSessionId)
    )
      return;
    this.state.update((current) => reduceStudy(current, { type: 'ack', view }));
  }

  private onResume(view: SessionViewDto, token: number, expectedId: string): void {
    if (!this.current(token) || view.sessionId !== expectedId) return;
    this.state.update((current) => reduceStudy(current, { type: 'resume', view }));
  }

  private onFail(error: VocabularyApiError, token: number): void {
    if (!this.current(token)) return;
    this.state.update((current) =>
      reduceStudy(current, { type: 'fail', status: error.status, domainCode: error.domainCode }),
    );
  }

  private arm(next: StudyState): number {
    this.cancel();
    this.generation += 1;
    this.state.set(next);
    return this.generation;
  }

  private current(token: number): boolean {
    return token === this.generation;
  }

  private track(subscription: Subscription): void {
    this.inflight = subscription;
  }

  private cancel(): void {
    this.inflight?.unsubscribe();
    this.inflight = null;
    this.generation += 1;
  }
}
