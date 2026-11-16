import { TestBed } from '@angular/core/testing';
import { provideTransloco, TranslocoLoader } from '@jsverse/transloco';
import { of } from 'rxjs';
import { describe, expect, it } from 'vitest';
import { SessionProgress } from './session-progress';

class Loader implements TranslocoLoader {
  getTranslation() { return of({ vocabNext: { player: { progress: 'Session progress' } } }); }
}

async function render(completed: number, count: number) {
  await TestBed.configureTestingModule({
    imports: [SessionProgress],
    providers: [provideTransloco({ config: { availableLangs: ['en'], defaultLang: 'en', prodMode: true }, loader: Loader })],
  }).compileComponents();
  const fixture = TestBed.createComponent(SessionProgress);
  fixture.componentRef.setInput('completed', completed);
  fixture.componentRef.setInput('count', count);
  fixture.detectChanges();
  await fixture.whenStable();
  fixture.detectChanges();
  return fixture;
}

describe('SessionProgress PrimeNG integration', () => {
  it('exposes a percentage and readable server counts without duplicate progressbar roles', async () => {
    const fixture = await render(3, 10);
    const bars = fixture.nativeElement.querySelectorAll('[role="progressbar"]');
    expect(bars).toHaveLength(1);
    expect(bars[0].getAttribute('aria-valuenow')).toBe('30');
    expect(bars[0].getAttribute('aria-valuetext')).toBe('3/10');
    expect(bars[0].getAttribute('aria-label')).toBe('Session progress');
  });

  it('handles an empty queue without NaN and clamps completed counts', async () => {
    const fixture = await render(2, 0);
    expect(fixture.componentInstance.percent()).toBe(0);
    expect(fixture.componentInstance.done()).toBe(0);
    expect(fixture.nativeElement.querySelector('[role="progressbar"]').getAttribute('aria-valuenow')).toBe('0');
  });
});
