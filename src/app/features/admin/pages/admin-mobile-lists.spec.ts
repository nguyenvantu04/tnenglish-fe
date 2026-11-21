import { TestBed } from '@angular/core/testing';
import { provideTransloco, TranslocoLoader } from '@jsverse/transloco';
import { EMPTY, of } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';
import { AdminUsersPageComponent } from './admin-users-page/admin-users-page';
import { AdminDictationPageComponent } from './admin-dictation-page/admin-dictation-page';
import { AdminUserService } from '../services/admin-user.service';
import { AdminDictationService } from '../services/admin-dictation.service';
import { AdminCategoryService } from '../services/admin-category.service';
import { AdminUserResponse } from '../dto/admin-user.dto';
import { AdminDictationLessonResponse } from '../dto/admin-dictation.dto';
import { ToastService } from '../../../shared/services/toast.service';
import { VideoNotificationWebSocketService } from '../../../core/services/video-notification-websocket.service';

class Loader implements TranslocoLoader { getTranslation() { return of({}); } }
const translations = () => provideTransloco({ config: { availableLangs: ['en'], defaultLang: 'en', prodMode: true }, loader: Loader });
const user: AdminUserResponse = { id: '1', email: 'learner@example.test', userName: 'Learner', avatarUrl: null, level: 'A1', dailyGoalMinutes: 15, role: 'USER', plan: 'FREE', premiumStartedAt: null, premiumExpiresAt: null, premiumActive: false, oauthProvider: 'LOCAL', emailVerified: true, lastLoginAt: null, createdAt: '2026-11-01', updatedAt: null, deactivatedAt: null };
const lesson: AdminDictationLessonResponse = { id: 44, title: 'Listening lesson', description: null, youtubeUrl: 'https://youtube.com/watch?v=test', audioUrl: null, thumbnailUrl: null, level: 'A1', status: 'PUBLISHED', sentenceCount: 13, sentences: [], createdAt: '2026-11-01', updatedAt: '2026-11-01' };
const page = (items: unknown[]) => ({ data: { items, page: 0, size: 20, totalPages: 1, totalElements: items.length, hasNext: false, hasPrevious: false } });

function mobileList(host: HTMLElement): HTMLUListElement {
  return [...host.querySelectorAll('ul')].find((list) => list.classList.contains('sm:hidden'))!;
}

describe('Direct-action mobile admin lists', () => {
  it('keeps user actions visible as text and routes them through existing guarded handlers', async () => {
    const updateRole = vi.fn(); const deactivate = vi.fn();
    await TestBed.configureTestingModule({ imports: [AdminUsersPageComponent], providers: [translations(),
      { provide: AdminUserService, useValue: { getAll: () => of(page([user])), updateRole, deactivate } },
      { provide: ToastService, useValue: { success: vi.fn(), error: vi.fn() } },
    ] }).compileComponents();
    const fixture = TestBed.createComponent(AdminUsersPageComponent);
    fixture.detectChanges(); await fixture.whenStable(); fixture.detectChanges();
    const list = mobileList(fixture.nativeElement);
    expect(list.textContent).toContain('Learner');
    const buttons = [...list.querySelectorAll('button')];
    expect(buttons.map((button) => button.textContent?.trim())).toEqual(['admin.users.managePremiumShort', 'admin.users.roleChangeConfirm', 'admin.common.deactivate']);
    buttons[0].click();
    expect(fixture.componentInstance.premiumUser()?.id).toBe('1');
    fixture.componentInstance.closePremiumModal();
    buttons[1].click();
    expect(fixture.componentInstance.confirmOpen()).toBe(true);
    expect(updateRole).not.toHaveBeenCalled(); expect(deactivate).not.toHaveBeenCalled();
    fixture.componentInstance.actionBusy.set(true); fixture.detectChanges();
    expect(buttons.every((button) => button.disabled)).toBe(true);
  });

  it('keeps lesson detail, topic and status actions available without performing a mutation on browse', async () => {
    const getById = vi.fn(() => of({ data: lesson })); const updateStatus = vi.fn(); const deleteLesson = vi.fn();
    await TestBed.configureTestingModule({ imports: [AdminDictationPageComponent], providers: [translations(),
      { provide: AdminDictationService, useValue: { getAll: () => of(page([lesson])), getById, updateStatus, delete: deleteLesson } },
      { provide: AdminCategoryService, useValue: {} },
      { provide: ToastService, useValue: { success: vi.fn(), error: vi.fn() } },
      { provide: VideoNotificationWebSocketService, useValue: { connect: vi.fn(), disconnect: vi.fn(), notifications$: EMPTY } },
    ] }).compileComponents();
    const fixture = TestBed.createComponent(AdminDictationPageComponent);
    fixture.detectChanges(); await fixture.whenStable(); fixture.detectChanges();
    const list = mobileList(fixture.nativeElement);
    expect(list.textContent).toContain('Listening lesson');
    const buttons = [...list.querySelectorAll('button')];
    expect(buttons.map((button) => button.textContent?.trim())).toEqual(['admin.dictation.viewDetail', 'adminTopics.assignTitle', 'admin.dictation.unpublish', 'admin.common.delete']);
    buttons[0].click(); expect(getById).toHaveBeenCalledWith(44);
    buttons[1].click(); expect(fixture.componentInstance.topicTarget()?.id).toBe(44);
    buttons[3].click(); expect(fixture.componentInstance.deleteTarget()?.id).toBe(44);
    expect(updateStatus).not.toHaveBeenCalled(); expect(deleteLesson).not.toHaveBeenCalled();
  });
});
