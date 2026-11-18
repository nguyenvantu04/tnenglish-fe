import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createLandingMotion } from './landing-motion';
import gsap from 'gsap';

/**
 * `createLandingMotion` owns every animation hook on the landing page, so these tests cover the
 * two contracts that are easy to break: the reduced-motion branch must leave the DOM untouched,
 * and the motion branch must actually reach the practice-round illustration (DOM hook present).
 */

interface StubOptions {
  readonly reduced: boolean;
  readonly desktop?: boolean;
}

function stubMatchMedia({ reduced, desktop = true }: StubOptions): void {
  vi.stubGlobal('matchMedia', (query: string) => {
    // `(prefers-reduced-motion: no-preference)` is the negated query, so it must not be
    // resolved with the reduce value.
    const matches = query.includes('no-preference')
      ? !reduced
      : query.includes('prefers-reduced-motion')
        ? reduced
        : desktop;
    return {
      matches,
      media: query,
      onchange: null,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
      addListener: () => undefined,
      removeListener: () => undefined,
      dispatchEvent: () => false,
    };
  });
}

/** Minimal copy of the landing markup required by the motion hooks. */
function fixture(): HTMLElement {
  const root = document.createElement('div');
  root.innerHTML = `
    <span data-rail></span>
    <h1><span data-hero-line>Line one</span></h1>
    <div data-hero-panel><span data-hero-item>chip</span></div>
    <div data-reveal><p data-reveal-item>copy</p></div>
    <div data-spot-zone><article data-spot>card</article></div>
    <div data-flow-pin>
      <ol>
        <li class="flow-step" data-flow-step="listen"></li>
        <li class="flow-step" data-flow-step="write"></li>
        <li class="flow-step" data-flow-step="check"></li>
        <li class="flow-step" data-flow-step="repeat"></li>
      </ol>
      <div data-flow-stage>
        <span data-flow-clock>0:00</span>
        <span data-flow-counter>01</span>
        <span data-flow-progress></span>
        <div data-flow-fix></div>
        <button data-flow-replay>Replay illustration</button>
        <div data-flow-speak></div>
        <div data-flow-state>listen</div>
        <div data-flow-state>write</div>
        <div data-flow-state>check</div>
        <div data-flow-state>repeat</div>
        <span class="flow-word" data-flow-word>I</span>
        <span class="flow-word" data-flow-word data-flow-word-bad>evry</span>
      </div>
    </div>
  `;
  document.body.appendChild(root);
  return root;
}

const q = (root: HTMLElement, selector: string) => root.querySelector<HTMLElement>(selector);

