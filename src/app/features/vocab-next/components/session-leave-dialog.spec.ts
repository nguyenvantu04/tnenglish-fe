import { TestBed } from '@angular/core/testing';
import { provideTransloco, TranslocoLoader } from '@jsverse/transloco';
import { of } from 'rxjs';
import { describe, expect, it } from 'vitest';
import { SessionLeaveDialog } from './session-leave-dialog';

class Loader implements TranslocoLoader {
  getTranslation() {
    return of({
      vocabNext: {
        player: {
          leaveConfirm: 'Leave session?',
          leaveWriteWarning: 'The server may still save your action.',
          leaveNo: 'Stay',
          leaveYes: 'Leave',
        },
      },
    });
  }
}

describe('SessionLeaveDialog library presentation', () => {
  it('renders a labelled library modal with the warning and cancel first, emitting decisions only', async () => {
    const fixture = await render();
    const decisions: boolean[] = [];
    fixture.componentInstance.decided.subscribe((value) => decisions.push(value));
    fixture.componentRef.setInput('visible', true);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    const dialog = fixture.nativeElement.querySelector('[role="dialog"]') as HTMLElement;
    expect(dialog).not.toBeNull();
    expect(dialog.classList.contains('p-dialog')).toBe(true);
    expect(dialog.getAttribute('aria-modal')).toBe('true');
    const labelId = dialog.getAttribute('aria-labelledby');
    expect(labelId).toBeTruthy();
    expect(dialog.querySelector(`[id="${labelId}"]`)?.textContent).toContain('Leave session?');
    expect(dialog.getAttribute('aria-describedby')).toBe('session-leave-warning');
    expect(dialog.querySelector('#session-leave-warning')?.textContent).toContain(
      'The server may still save',
    );
    const buttons = Array.from(dialog.querySelectorAll<HTMLButtonElement>('[data-leave-decision]'));
    expect(buttons.map((button) => button.textContent?.trim())).toEqual(['Stay', 'Leave']);
    expect(buttons.every((button) => button.classList.contains('p-button'))).toBe(true);
    buttons[0].click();
    buttons[1].click();
    expect(decisions).toEqual([false, true]);
    // Output-only: parent, not this component, decides whether/when to close or write.
    expect(fixture.componentInstance.visible()).toBe(true);
  });

  it('focuses Stay and restores the connected trigger after hiding; library close means cancel', async () => {
    const fixture = await render();
    const trigger = document.createElement('button');
    document.body.appendChild(trigger);
    try {
      trigger.focus();
      fixture.componentRef.setInput('visible', true);
      fixture.detectChanges();
      await fixture.whenStable();
      fixture.detectChanges();
      fixture.componentInstance.focusStay();
      const stay = fixture.nativeElement.querySelector('[data-leave-decision="stay"]');
      expect(document.activeElement).toBe(stay);
      const decisions: boolean[] = [];
      fixture.componentInstance.decided.subscribe((value) => decisions.push(value));
      fixture.componentInstance.onVisibleChange(false);
      expect(decisions).toEqual([false]);
      fixture.componentRef.setInput('visible', false);
      fixture.detectChanges();
      await fixture.whenStable();
      fixture.componentInstance.restoreFocus();
      expect(document.activeElement).toBe(trigger);
    } finally {
      trigger.remove();
    }
  });
  it('uses the installed library Escape listener to emit cancel', async () => {
    const fixture = await render();
    const decisions: boolean[] = [];
    fixture.componentInstance.decided.subscribe((value) => decisions.push(value));
    fixture.componentRef.setInput('visible', true);
    fixture.detectChanges();
    await fixture.whenStable();
    document.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }),
    );
    expect(decisions).toEqual([false]);
  });
});

async function render() {
  await TestBed.configureTestingModule({
    imports: [SessionLeaveDialog],
    providers: [
      provideTransloco({
        config: { availableLangs: ['en'], defaultLang: 'en', prodMode: true },
        loader: Loader,
      }),
    ],
  }).compileComponents();
  const fixture = TestBed.createComponent(SessionLeaveDialog);
  fixture.detectChanges();
  await fixture.whenStable();
  return fixture;
}
