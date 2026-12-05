import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideTransloco, TranslocoLoader } from '@jsverse/transloco';
import { of } from 'rxjs';
import { afterEach, describe, expect, it } from 'vitest';
import { AdminUserAllowances, UserAllowance, UserAllowanceSnapshot } from './admin-user-allowances';

class Loader implements TranslocoLoader {
  getTranslation() {
    return of({
      userAllowance: {
        unknown: 'Unknown',
        usesCount: '{{count}} uses',
        minutesCount: '{{count}} min',
        secondsCount: '{{count}} sec',
        duration: '{{minutes}} min {{seconds}} sec',
      },
    });
  }
}

function usage(overrides: Partial<UserAllowance> = {}): UserAllowance {
  return {
    feature: 'vocabulary.word-lookup',
    plan: 'FREE',
    timezone: 'UTC',
    period: '2099-01-01',
    resetsAt: '2099-01-02T00:00:00Z',
    baseline: 20,
    limit: 30,
    used: 12,
    remaining: 18,
    bonus: 10,
    blocked: false,
    revision: 3,
    state: 'AVAILABLE',
    ...overrides,
  };
}

async function setup(row = usage()) {
  await TestBed.configureTestingModule({
    imports: [AdminUserAllowances],
    providers: [
      provideHttpClient(),
      provideHttpClientTesting(),
      provideTransloco({
        config: { availableLangs: ['en'], defaultLang: 'en', prodMode: true },
        loader: Loader,
      }),
    ],
  }).compileComponents();
  const fixture = TestBed.createComponent(AdminUserAllowances);
  fixture.componentRef.setInput('user', {
    id: 'user-123',
    email: 'learner@example.com',
    userName: 'Minh Anh',
  });
  fixture.detectChanges();
  await fixture.whenStable();
  const http = TestBed.inject(HttpTestingController);
  const snapshot: UserAllowanceSnapshot = { features: [row], plan: 'FREE', history: [] };
  const initial = http.expectOne((r) => r.method === 'GET' && r.url.endsWith('/users/user-123'));
  const url = initial.request.url;
  initial.flush(snapshot);
  fixture.detectChanges();
  const component = fixture.componentInstance;
  const open = async (mode: 'grant' | 'manage' = 'grant') => {
    component.open(row, mode);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  };
  const submit = () => {
    component.amount = 5;
    component.reason = 'Verified compensation';
    component.save();
    return http.expectOne((r) => r.method === 'PUT');
  };
  return { fixture, component, http, row, snapshot, url, open, submit };
}

afterEach(() => {
  TestBed.inject(HttpTestingController).verify();
});