describe('Landing motion system', () => {
  let root: HTMLElement;
  let handle: { destroy: () => void } | null = null;

  beforeEach(() => {
    document.head.innerHTML = '';
  });

  afterEach(() => {
    handle?.destroy();
    handle = null;
    root?.remove();
    vi.unstubAllGlobals();
    document.body.innerHTML = '';
  });

  it('keeps every element visible when the visitor prefers reduced motion', () => {
    stubMatchMedia({ reduced: true });
    root = fixture();

    handle = createLandingMotion(root);

    expect(q(root, '[data-hero-line]')?.style.transform).toBe('');
    expect(q(root, '[data-hero-panel]')?.style.opacity).toBe('');
    expect(root.querySelectorAll('[data-reveal-item]').length).toBeGreaterThan(0);
    expect(
      [...root.querySelectorAll<HTMLElement>('[data-reveal-item]')].every(
        (el) => el.style.opacity === '',
      ),
    ).toBe(true);
    expect(
      [...root.querySelectorAll<HTMLElement>('[data-flow-word]')].every(
        (el) => !el.classList.contains('is-pending'),
      ),
    ).toBe(true);
    expect(
      [...root.querySelectorAll<HTMLElement>('[data-flow-state]')].every(
        (el) => el.style.opacity === '',
      ),
    ).toBe(true);
    expect(
      [...root.querySelectorAll<HTMLElement>('.flow-step')].some((el) =>
        el.classList.contains('is-active'),
      ),
    ).toBe(false);
    expect(document.querySelectorAll('.pin-spacer')).toHaveLength(0);
  });

  it('drives the practice round once the DOM hooks are present', () => {
    stubMatchMedia({ reduced: false, desktop: true });
    root = fixture();

    handle = createLandingMotion(root);

    // The illustration must not add a scroll trap or pointer spotlight listeners.
    expect(document.querySelectorAll('.pin-spacer')).toHaveLength(0);
    expect(root.querySelector('.is-spotting')).toBeNull();
    // Without pinning, ScrollTrigger may sample the current viewport during setup.
    // The active step and visible state must agree regardless of that initial position.
    expect(root.querySelectorAll('.flow-step.is-active')).toHaveLength(1);
    const active = [...root.querySelectorAll('.flow-step')].findIndex((step) =>
      step.classList.contains('is-active'),
    );
    expect(active).toBeGreaterThanOrEqual(0);
    expect(active).toBeLessThan(3);
    // The clock is written by paint(), so any 0:0x value proves the setup ran without the
    // exact scroll position of the headless viewport leaking into the assertion.
    expect(q(root, '[data-flow-clock]')?.textContent).toMatch(/^0:0\d$/);
    const states = [...root.querySelectorAll<HTMLElement>('[data-flow-state]')];
    expect(states.map((el) => el.style.opacity)).toEqual(
      states.map((_, index) => (index === active ? '1' : '0')),
    );
    if (active === 0) {
      expect(
        [...root.querySelectorAll<HTMLElement>('[data-flow-word]')].every((el) =>
          el.classList.contains('is-pending'),
        ),
      ).toBe(true);
    }
  });

  it('plays listen, type and compare in place and can replay without scrolling', () => {
    stubMatchMedia({ reduced: false });
    root = fixture();
    handle = createLandingMotion(root);
    const timeline = gsap.globalTimeline
      .getChildren(true, false, true)
      .find((animation) => Math.abs(animation.duration() - 5.6) < 0.01);
    expect(timeline).toBeDefined();
    timeline!.pause().progress(0);
    expect(q(root, '.flow-step.is-active')?.dataset['flowStep']).toBe('listen');
    timeline!.time(3.5);
    expect(q(root, '.flow-step.is-active')?.dataset['flowStep']).toBe('write');
    timeline!.progress(1);
    expect(q(root, '.flow-step.is-active')?.dataset['flowStep']).toBe('check');
    expect(q(root, '[data-flow-word-bad]')?.classList.contains('is-flagged')).toBe(true);
    expect(q(root, '[data-flow-fix]')?.style.opacity).toBe('1');
    q(root, '[data-flow-replay]')?.click();
    timeline!.pause();
    expect(q(root, '.flow-step.is-active')?.dataset['flowStep']).toBe('listen');
    expect(document.querySelectorAll('.pin-spacer')).toHaveLength(0);
  });

  it('restores static content and removes replay handlers on destroy', () => {
    stubMatchMedia({ reduced: false });
    root = fixture();
    handle = createLandingMotion(root);
    handle.destroy();
    handle = null;
    expect(q(root, '[data-flow-fix]')?.style.opacity).toBe('');
    expect(q(root, '[data-flow-state]')?.style.opacity).toBe('');
    expect(q(root, '[data-flow-word]')?.classList.contains('is-pending')).toBe(false);
    q(root, '[data-flow-replay]')?.click();
    expect(root.querySelector('.flow-step.is-active')).toBeNull();
  });

  it('survives a missing flow stage hook instead of disabling the whole loop', () => {
    stubMatchMedia({ reduced: false, desktop: false });
    root = fixture();
    q(root, '[data-flow-stage]')?.removeAttribute('data-flow-stage');

    handle = createLandingMotion(root);

    expect(root.querySelectorAll('.flow-step.is-active')).toHaveLength(1);
    expect(q(root, '[data-flow-clock]')?.textContent).toMatch(/^0:0\d$/);
  });
});
