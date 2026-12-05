import { DestroyRef, Injectable, computed, effect, inject, signal, untracked } from '@angular/core';
import { firstValueFrom, timeout } from 'rxjs';
import { HttpErrorResponse } from '@angular/common/http';
import { AuthService } from '../../../core/services/auth.service';
import { UserService } from '../../user/services/user-service';
import { WritingApi, writingError } from '../api/writing.api';
import {
  countWritingWords,
  DraftBody,
  RestartBody,
  WritingMutation,
  WritingOptions,
  WritingTask,
  WritingWork,
} from '../api/writing.models';
import { PendingWritingOperation, WritingRecovery } from './draft-recovery';
import { PlanAccessStore } from '../../premium/services/plan-access.store';

@Injectable()
export class WritingWorkspaceStore {
  private readonly api = inject(WritingApi);
  private readonly access = inject(PlanAccessStore);
  private readonly auth = inject(AuthService);
  private readonly users = inject(UserService);
  private readonly recovery = inject(WritingRecovery);
  private readonly destroy = inject(DestroyRef);
  readonly work = signal<WritingWork | null>(null);
  readonly task = signal<WritingTask | null>(null);
  readonly draft = signal('');
  readonly options = signal<WritingOptions | null>(null);
  readonly loading = signal(false);
  readonly busy = signal(false);
  readonly saving = signal(false);
  readonly error = signal('');
  readonly storageError = signal(false);
  readonly conflict = signal<WritingWork | null>(null);
  readonly recoveryText = signal<string | null>(null);
  readonly pending = signal<PendingWritingOperation | null>(null);
  readonly pollPaused = signal(false);
  readonly dirty = computed(() => !!this.work() && this.draft() !== this.work()!.draft);
  readonly count = computed(() => countWritingWords(this.draft()));
  readonly tooLong = computed(() => this.count() > 1000 || this.draft().length > 10000);
  readonly editing = computed(
    () =>
      this.work()?.mode === 'EDITING' && !this.work()?.blocked && this.work()?.lifecycle === 'OPEN',
  );
  readonly assessmentBusy = computed(() =>
    ['QUEUED', 'RUNNING'].includes(this.work()?.submissions.at(-1)?.evaluation?.state ?? ''),
  );
  private owner = '';
  private generation = 0;
  private dead = false;
  private revision = this.auth.authRevision();
  private saveTimer?: ReturnType<typeof setTimeout>;
  private pollTimer?: ReturnType<typeof setTimeout>;
  private savePromise: Promise<boolean> | null = null;
  private pollStarted = 0;
  private checking = false;
  private readonly visible = () => {
    if (document.visibilityState === 'visible') {
      this.pollStarted = Date.now();
      void this.check();
    }
  };
  private readonly online = () => {
    if (!this.pending() && !this.conflict() && !this.recoveryText()) void this.flush();
  };
  constructor() {
    effect(() => {
      const revision = this.auth.authRevision();
      if (revision === this.revision) return;
      untracked(() => {
        this.persistRecovery();
        this.revision = revision;
        this.generation++;
        this.work.set(null);
        this.task.set(null);
        this.draft.set('');
        this.busy.set(false);
        this.saving.set(false);
        this.pending.set(null);
        this.conflict.set(null);
        this.recoveryText.set(null);
        clearTimeout(this.saveTimer);
        clearTimeout(this.pollTimer);
      });
    });
    document.addEventListener('visibilitychange', this.visible);
    window.addEventListener('online', this.online);
    this.destroy.onDestroy(() => {
      this.persistRecovery();
      this.dead = true;
      this.generation++;
      clearTimeout(this.saveTimer);
      clearTimeout(this.pollTimer);
      document.removeEventListener('visibilitychange', this.visible);
      window.removeEventListener('online', this.online);
    });
  }
  private current(g: number) {
    return !this.dead && g === this.generation && this.revision === this.auth.authRevision();
  }
  async load(lessonId: string | null, workId: string | null) {
    const g = ++this.generation;
    clearTimeout(this.pollTimer);
    this.loading.set(true);
    this.error.set('');
    this.work.set(null);
    this.task.set(null);
    this.draft.set('');
    this.pending.set(null);
    this.conflict.set(null);
    this.recoveryText.set(null);
    try {
      const me = await firstValueFrom(this.users.getMe());
      if (!this.current(g) || !me.data) return;
      this.owner = me.data.id;
      this.recovery.identify(this.owner);
      const options = await firstValueFrom(this.api.options());
      if (!this.current(g)) return;
      this.options.set(options);
      if (workId) {
        const work = await firstValueFrom(this.api.work(workId));
        if (!this.current(g)) return;
        this.accept(work, true);
        const local = this.recovery.read(this.owner, work.id);
        if (local) {
          if (local.pending) {
            this.pending.set(local.pending);
            this.draft.set(local.text);
            this.error.set(
              local.pending.action === 'submit' ? 'WRITING_SUBMIT_UNKNOWN' : 'WRITING_SYNC_UNKNOWN',
            );
          } else if (local.text !== work.draft) {
            this.recoveryText.set(local.text);
          } else this.recovery.remove(this.owner, work.id);
        }
      } else if (lessonId) {
        const task = await firstValueFrom(this.api.lesson(lessonId));
        if (this.current(g)) this.task.set(task);
      }
    } catch (e) {
      if (this.current(g)) this.error.set(writingError(e));
    } finally {
      if (this.current(g)) this.loading.set(false);
    }
  }
  private accept(work: WritingWork, replaceDraft = false) {
    const previous = this.work();
    if (previous?.id === work.id && previous.revision > work.revision) return;
    this.work.set(work);
    if (replaceDraft) this.draft.set(work.draft);
    if (work.blocked) {
      this.error.set('WRITING_CONTENT_BLOCKED');
      this.recoveryText.set(null);
    }
    this.pollStarted ||= Date.now();
    this.schedulePoll();
  }
  input(text: string) {
    if (!this.editing() || this.busy() || (this.pending() && this.pending()?.action !== 'save'))
      return;
    this.draft.set(text.replace(/\r\n?/g, '\n'));
    this.error.set('');
    this.persistRecovery();
    clearTimeout(this.saveTimer);
    if (this.tooLong()) {
      this.error.set('WRITING_TEXT_TOO_LONG');
      return;
    }
    if (!this.pending() && !this.conflict() && this.recoveryText() === null)
      this.saveTimer = setTimeout(() => void this.flush(), 900);
  }
  private persistRecovery() {
    const work = this.work();
    if (!work || !this.owner) return;
    if (this.recoveryText() !== null) return; // Keep the unresolved recovery across navigation/reload.
    if (!this.dirty() && !this.pending()) {
      this.recovery.remove(this.owner, work.id);
      return;
    }
    if (this.draft().length > 50000) {
      this.storageError.set(true);
      return;
    }
    this.storageError.set(
      !this.recovery.write({
        version: 1,
        owner: this.owner,
        workId: work.id,
        revision: work.revision,
        text: this.draft(),
        at: new Date().toISOString(),
        pending: this.pending(),
      }),
    );
  }
  async start(): Promise<string | null> {
    const task = this.task();
    if (!task || this.busy()) return null;
    if (task.activeWorkId) return task.activeWorkId;
    const g = this.generation;
    this.busy.set(true);
    try {
      const work = await firstValueFrom(
        this.api.start(task, crypto.randomUUID()).pipe(timeout(15000)),
      );
      if (!this.current(g)) return null;
      this.accept(work, true);
      return work.id;
    } catch (e) {
      if (this.current(g)) this.error.set(writingError(e));
      return null;
    } finally {
      if (this.current(g)) this.busy.set(false);
    }
  }
  async flush(): Promise<boolean> {
    clearTimeout(this.saveTimer);
    if (this.savePromise) {
      await this.savePromise;
      if (this.dirty() && !this.pending() && !this.conflict()) return this.flush();
      return !this.dirty();
    }
    const work = this.work();
    if (!work || !this.dirty()) return true;
    if (
      !this.editing() ||
      this.tooLong() ||
      this.pending() ||
      this.conflict() ||
      this.recoveryText() !== null
    )
      return false;
    const g = this.generation,
      text = this.draft();
    const operation: PendingWritingOperation = {
      action: 'save',
      key: crypto.randomUUID(),
      body: { expectedRevision: work.revision, text, policyVersion: null },
    };
    this.pending.set(operation);
    this.persistRecovery();
    this.saving.set(true);
    const request = this.performSave(work.id, operation, text, g);
    this.savePromise = request;
    try {
      return await request;
    } finally {
      this.savePromise = null;
      if (this.current(g)) this.saving.set(false);
    }
  }
  private async performSave(
    id: string,
    operation: PendingWritingOperation,
    text: string,
    g: number,
  ) {
    try {
      const work = await firstValueFrom(
        this.api.save(id, operation.body as DraftBody, operation.key).pipe(timeout(15000)),
      );
      if (!this.current(g)) return false;
      this.pending.set(null);
      this.accept(work);
      this.error.set('');
      this.persistRecovery();
      if (this.draft() !== text && this.dirty())
        this.saveTimer = setTimeout(() => void this.flush(), 100);
      return !this.dirty();
    } catch (e) {
      await this.failed(e, g);
      return false;
    }
  }
  private async failed(e: unknown, g: number) {
    if (!this.current(g)) return;
    const code = writingError(e);
    this.error.set(code);
    this.busy.set(false);
    if (
      e instanceof HttpErrorResponse &&
      e.status >= 400 &&
      e.status < 500 &&
      ![408, 429].includes(e.status)
    ) {
      this.pending.set(null);
      if (e.status === 409) {
        const id = this.work()?.id;
        if (id)
          try {
            const server = await firstValueFrom(this.api.work(id));
            if (this.current(g)) this.conflict.set(server);
          } catch {
            /* Keep local essay. */
          }
      }
    } else if (
      e instanceof HttpErrorResponse &&
      [429, 503].includes(e.status) &&
      code !== 'WRITING_STORAGE_UNAVAILABLE'
    )
      this.pending.set(null);
    else
      this.error.set(
        this.pending()?.action === 'submit' ? 'WRITING_SUBMIT_UNKNOWN' : 'WRITING_SYNC_UNKNOWN',
      );
    this.persistRecovery();
  }
  async submit() {
    if (
      this.busy() ||
      this.pending() ||
      !this.options()?.gradingAvailable ||
      !this.editing() ||
      this.tooLong()
    )
      return;
    if (!(await this.flush())) return;
    const work = this.work();
    if (!work) return;
    const operation: PendingWritingOperation = {
      action: 'submit',
      key: crypto.randomUUID(),
      body: {
        expectedRevision: work.revision,
        text: this.draft(),
        policyVersion: this.options()!.policyVersion,
      },
    };
    this.pending.set(operation);
    this.persistRecovery();
    await this.replay();
  }
  async restart() {
    if (
      this.busy() ||
      this.pending() ||
      this.assessmentBusy() ||
      this.work()?.lifecycle !== 'OPEN' ||
      !(await this.flush())
    )
      return;
    const g = this.generation,
      work = this.work()!;
    this.busy.set(true);
    try {
      const task = await firstValueFrom(this.api.lesson(work.lessonId).pipe(timeout(15000)));
      if (!this.current(g)) return;
      this.pending.set({
        action: 'restart',
        key: crypto.randomUUID(),
        body: {
          expectedWorkId: work.id,
          expectedRevision: work.revision,
          expectedPublishedVersionId: task.versionId,
        },
      });
      this.persistRecovery();
    } catch (error) {
      if (this.current(g)) this.error.set(writingError(error));
    } finally {
      if (this.current(g)) this.busy.set(false);
    }
    if (this.current(g) && this.pending()?.action === 'restart') await this.replay();
  }
  async revise() {
    const work = this.work();
    if (!work || this.busy() || this.pending() || this.assessmentBusy()) return;
    if (work.mode === 'EDITING') return;
    this.pending.set({
      action: 'revise',
      key: crypto.randomUUID(),
      body: { expectedRevision: work.revision, sourceSubmissionId: work.submissions.at(-1)?.id },
    });
    this.persistRecovery();
    await this.replay();
  }
  async retry() {
    const work = this.work(),
      latest = work?.submissions.at(-1);
    if (!work || !latest || this.busy() || this.pending() || latest.evaluation?.state !== 'FAILED')
      return;
    this.pending.set({
      action: 'retry',
      key: crypto.randomUUID(),
      submissionId: latest.id,
      body: { expectedRevision: work.revision, expectedEvaluationId: latest.evaluation.id },
    });
    this.persistRecovery();
    await this.replay();
  }
  async replay() {
    const operation = this.pending(),
      work = this.work();
    if (!operation || !work || this.busy() || this.saving()) return;
    const g = this.generation;
    this.busy.set(true);
    try {
      let request;
      switch (operation.action) {
        case 'save':
          request = this.api.save(work.id, operation.body as DraftBody, operation.key);
          break;
        case 'submit':
          request = this.api.submit(work.id, operation.body as DraftBody, operation.key);
          break;
        case 'revise':
          request = this.api.revise(work.id, operation.body as WritingMutation, operation.key);
          break;
        case 'retry':
          request = this.api.retry(
            work.id,
            operation.submissionId!,
            operation.body as WritingMutation,
            operation.key,
          );
          break;
        case 'restart':
          request = this.api.restart(work.lessonId, operation.body as RestartBody, operation.key);
          break;
      }
      const updated = await firstValueFrom(request.pipe(timeout(15000)));
      if (!this.current(g)) return;
      this.pending.set(null);
      if (operation.action === 'restart') this.recovery.remove(this.owner, work.id);
      this.accept(updated, operation.action !== 'save');
      this.error.set('');
      this.pollStarted = Date.now();
      this.persistRecovery();
      if (operation.action === 'submit' || operation.action === 'retry') {
        try {
          const options = await firstValueFrom(this.api.options());
          if (this.current(g)) this.options.set(options);
        } catch {
          /* Mutation already acknowledged; never replay it for an options refresh. */
        }
      }
    } catch (e) {
      await this.failed(e, g);
    } finally {
      if (this.current(g)) {
        this.busy.set(false);
        if (operation.action === 'submit' || operation.action === 'retry')
          this.access.refreshUsage();
      }
    }
  }
  resolveConflict(keepLocal: boolean) {
    const server = this.conflict();
    if (!server) return;
    const text = this.draft();
    this.pending.set(null);
    this.conflict.set(null);
    this.accept(server, true);
    if (keepLocal && this.editing()) this.input(text);
    else if (keepLocal && text !== server.draft) this.recoveryText.set(text);
    this.error.set('');
    this.persistRecovery();
  }
  resolveRecovery(keepLocal: boolean) {
    const text = this.recoveryText();
    this.recoveryText.set(null);
    if (keepLocal && text !== null && this.editing()) this.input(text);
    else if (!keepLocal) this.persistRecovery();
    else this.recoveryText.set(text); // A read-only submission must not silently discard the local copy.
  }
  private schedulePoll() {
    clearTimeout(this.pollTimer);
    if (!this.assessmentBusy() || document.visibilityState !== 'visible') return;
    if (Date.now() - this.pollStarted > 90000) {
      this.pollPaused.set(true);
      return;
    }
    this.pollPaused.set(false);
    this.pollTimer = setTimeout(
      () => void this.check(false),
      Date.now() - this.pollStarted < 15000 ? 2200 : 6000,
    );
  }
  async check(reset = true) {
    const id = this.work()?.id,
      g = this.generation;
    if (!id || this.checking || this.busy() || this.saving() || this.pending()) return;
    this.checking = true;
    if (reset) this.pollStarted = Date.now();
    try {
      const work = await firstValueFrom(this.api.work(id).pipe(timeout(15000)));
      if (this.current(g)) {
        this.accept(work, !this.dirty());
      }
    } catch (e) {
      if (this.current(g)) {
        this.error.set(writingError(e));
        this.pollPaused.set(true);
      }
    } finally {
      this.checking = false;
    }
  }
  async canLeave() {
    await this.flush();
    return !this.dirty() && !this.pending() && this.recoveryText() === null;
  }
}