describe('User AI grants', () => {
  it('opens one dialog with the recipient and replaces the overview with the grant form', async () => {
    const { fixture, open } = await setup();
    await open();
    expect(document.querySelectorAll('[role="dialog"]')).toHaveLength(1);
    expect(document.body.textContent).toContain('learner@example.com');
    expect(document.querySelector('#user-allowance-amount')).not.toBeNull();
    expect(document.querySelector('#user-allowance-amount')?.getAttribute('min')).toBe('1');
    expect(document.querySelector('input[name="blocked"]')).toBeNull();
    fixture.destroy();
  });

  it('adds to the existing grant while preserving the API revision and period', async () => {
    const { component, http, row, snapshot, open, submit, url } = await setup();
    await open();
    const request = submit();
    expect(request.request.url).toBe(url);
    expect(request.request.body).toMatchObject({
      bonus: 15,
      blocked: false,
      expectedRevision: 3,
      period: row.period,
      reason: 'Verified compensation',
    });
    expect(request.request.body.requestId).toMatch(/^[\da-f-]{36}$/);
    expect(component.nextLimit()).toBe(35);
    expect(component.nextRemaining()).toBe(23);
    request.flush({ saved: true });
    http.expectOne(url).flush(snapshot);
    expect(component.selected()).toBeNull();
    expect(component.notice()).toBe('saved');
    expect(component.canLeave()).toBe(true);
  });

  it('converts whole speaking minutes to seconds without losing an existing partial minute', async () => {
    const { component, open, submit } = await setup(
      usage({ feature: 'speaking.practice', limit: 1230, bonus: 30 }),
    );
    await open();
    const request = submit();
    expect(request.request.body.bonus).toBe(330);
    expect(component.formatAmount(330, 'speaking.practice')).toBe('5 min 30 sec');
    request.flush({}, { status: 400, statusText: 'Invalid' });
  });

  it('keeps total adjustment and blocking separate from granting, including zero and unlock', async () => {
    const { component, http, open } = await setup(usage({ blocked: true, remaining: 0 }));
    await open('manage');
    component.amount = 0;
    component.blocked = false;
    component.reason = 'Remove special grant';
    expect(component.nextBonus()).toBe(0);
    expect(component.nextRemaining()).toBe(8);
    component.save();
    const request = http.expectOne((r) => r.method === 'PUT');
    expect(request.request.body).toMatchObject({ bonus: 0, blocked: false });
    request.flush({}, { status: 400, statusText: 'Invalid' });
  });

  it('rejects fractions, negative grants, zero grants, cap overflow and invalid reasons', async () => {
    const { component, http, open } = await setup();
    await open();
    component.reason = 'Valid reason';
    for (const value of [null, -1, 0, 1.5, 1_000_000, Number.NaN]) {
      component.amount = value;
      expect(component.valid()).toBe(false);
      component.save();
    }
    component.amount = 5;
    for (const reason of ['tiny', 'reason\nnewline', 'x'.repeat(501)]) {
      component.reason = reason;
      expect(component.valid()).toBe(false);
    }
    http.expectNone((r) => r.method === 'PUT');
  });

  it('never enables grants on blocked, expired or capped rows', async () => {
    const { component } = await setup();
    for (const row of [
      usage({ blocked: true }),
      usage({ resetsAt: '2020-01-01' }),
      usage({ limit: 1_000_000 }),
    ]) {
      expect(component.canGrant(row)).toBe(false);
      component.open(row, 'grant');
      expect(component.selected()).toBeNull();
    }
    expect(
      component.maxAmount(usage({ feature: 'speaking.practice', limit: 999_950 }), 'grant'),
    ).toBe(0);
  });

  it('does not infer missing usage, unknown baselines or a capped policy after reducing bonus', async () => {
    const { component, open } = await setup(
      usage({ state: 'UNTRACKED', used: null, remaining: null }),
    );
    await open();
    component.amount = 5;
    expect(component.nextRemaining()).toBeNull();
    component.selected.set(usage({ limit: null, state: 'BASELINE_UNKNOWN' }));
    expect(component.nextLimit()).toBeNull();
    component.mode.set('manage');
    component.selected.set(usage({ limit: 1_000_000, bonus: 100 }));
    expect(component.nextLimit()).toBeNull();
  });

  it('blocks duplicate submission and leaving while a grant is in flight', async () => {
    const { component, fixture, row, submit } = await setup();
    await fixture.whenStable();
    component.open(row, 'grant');
    const request = submit();
    component.save();
    component.cancel();
    component.requestClose();
    component.load();
    expect(component.busy()).toBe(true);
    expect(component.selected()).toBe(row);
    expect(component.canLeave()).toBe(false);
    request.flush({}, { status: 503, statusText: 'Unavailable' });
  });

  it('retries exactly the same payload and operation ID after a lost response', async () => {
    const { component, http, open, submit } = await setup();
    await open();
    const first = submit();
    const payload = first.request.body;
    first.error(new ProgressEvent('error'));
    expect(component.uncertain()).toBe(true);
    expect(component.error()).toBe('saveError');
    // Even an unexpected programmatic model update must not mutate the retry.
    component.amount = 99;
    component.reason = 'Changed reason';
    component.save();
    const retry = http.expectOne((r) => r.method === 'PUT');
    expect(retry.request.body).toEqual(payload);
    retry.error(new ProgressEvent('error'));
  });

  it('freezes controls on uncertain results and reloads before allowing another grant', async () => {
    const { component, fixture, http, url, snapshot, open, submit } = await setup();
    await open();
    submit().error(new ProgressEvent('error'));
    fixture.detectChanges();
    expect(document.querySelector('fieldset')?.disabled).toBe(true);
    component.cancel();
    http.expectOne(url).flush(snapshot);
    expect(component.selected()).toBeNull();
    expect(component.uncertain()).toBe(false);
    expect(component.notice()).toBe('reloaded');
  });

  it('requires reload after a conflict instead of reapplying against a new revision', async () => {
    const { component, http, url, snapshot, open, submit } = await setup();
    await open();
    submit().flush({}, { status: 409, statusText: 'Conflict' });
    expect(component.error()).toBe('conflict');
    component.save();
    http.expectNone((r) => r.method === 'PUT');
    component.cancel();
    http.expectOne(url).flush(snapshot);
  });

  it('cancels without sending or refreshing an unsubmitted draft', async () => {
    const { component, http, open } = await setup();
    await open();
    component.amount = 20;
    component.reason = 'No longer needed';
    component.onEscape(new Event('keydown', { cancelable: true }));
    expect(component.selected()).toBeNull();
    expect(component.amount).toBeNull();
    expect(component.reason).toBe('');
    http.expectNone(() => true);
  });

  it('captures Escape before the dialog listener and keeps the editor open while saving', async () => {
    const { component, open, submit } = await setup();
    await open();
    const request = submit();
    const pendingEscape = new KeyboardEvent('keydown', {
      key: 'Escape',
      bubbles: true,
      cancelable: true,
    });
    document.dispatchEvent(pendingEscape);
    expect(pendingEscape.defaultPrevented).toBe(true);
    expect(component.selected()).not.toBeNull();
    request.error(new ProgressEvent('error'));
  });

  it('returns to the overview on Escape without closing the dialog', async () => {
    const { fixture, component, open } = await setup();
    let closed = false;
    component.closed.subscribe(() => (closed = true));
    await open();
    const escape = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true });
    document.dispatchEvent(escape);
    fixture.detectChanges();
    await fixture.whenStable();
    expect(escape.defaultPrevented).toBe(true);
    expect(component.selected()).toBeNull();
    expect(closed).toBe(false);
    expect(document.querySelectorAll('[role="dialog"]')).toHaveLength(1);
  });

  it('restores focus to the launch button when the dialog is destroyed', async () => {
    const opener = document.createElement('button');
    document.body.appendChild(opener);
    opener.focus();
    const { fixture } = await setup();
    fixture.destroy();
    await Promise.resolve();
    expect(document.activeElement).toBe(opener);
    opener.remove();
  });

  it('shows a retryable load error without treating absent data as zero', async () => {
    const { component, http, url } = await setup();
    component.load();
    http.expectOne(url).flush({}, { status: 503, statusText: 'Unavailable' });
    expect(component.loading()).toBe(false);
    expect(component.error()).toBe('unavailable');
    expect(component.data()).toBeNull();
  });

  it('renders human-readable audit values and handles unrecognized history safely', async () => {
    const { component } = await setup();
    expect(component.auditValue('300:true')).toEqual({ bonus: 300, blocked: true });
    expect(component.auditValue('INHERIT')).toEqual({ bonus: null, blocked: null });
  });
});
