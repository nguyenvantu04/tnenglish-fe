import { TestBed } from '@angular/core/testing';
import { provideTransloco, TranslocoLoader } from '@jsverse/transloco';
import { of } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';
import { SessionViewDto } from '../api/vocabulary-next.models';
import { SessionQuestion } from './session-question';

class Loader implements TranslocoLoader {
  getTranslation() {
    return of({ vocabNext: { player: {
      play: 'Play', listenPrompt: 'Listen to the word', typePlaceholder: 'Type your answer',
      clozePlaceholder: 'Complete the blank', checkIncorrect: 'Try again', yourAnswer: 'Your answer: ',
    } } });
  }
}

async function render(overrides: Partial<SessionViewDto> = {}, revealed = false) {
  await TestBed.configureTestingModule({
    imports: [SessionQuestion],
    providers: [provideTransloco({
      config: { availableLangs: ['en'], defaultLang: 'en', prodMode: true }, loader: Loader,
    })],
  }).compileComponents();
  const fixture = TestBed.createComponent(SessionQuestion);
  fixture.componentRef.setInput('card', {
    mode: 'REVERSE', itemMode: null, prompt: 'meaning', answer: 'secret-answer',
    ipa: 'secret-ipa', example: 'secret-example', imageUrl: '/secret-image.png', audioUrl: '/word.mp3',
    ...overrides,
  } as SessionViewDto);
  fixture.componentRef.setInput('revealed', revealed);
  fixture.detectChanges();
  await fixture.whenStable();
  fixture.detectChanges();
  return fixture;
}

describe('SessionQuestion', () => {
  it('hides reverse answer, IPA and supplemental media until reveal', async () => {
    const fixture = await render();
    const element = fixture.nativeElement as HTMLElement;
    expect(element.querySelector('h1')?.textContent).toContain('meaning');
    expect(element.textContent).not.toContain('secret-');
    expect(element.querySelector('img')).toBeNull();
    expect(element.querySelector('button')).toBeNull();

    fixture.componentRef.setInput('revealed', true);
    fixture.detectChanges();
    expect(element.querySelector('[data-answer]')?.textContent).toContain('secret-answer');
    expect(element.textContent).toContain('secret-ipa');
    expect(element.textContent).toContain('secret-example');
    expect(element.querySelector('img')?.getAttribute('src')).toBe('/secret-image.png');
  });

  it('emits typed input and submit without owning session state', async () => {
    const fixture = await render({ mode: 'MIXED', itemMode: 'TYPING' });
    const changed = vi.fn();
    const checked = vi.fn();
    fixture.componentInstance.typedInputChange.subscribe(changed);
    fixture.componentInstance.check.subscribe(checked);
    const input = fixture.nativeElement.querySelector('input') as HTMLInputElement;
    expect(input.classList.contains('p-inputtext')).toBe(true);
    expect(input.getAttribute('aria-label')).toBe('Type your answer');
    expect(fixture.nativeElement.querySelector('.field')).toBeNull();
    input.value = 'apple';
    input.dispatchEvent(new Event('input'));
    fixture.nativeElement.querySelector('form').dispatchEvent(new Event('submit', { cancelable: true }));
    expect(changed).toHaveBeenCalledWith('apple');
    expect(checked).toHaveBeenCalledTimes(1);
    expect(fixture.nativeElement.textContent).not.toContain('secret-ipa');
  });

  it('emits listening playback while still hiding the answer', async () => {
    const fixture = await render({ mode: 'MIXED', itemMode: 'LISTENING' });
    const played = vi.fn();
    fixture.componentInstance.play.subscribe(played);
    const button = fixture.nativeElement.querySelector('button') as HTMLButtonElement;
    expect(button.classList.contains('p-button')).toBe(true);
    button.click();
    expect(played).toHaveBeenCalledWith('/word.mp3');
    expect(fixture.nativeElement.textContent).not.toContain('secret-answer');
    expect(fixture.nativeElement.querySelector('img')).toBeNull();
  });

  it('uses the cloze-specific input label', async () => {
    const fixture = await render({ mode: 'MIXED', itemMode: 'CLOZE' });
    expect(fixture.nativeElement.querySelector('input').getAttribute('aria-label')).toBe('Complete the blank');
  });
});
