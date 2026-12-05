import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { HttpErrorResponse } from '@angular/common/http';
import { ActivatedRoute, provideRouter, Router } from '@angular/router';
import { provideTransloco, TranslocoLoader } from '@jsverse/transloco';
import { of, throwError } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';
import { AuthService } from '../../../core/services/auth.service';
import { PlanAccessStore } from '../services/plan-access.store';
import { SpeakingDetailPage } from '../../speaking/pages/speaking-detail-page';
import { SpeakingApi } from '../../speaking/speaking.api';
import { SpeakingDeviceVoices } from '../../speaking/audio/speaking-device-voices';
import { LearnerNavigation } from '../../../shared/components/learner-header/learner-header';
import { ReadingAiExplanation } from '../../reading/components/reading-ai-explanation';
import { ReadingApi } from '../../reading/api/reading.api';
import { ContextReadingDialog } from '../../vocab-next/components/context-reading-dialog/context-reading-dialog';
import { ContextReadingApi } from '../../vocab-next/api/context-reading.api';
import { StudyIdentity } from '../../vocab-next/auth/study-identity';
import { WritingWorkspaceStore } from '../../writing/state/writing-workspace.store';
import { WritingApi } from '../../writing/api/writing.api';
import { WritingRecovery } from '../../writing/state/draft-recovery';
import { WritingWork } from '../../writing/api/writing.models';
import { UserService } from '../../user/services/user-service';

class Loader implements TranslocoLoader {
  getTranslation() {
    return of({});
  }
}
const translation = () =>
  provideTransloco({
    config: { availableLangs: ['en'], defaultLang: 'en', prodMode: true },
    loader: Loader,
  });

