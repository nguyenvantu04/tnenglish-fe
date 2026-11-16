import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter, Router } from '@angular/router';
import { provideTransloco, TranslocoLoader } from '@jsverse/transloco';
import { BehaviorSubject, of } from 'rxjs';
import { LandingPageComponent } from './landing-page';
import { AuthService } from '../../../../core/services/auth.service';
import { AUTH_ROUTES } from '../../../auth/auth.routes';
import { routes } from '../../../../app.routes';

class Loader implements TranslocoLoader {
  getTranslation() {
    return of({ landing: { brand: 'TN English' } });
  }
}

async function setup(authMode?: 'login' | 'register') {
  const queryParamMap = new BehaviorSubject(convertToParamMap({}));
  const route = {
    queryParamMap,
    snapshot: {
      data: authMode ? { authMode } : {},
      queryParamMap: queryParamMap.value,
      queryParams: {},
    },
  };
  const auth = { isAuthenticated: signal(false) };
  await TestBed.configureTestingModule({
    imports: [LandingPageComponent],
    providers: [
      provideRouter([]),
      { provide: ActivatedRoute, useValue: route },
      { provide: AuthService, useValue: auth },
      provideTransloco({
        config: { availableLangs: ['vi', 'en'], defaultLang: 'vi', prodMode: true },
        loader: Loader,
      }),
    ],
  }).compileComponents();
  const fixture = TestBed.createComponent(LandingPageComponent);
  const router = TestBed.inject(Router);
  const navigate = vi.spyOn(router, 'navigate').mockResolvedValue(true);
  const navigateByUrl = vi.spyOn(router, 'navigateByUrl').mockResolvedValue(true);
  return {
    fixture,
    component: fixture.componentInstance,
    route,
    auth,
    navigate,
    navigateByUrl,
    queryParamMap,
  };
}

describe('Public landing and account entry', () => {
  it('does not force a dialog on the public landing', async () => {
    const { fixture, component } = await setup();
    fixture.detectChanges();
    expect(component.authMode()).toBeNull();
    expect(fixture.nativeElement.querySelector('h1')).toBeTruthy();
    expect(fixture.nativeElement.querySelectorAll('#vocabulary .vocab-card')).toHaveLength(5);
    expect(fixture.nativeElement.querySelectorAll('#faq details')).toHaveLength(4);
  });

  it('shows the product screens without inventing social proof', async () => {
    const { fixture } = await setup();
    fixture.detectChanges();
    const text: string = fixture.nativeElement.textContent;
    expect(text).not.toContain('48k');
    expect(text).not.toContain('1.2k');
    expect(text).not.toContain('4.9');
    // Real app screens, not decorative cards.
    expect(fixture.nativeElement.querySelector('[data-flow-pin]')).toBeTruthy();
    expect(fixture.nativeElement.querySelector('[data-score-panel]')).toBeTruthy();
    expect(fixture.nativeElement.querySelectorAll('#dictation .flow-step')).toHaveLength(3);
    expect(fixture.nativeElement.querySelectorAll('#dictation .flow-state')).toHaveLength(3);
  });

  it('scores a recall answer and moves on to the next word', async () => {
    const { fixture, component } = await setup();
    fixture.detectChanges();
    const options = Array.from(
      fixture.nativeElement.querySelectorAll('button.vocab-option'),
    ) as HTMLButtonElement[];
    expect(options).toHaveLength(4);
    expect(component.quizAnswered()).toBe(false);

    options[component.quizCorrectIndex()].click();
    fixture.detectChanges();
    expect(component.quizAnswered()).toBe(true);
    expect(component.quizWasRight()).toBe(true);
    expect(component.quizTotal()).toBe(1);
    expect(component.quizRight()).toBe(1);
    expect(fixture.nativeElement.querySelector('[data-quiz-feedback]')).toBeTruthy();

    component.nextQuizWord();
    fixture.detectChanges();
    expect(component.quizAnswered()).toBe(false);
    expect(fixture.nativeElement.querySelectorAll('button.vocab-option')).toHaveLength(4);
  });

  it('never invents a meaning: every quiz option is a dataset entry', async () => {
    const { component } = await setup();
    const texts = component.quizOptions().map((entry) => entry.text);
    expect(new Set(texts).size).toBe(4);
    expect(texts).toContain(component.quizWord().text);
    expect(component.wordBank[0].ipa).toMatch(/^\//);
    expect(component.wordBank[0].example).toBeTruthy();
  });

  it('honours deep link mode and query changes', async () => {
    const { component, queryParamMap } = await setup('register');
    expect(component.authMode()).toBe('register');
    queryParamMap.next(convertToParamMap({ auth: 'login' }));
    expect(component.authMode()).toBe('login');
  });

  it('preserves return parameters when opening or closing', async () => {
    const { component, route, navigate } = await setup();
    component.openAuth('register');
    expect(navigate).toHaveBeenCalledWith(
      [],
      expect.objectContaining({ queryParams: { auth: 'register' }, queryParamsHandling: 'merge' }),
    );
    route.snapshot.queryParams = { auth: 'register', returnUrl: '/home/shadowing' };
    component.closeAuth();
    expect(navigate).toHaveBeenLastCalledWith(['/'], {
      queryParams: { returnUrl: '/home/shadowing' },
      replaceUrl: true,
    });
  });

  it('takes signed-in learners to their home rather than opening registration', async () => {
    const { component, auth, navigateByUrl } = await setup();
    auth.isAuthenticated.set(true);
    component.startLearning();
    expect(navigateByUrl).toHaveBeenCalledWith('/home');
  });

  it('keeps callback and legacy entry URLs, with distinct registration mode', () => {
    expect(routes.find((route) => route.path === '')?.redirectTo).toBeUndefined();
    expect(routes.find((route) => route.path === '')?.loadComponent).toBeDefined();
    expect(AUTH_ROUTES.find((route) => route.path === 'register')?.data?.['authMode']).toBe(
      'register',
    );
    expect(AUTH_ROUTES.find((route) => route.path === 'login')?.data?.['authMode']).toBe('login');
    expect(AUTH_ROUTES.find((route) => route.path === 'callback')?.loadComponent).toBeDefined();
  });
});
