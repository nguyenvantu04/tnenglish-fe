import { DestroyRef, Injectable, computed, effect, inject, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { AuthService } from '../../../core/services/auth.service';
import { ReadingApi, readingError, readingWriteNeedsReplay } from '../api/reading.api';
import { Attempt, ReadingAnswer, emptyAnswer, isAnswered } from '../api/reading.models';

interface PendingWrite {
  kind: 'save' | 'submit';
  key: string;
  revision: number;
  answers: ReadingAnswer[];
  stamp: number;
}
@Injectable()
export class ReadingAttemptStore {
  private readonly api = inject(ReadingApi);
  private readonly auth = inject(AuthService);
  readonly attempt = signal<Attempt | null>(null);
  readonly answers = signal<ReadingAnswer[]>([]);
  readonly loading = signal(false);
  readonly busy = signal(false);
  readonly submitting = signal(false);
  readonly pendingSubmission = signal(false);
  readonly error = signal('');
  readonly conflict = signal<Attempt | null>(null);
  readonly dirty = signal(false);
  readonly answered = computed(() => this.answers().filter(isAnswered).length);
  readonly total = computed(() => this.answers().length);
  readonly saved = computed(
    () => !!this.attempt() && !this.dirty() && !this.busy() && !this.error(),
  );
  private generation = 0;
  private stamp = 0;
  private pending: PendingWrite | null = null;
  private flight: Promise<void> | null = null;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private revision = this.auth.authRevision();
  constructor() {
    effect(() => {
      const revision = this.auth.authRevision();
      if (revision !== this.revision) {
        this.revision = revision;
        this.reset();
      }
    });
    inject(DestroyRef).onDestroy(() => {
      clearTimeout(this.timer);
      this.generation++;
    });
  }
  private reset() {
    this.generation++;
    clearTimeout(this.timer);
    this.pending = null;
    this.flight = null;
    this.attempt.set(null);
    this.answers.set([]);
    this.dirty.set(false);
    this.loading.set(false);
    this.busy.set(false);
    this.submitting.set(false);
    this.pendingSubmission.set(false);
    this.error.set('');
    this.conflict.set(null);
  }
  async load(id: string) {
    this.reset();
    this.loading.set(true);
    const generation = this.generation;
    try {
      const attempt = await firstValueFrom(this.api.attempt(id));
      if (generation !== this.generation) return;
      this.accept(attempt, true);
    } catch (e) {
      if (generation === this.generation) this.error.set(readingError(e));
    } finally {
      if (generation === this.generation) this.loading.set(false);
    }
  }
  private accept(attempt: Attempt, replace: boolean) {
    this.attempt.set(attempt);
    if (replace) {
      const saved = new Map(attempt.answers.map((a) => [a.slotId, a]));
      this.answers.set(
        attempt.content.groups.flatMap((g) =>
          g.slots.map((s) => saved.get(s.id) ?? emptyAnswer(s.id, g.type)),
        ),
      );
      this.dirty.set(false);
    }
  }
  change(answer: ReadingAnswer, immediate = false) {
    if (this.attempt()?.status !== 'IN_PROGRESS' || this.submitting() || this.pendingSubmission())
      return;
    this.answers.update((list) => list.map((a) => (a.slotId === answer.slotId ? answer : a)));
    this.stamp++;
    this.dirty.set(true);
    if (!this.conflict() && !this.error()) {
      clearTimeout(this.timer);
      this.timer = setTimeout(() => void this.flush(), immediate ? 0 : 600);
    }
  }
  async flush(): Promise<boolean> {
    clearTimeout(this.timer);
    if (this.conflict()) return false;
    if (this.flight) {
      await this.flight;
      return !this.dirty() && !this.error();
    }
    const attempt = this.attempt();
    if (!attempt || attempt.status !== 'IN_PROGRESS') return !this.dirty();
    if (!this.dirty() && !this.pending) return true;
    const generation = this.generation;
    this.flight = this.performSave(generation).finally(() => {
      if (generation === this.generation) this.flight = null;
    });
    await this.flight;
    return !this.dirty() && !this.error();
  }
  private async performSave(generation: number): Promise<void> {
    this.busy.set(true);
    this.error.set('');
    try {
      while (generation === this.generation && (this.dirty() || this.pending)) {
        const attempt = this.attempt();
        if (!attempt || attempt.status !== 'IN_PROGRESS') return;
        if (!this.pending)
          this.pending = {
            kind: 'save',
            key: crypto.randomUUID(),
            revision: attempt.attemptRevision,
            answers: structuredClone(this.answers()),
            stamp: this.stamp,
          };
        const pending = this.pending;
        const response = await firstValueFrom(
          pending.kind === 'submit'
            ? this.api.submit(attempt.id, pending.revision, pending.answers, pending.key)
            : this.api.save(attempt.id, pending.revision, pending.answers, pending.key),
        );
        if (generation !== this.generation) return;
        this.pending = null;
        this.pendingSubmission.set(false);
        this.accept(response, pending.stamp === this.stamp);
        this.dirty.set(pending.stamp !== this.stamp);
        if (response.status !== 'IN_PROGRESS') {
          this.accept(response, true);
          return;
        }
      }
    } catch (e) {
      if (generation !== this.generation) return;
      const code = readingError(e);
      this.error.set(code);
      if (!readingWriteNeedsReplay(e)) {
        this.pending = null;
        this.pendingSubmission.set(false);
      }
      if (code === 'READING_REVISION_CONFLICT' || code === 'READING_ATTEMPT_CLOSED') {
        const attempt = this.attempt();
        if (attempt) {
          try {
            const current = await firstValueFrom(this.api.attempt(attempt.id));
            if (generation !== this.generation) return;
            this.pending = null;
            this.pendingSubmission.set(false);
            if (current.status === 'SUBMITTED') {
              this.accept(current, true);
              this.error.set('');
            } else this.conflict.set(current);
          } catch (reconcileError) {
            if (generation === this.generation) this.error.set(readingError(reconcileError));
          }
        }
      }
      if (code === 'READING_CONTENT_BLOCKED') {
        this.attempt.set(null);
        this.answers.set([]);
        this.dirty.set(false);
        this.pending = null;
        this.pendingSubmission.set(false);
      }
    } finally {
      if (generation === this.generation) this.busy.set(false);
    }
  }
  async submit(): Promise<boolean> {
    if (this.submitting() || this.conflict()) return false;
    this.submitting.set(true);
    const generation = this.generation;
    try {
      if (!(await this.flush()) || generation !== this.generation) return false;
      const attempt = this.attempt();
      if (!attempt) return false;
      if (attempt.status === 'SUBMITTED') return true;
      this.pendingSubmission.set(true);
      this.pending = {
        kind: 'submit',
        key: crypto.randomUUID(),
        revision: attempt.attemptRevision,
        answers: structuredClone(this.answers()),
        stamp: this.stamp,
      };
      await this.flush();
      return generation === this.generation && this.attempt()?.status === 'SUBMITTED';
    } finally {
      if (generation === this.generation) this.submitting.set(false);
    }
  }
  useServer() {
    const current = this.conflict();
    if (!current) return;
    this.pending = null;
    this.pendingSubmission.set(false);
    this.accept(current, true);
    this.conflict.set(null);
    this.error.set('');
  }
  async applyLocal() {
    const current = this.conflict();
    if (!current || current.status !== 'IN_PROGRESS') return;
    this.attempt.set(current);
    this.pending = null;
    this.pendingSubmission.set(false);
    this.conflict.set(null);
    this.error.set('');
    this.dirty.set(true);
    this.stamp++;
    await this.flush();
  }
}
