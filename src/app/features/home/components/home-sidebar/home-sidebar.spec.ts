import { TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { provideRouter } from '@angular/router';
import { provideTransloco, TranslocoLoader } from '@jsverse/transloco';
import { of } from 'rxjs';
import { describe, expect, it } from 'vitest';
import { UserService } from '../../../user/services/user-service';
import { AuthService } from '../../../../core/services/auth.service';
import { HomeSidebarComponent } from './home-sidebar';
import { PlanAccessStore } from '../../../premium/services/plan-access.store';
import { WordlistStore } from '../../../wordlist/services/wordlist-store';

class Loader implements TranslocoLoader {
  getTranslation() {
    return of({
      sidebar: {
        games: 'Trò chơi',
        practiceVocab: 'Luyện từ vựng',
        navigation: 'Điều hướng chính',
        expand: 'Mở',
        collapse: 'Thu',
        closeMenu: 'Đóng',
      },
      home: { free: 'Miễn phí' },
      userMenu: { profile: 'Hồ sơ' },
    });
  }
}

describe('HomeSidebarComponent games nav', () => {
  it('keeps game navigation and updates Premium badge from effective entitlements rather than a cached profile', async () => {
    const membership = signal('premium');
    Object.defineProperty(window, 'matchMedia', {
      writable: true,
      value: (query: string) => ({
        matches: true,
        media: query,
        addEventListener: () => undefined,
        removeEventListener: () => undefined,
      }),
    });
    await TestBed.configureTestingModule({
      imports: [HomeSidebarComponent],
      providers: [
        provideRouter([]),
        {
          provide: UserService,
          useValue: {
            getMe: () =>
              of({ data: { id: 'test-user', userName: 'Learner', premiumActive: true } }),
            profileUpdates$: of(),
          },
        },
        {
          provide: AuthService,
          useValue: {
            logout: () => of(null),
            authRevision: signal(0),
            isAuthenticated: signal(true),
          },
        },
        {
          provide: PlanAccessStore,
          useValue: { ensure: () => {}, isPremium: () => membership() === 'premium', membership },
        },
        { provide: WordlistStore, useValue: { learningCount: signal(0) } },
        provideTransloco({
          config: { availableLangs: ['vi', 'en'], defaultLang: 'vi', prodMode: true },
          loader: Loader,
        }),
      ],
    }).compileComponents();

    const fixture = TestBed.createComponent(HomeSidebarComponent);
    const games = fixture.componentInstance.groups
      .flatMap((group) => group.items)
      .find((item) => item.labelKey === 'sidebar.games');
    expect(games).toMatchObject({ icon: 'gamepad', route: '/vocab/games' });

    fixture.componentInstance.active.set('/vocab/games');
    expect(fixture.componentInstance.isActive('/vocab/games')).toBe(true);
    expect(fixture.componentInstance.isActive('/vocab')).toBe(false);

    fixture.componentInstance.active.set('/vocab/travel/games?game=QUIZ');
    expect(fixture.componentInstance.isActive('/vocab/games')).toBe(true);
    expect(fixture.componentInstance.isActive('/vocab')).toBe(false);

    fixture.componentInstance.active.set('/vocab/travel/12/games');
    expect(fixture.componentInstance.isActive('/vocab/games')).toBe(true);
    expect(fixture.componentInstance.isActive('/vocab')).toBe(false);

    fixture.componentInstance.active.set('/vocab/travel');
    expect(fixture.componentInstance.isActive('/vocab/games')).toBe(false);
    expect(fixture.componentInstance.isActive('/vocab')).toBe(true);

    fixture.detectChanges();
    const text = fixture.nativeElement.textContent as string;
    expect(text).toContain('Trò chơi');
    expect(fixture.componentInstance.isPremiumActive()).toBe(true);
    membership.set('expired');
    fixture.detectChanges();
    expect(fixture.componentInstance.user()?.premiumActive).toBe(true);
    expect(fixture.componentInstance.isPremiumActive()).toBe(false);
    expect(fixture.nativeElement.textContent).not.toContain('learnerUsage.premiumBadge');
    expect(fixture.nativeElement.textContent).toContain('learnerUsage.membership.free');
  });
});
