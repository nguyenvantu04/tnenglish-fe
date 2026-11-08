import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { provideTransloco, TranslocoLoader } from '@jsverse/transloco';
import { of } from 'rxjs';
import { describe, expect, it } from 'vitest';
import { UserService } from '../../../user/services/user-service';
import { AuthService } from '../../../../core/services/auth.service';
import { HomeSidebarComponent } from './home-sidebar';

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
  it('shows Trò chơi and activates it only on game routes', async () => {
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
        { provide: UserService, useValue: { getMe: () => of({ data: undefined }) } },
        { provide: AuthService, useValue: { logout: () => of(null) } },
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
  });
});
