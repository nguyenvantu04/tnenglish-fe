import { TestBed } from '@angular/core/testing';
import { provideTransloco, TranslocoLoader } from '@jsverse/transloco';
import { of } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';
import { AdminConfirmDialogComponent } from './admin-confirm-dialog';

class Loader implements TranslocoLoader {
  getTranslation() {
    return of({ admin: { common: { cancel: 'Cancel', confirm: 'Confirm', processing: 'Processing' } } });
  }
}
async function render() {
  await TestBed.configureTestingModule({
    imports: [AdminConfirmDialogComponent],
    providers: [provideTransloco({
      config: { availableLangs: ['en'], defaultLang: 'en', prodMode: true }, loader: Loader,
    })],
  }).compileComponents();
  const fixture = TestBed.createComponent(AdminConfirmDialogComponent);
  fixture.componentRef.setInput('title', 'Delete category?');
  fixture.componentRef.setInput('message', 'This removes the selected category.');
  fixture.componentRef.setInput('warning', 'This action is permanent.');
  fixture.componentRef.setInput('danger', true);
  const confirmed = vi.fn();
  const cancelled = vi.fn();
  fixture.componentInstance.confirmed.subscribe(confirmed);
  fixture.componentInstance.cancelled.subscribe(cancelled);
  fixture.detectChanges();
  await fixture.whenStable();
  fixture.detectChanges();
  return { fixture, confirmed, cancelled };
}
const escape = () => document.dispatchEvent(new KeyboardEvent('keydown', {
  key: 'Escape', bubbles: true, cancelable: true,
}));

describe('AdminConfirmDialog library presentation and live busy policy', () => {
  it('renders a labelled library modal with warning, cancel first and library buttons', async () => {
    const { fixture, confirmed, cancelled } = await render();
    const dialog: HTMLElement = fixture.nativeElement.querySelector('[role="dialog"]');
    expect(dialog).not.toBeNull();
    expect(dialog.classList.contains('p-dialog')).toBe(true);
    expect(dialog.getAttribute('aria-modal')).toBe('true');
    const labelId = dialog.getAttribute('aria-labelledby');
    expect(labelId).toBeTruthy();
    expect(document.getElementById(labelId!)?.textContent).toContain('Delete category?');
    expect(dialog.textContent).toContain('This removes the selected category.');
    expect(dialog.textContent).toContain('This action is permanent.');
    const buttons = Array.from(dialog.querySelectorAll<HTMLButtonElement>('button'));
    expect(buttons.map(button => button.textContent?.trim())).toEqual(['Cancel', 'Confirm']);
    expect(buttons.every(button => button.classList.contains('p-button'))).toBe(true);
    buttons[0].click();
    buttons[1].click();
    expect(cancelled).toHaveBeenCalledTimes(1);
    expect(confirmed).toHaveBeenCalledTimes(1);
  });

  it('focuses Cancel and returns focus to the connected opener when the parent destroys the dialog', async () => {
    const trigger = document.createElement('button');
    document.body.appendChild(trigger);
    try {
      trigger.focus();
      const { fixture, cancelled, confirmed } = await render();
      const cancel = fixture.nativeElement.querySelector('button') as HTMLButtonElement;
      fixture.componentInstance.focusCancel();
      expect(document.activeElement).toBe(cancel);
      cancel.click();
      expect(cancelled).toHaveBeenCalledTimes(1);
      fixture.destroy();
      expect(document.activeElement).toBe(trigger);
      expect(confirmed).not.toHaveBeenCalled();
    } finally {
      trigger.remove();
    }
  });

  it.each(['disabled', 'removed'] as const)(
    'does not leave focus on a %s opener after dialog destruction', async (state) => {
      const trigger = document.createElement('button');
      document.body.appendChild(trigger);
      try {
        trigger.focus();
        expect(document.activeElement).toBe(trigger);
        const { fixture, confirmed, cancelled } = await render();
        fixture.componentInstance.focusCancel();
        expect(document.activeElement).toBe(fixture.nativeElement.querySelector('button'));
        if (state === 'disabled') trigger.disabled = true;
        else trigger.remove();
        fixture.destroy();
        expect(document.activeElement).not.toBe(trigger);
        expect(document.activeElement?.isConnected).toBe(true);
        expect(confirmed).not.toHaveBeenCalled();
        expect(cancelled).not.toHaveBeenCalled();
      } finally {
        trigger.remove();
      }
    },
  );

  it('does not steal focus from an external destination on destruction', async () => {
    const trigger = document.createElement('button');
    const destination = document.createElement('button');
    document.body.append(trigger, destination);
    try {
      trigger.focus();
      const { fixture } = await render();
      fixture.componentInstance.focusCancel();
      destination.focus();
      fixture.destroy();
      expect(document.activeElement).toBe(destination);
    } finally {
      trigger.remove();
      destination.remove();
    }
  });

  it('emits cancel on idle Escape without confirming a destructive action', async () => {
    const { confirmed, cancelled } = await render();
    escape();
    expect(cancelled).toHaveBeenCalledTimes(1);
    expect(confirmed).not.toHaveBeenCalled();
  });

  it('reads busy live: pending Escape and commands cannot dismiss or confirm, then idle Escape can cancel', async () => {
    const { fixture, confirmed, cancelled } = await render();
    fixture.componentRef.setInput('busy', true);
    fixture.detectChanges();
    await fixture.whenStable();
    const buttons = Array.from(fixture.nativeElement.querySelectorAll('button')) as HTMLButtonElement[];
    expect(buttons).toHaveLength(2);
    expect(buttons.every(button => button.disabled)).toBe(true);
    expect(buttons[1].textContent).toContain('Processing');
    fixture.componentInstance.requestCancel();
    fixture.componentInstance.requestConfirm();
    escape();
    fixture.detectChanges();
    expect(cancelled).not.toHaveBeenCalled();
    expect(confirmed).not.toHaveBeenCalled();
    expect(fixture.nativeElement.querySelector('[role="dialog"]')).not.toBeNull();
    fixture.componentRef.setInput('busy', false);
    fixture.detectChanges();
    await fixture.whenStable();
    escape();
    expect(cancelled).toHaveBeenCalledTimes(1);
    expect(confirmed).not.toHaveBeenCalled();
  });
});
