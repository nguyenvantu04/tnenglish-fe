import { TestBed } from '@angular/core/testing';
import { provideTransloco, TranslocoLoader } from '@jsverse/transloco';
import { of } from 'rxjs';
import { describe, expect, it } from 'vitest';
import { SessionFeedback } from './session-feedback';

class Loader implements TranslocoLoader {
  getTranslation() {
    return of({ vocabNext: { player: {
      checkCorrect: 'Correct', checkIncorrect: 'Try again',
      checkRevealed: 'Answer revealed', yourAnswer: 'Your answer: ',
    } } });
  }
}

describe('SessionFeedback', () => {
  it('announces an incorrect answer and renders user input as text, not markup', async () => {
    await TestBed.configureTestingModule({
      imports: [SessionFeedback],
      providers: [provideTransloco({
        config: { availableLangs: ['en'], defaultLang: 'en', prodMode: true }, loader: Loader,
      })],
    }).compileComponents();
    const fixture = TestBed.createComponent(SessionFeedback);
    fixture.componentRef.setInput('outcome', 'INCORRECT');
    fixture.componentRef.setInput('answer', '<img src=x>');
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('[role="status"]')).not.toBeNull();
    expect(fixture.nativeElement.textContent).toContain('Try again');
    expect(fixture.nativeElement.textContent).toContain('<img src=x>');
    expect(fixture.nativeElement.querySelector('img')).toBeNull();
  });
});