describe('Usage refresh at the consuming API boundary', () => {
  it('refreshes Speaking usage before navigation even when creation completes synchronously', async () => {
    const refreshUsage = vi.fn();
    TestBed.configureTestingModule({
      imports: [SpeakingDetailPage],
      providers: [
        provideRouter([]),
        LearnerNavigation,
        translation(),
        { provide: PlanAccessStore, useValue: { refreshUsage } },
        {
          provide: ActivatedRoute,
          useValue: { snapshot: { paramMap: { get: () => 'scenario' } } },
        },
        { provide: SpeakingDeviceVoices, useValue: { pinSession: vi.fn() } },
        {
          provide: SpeakingApi,
          useValue: {
            options: () => of({ newSessionsEnabled: true }),
            scenario: () => of({ id: 'scenario' }),
            history: () => of({ items: [] }),
            create: () => of({ id: 'mock-session' }),
          },
        },
      ],
    }).overrideComponent(SpeakingDetailPage, { set: { template: '', imports: [] } });
    const component = TestBed.createComponent(SpeakingDetailPage).componentInstance;
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockImplementation(async () => {
      expect(refreshUsage).toHaveBeenCalledTimes(1);
      return true;
    });
    component.create();
    expect(navigate).toHaveBeenCalledWith(['/home/speaking/sessions', 'mock-session']);
    expect(component.busy()).toBe(false);
  });

  it('refreshes Reading usage after success and after a rejected request without repeating it', () => {
    const refreshUsage = vi.fn();
    const explain = vi.fn(() =>
      of({
        status: 'READY',
        language: 'en',
        why: 'Why',
        reasoning: 'Reason',
        tip: 'Tip',
        evidence: [],
      }),
    );
    TestBed.configureTestingModule({
      imports: [ReadingAiExplanation],
      providers: [
        translation(),
        { provide: PlanAccessStore, useValue: { refreshUsage } },
        { provide: ReadingApi, useValue: { explain } },
      ],
    }).overrideComponent(ReadingAiExplanation, { set: { template: '', imports: [] } });
    const fixture = TestBed.createComponent(ReadingAiExplanation);
    fixture.componentRef.setInput('attemptId', 'attempt');
    fixture.componentRef.setInput('slotId', 'one');
    fixture.detectChanges();
    fixture.componentInstance.request();
    expect(refreshUsage).toHaveBeenCalledTimes(1);
    fixture.componentRef.setInput('slotId', 'two');
    fixture.detectChanges();
    explain.mockReturnValue(throwError(() => ({ status: 429 })));
    fixture.componentInstance.request();
    expect(refreshUsage).toHaveBeenCalledTimes(2);
    expect(explain).toHaveBeenCalledTimes(2);
    expect(fixture.componentInstance.entry()?.state).toBe('error');
  });

  it('refreshes Context Reading after queue acceptance and a failed creation, not on every render', () => {
    const refreshUsage = vi.fn();
    const create = vi.fn(() => of({ id: 'mock-job', status: 'QUEUED', failureCode: null }));
    TestBed.configureTestingModule({
      imports: [ContextReadingDialog],
      providers: [
        translation(),
        { provide: PlanAccessStore, useValue: { refreshUsage } },
        { provide: StudyIdentity, useValue: { userId: signal('mock-user') } },
        { provide: ContextReadingApi, useValue: { create } },
      ],
    }).overrideComponent(ContextReadingDialog, { set: { template: '', imports: [] } });
    const fixture = TestBed.createComponent(ContextReadingDialog);
    fixture.componentRef.setInput('unit', { id: 1, wordCount: 6 });
    fixture.detectChanges();
    fixture.componentInstance.generate();
    fixture.detectChanges();
    expect(refreshUsage).toHaveBeenCalledTimes(1);
    create.mockReturnValue(
      throwError(() => ({ status: 429, domainCode: 'CONTEXT_READING_LIMIT' })),
    );
    fixture.componentInstance.generate();
    fixture.detectChanges();
    expect(refreshUsage).toHaveBeenCalledTimes(2);
    expect(create).toHaveBeenCalledTimes(2);
    expect(fixture.componentInstance.errorKey()).toBe('limit');
  });

  async function writing(failed = false) {
    const refreshUsage = vi.fn();
    const work: WritingWork = {
      id: 'mock-work',
      lessonId: 'lesson',
      versionId: 'version',
      versionNumber: 1,
      lifecycle: 'OPEN',
      mode: 'EDITING',
      activeEditRef: 'edit',
      revision: 1,
      draft: 'Keep this original essay and its content.',
      updatedAt: '2030-01-01T00:00:00Z',
      blocked: false,
      newVersion: false,
      document: null,
      submissions: [],
    };
    const submit = vi.fn(() =>
      failed
        ? throwError(() => new HttpErrorResponse({ status: 429 }))
        : of({ ...work, mode: 'REVIEW', revision: 2 }),
    );
    TestBed.configureTestingModule({
      providers: [
        WritingWorkspaceStore,
        { provide: AuthService, useValue: { authRevision: signal(0) } },
        { provide: PlanAccessStore, useValue: { refreshUsage } },
        { provide: UserService, useValue: {} },
        { provide: WritingRecovery, useValue: { write: () => true, remove: vi.fn() } },
        {
          provide: WritingApi,
          useValue: {
            submit,
            options: () => of({ gradingAvailable: true, policyVersion: 'policy' }),
          },
        },
      ],
    });
    const store = TestBed.inject(WritingWorkspaceStore);
    TestBed.tick();
    store.work.set(work);
    store.draft.set(work.draft);
    store.pending.set({
      action: 'submit',
      key: 'mock-idempotency-key',
      body: { expectedRevision: 1, text: work.draft, policyVersion: 'policy' },
    });
    await store.replay();
    return { store, refreshUsage, submit, work };
  }
  it('refreshes Writing usage after submission even after the editor has become a review', async () => {
    const { store, refreshUsage, submit } = await writing();
    expect(store.work()?.mode).toBe('REVIEW');
    expect(refreshUsage).toHaveBeenCalledTimes(1);
    expect(submit).toHaveBeenCalledTimes(1);
  });
  it('retains the Writing draft and refreshes read-only usage after a rejected submission', async () => {
    const { store, refreshUsage, submit, work } = await writing(true);
    expect(store.draft()).toBe(work.draft);
    expect(store.work()?.mode).toBe('EDITING');
    expect(refreshUsage).toHaveBeenCalledTimes(1);
    expect(submit).toHaveBeenCalledTimes(1);
  });
});
