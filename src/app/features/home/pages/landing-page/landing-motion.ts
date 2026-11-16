import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';

/** ScrollTrigger needs `matchMedia`, so registration is deferred to the first real mount. */
let pluginsRegistered = false;
function registerPlugins(): void {
  if (pluginsRegistered) return;
  gsap.registerPlugin(ScrollTrigger);
  pluginsRegistered = true;
}

/** Motion tokens — mirror DESIGN.md §1.9 (expo-out for large blocks, micro 180ms for feedback). */
const EXPO = 'expo.out';
/** Stages of the illustrated dictation round: listen → type → compare. */
const DICTATION_STAGES = 3;
/** Scroll distance the pinned dictation screen consumes per stage. */
const DICTATION_PIN_PER_STAGE = 620;
/** Illustration length of the sample clip, in seconds. */
const CLIP_SECONDS = 8;

export interface LandingMotionHandle {
  destroy: () => void;
}

type El = HTMLElement;

/** Transcript words revealed by the typing stage at its local progress. */
function revealCount(stage: number, local: number, total: number): number {
  if (stage === 0) return 0;
  if (stage === 1) return Math.ceil(local * total);
  return total;
}

/** Waveform energy per stage: the clip plays, settles for typing, then marks the miss. */
function waveEnergy(stage: number, local: number): number {
  if (stage === 0) return 0.3 + 0.6 * Math.abs(Math.sin(local * Math.PI * 3));
  if (stage === 2) return 0.2 + 0.35 * Math.abs(Math.sin(local * Math.PI * 4));
  return 0.12;
}

/**
 * Builds every landing animation. Returns a handle so the component can rebuild the whole
 * system after Transloco recreates the template on a language change.
 */
export function createLandingMotion(root: El): LandingMotionHandle {
  registerPlugins();
  const teardown: Array<() => void> = [];
  const mm = gsap.matchMedia();
  // Declared before `mm.add` runs its callback synchronously — a later `let` would be in TDZ.
  let demoPlay: (() => void) | null = null;

  const q = <T extends Element = El>(selector: string): T | null => root.querySelector<T>(selector);
  const qa = (selector: string): El[] => Array.from(root.querySelectorAll<El>(selector));

  mm.add(
    {
      reduce: '(prefers-reduced-motion: reduce)',
      motion: '(prefers-reduced-motion: no-preference)',
      desktop: '(min-width: 1024px)',
    },
    (context) => {
      const conditions = context.conditions as { reduce: boolean; desktop: boolean };
      // Reduced motion keeps the DOM's final state: nothing is hidden, nothing is pinned.
      if (conditions.reduce) return;

      rails();
      heroEntrance();
      heroDemo();
      reveals();
      spotlight();
      problemChunks();
      dictationLoop(conditions.desktop);
      shadowPanel();
      quizFeedback();
      magnetics();
      scrollSpy();
    },
  );

  /* ---------------------------------------------------------------- page progress rail */

  function rails(): void {
    const rail = q('[data-rail]');
    if (!rail) return;
    gsap.fromTo(
      rail,
      { scaleX: 0 },
      {
        scaleX: 1,
        ease: 'none',
        scrollTrigger: {
          trigger: document.documentElement,
          start: 'top top',
          end: 'bottom bottom',
          scrub: 0.3,
        },
      },
    );
  }

  /* ------------------------------------------------------------------- hero entrance */

  function heroEntrance(): void {
    const lines = qa('[data-hero-line]');
    const fades = qa('[data-hero-fade]');
    const panel = q('[data-hero-panel]');
    const panelItems = qa('[data-hero-item]');

    if (lines.length) gsap.set(lines, { yPercent: 112 });
    if (fades.length) gsap.set(fades, { opacity: 0, y: 18 });
    if (panel) gsap.set(panel, { opacity: 0, y: 32, scale: 0.985 });
    if (panelItems.length) gsap.set(panelItems, { opacity: 0, y: 14 });

    const timeline = gsap.timeline({ defaults: { ease: EXPO } });
    timeline.to(lines, { yPercent: 0, duration: 0.95, stagger: 0.09 });
    if (fades.length) timeline.to(fades, { opacity: 1, y: 0, duration: 0.7, stagger: 0.07 }, 0.18);
    if (panel) timeline.to(panel, { opacity: 1, y: 0, scale: 1, duration: 0.9 }, 0.26);
    if (panelItems.length)
      timeline.to(panelItems, { opacity: 1, y: 0, duration: 0.6, stagger: 0.08 }, 0.55);
  }

  /* ----------------------------------------- hero screen: clip plays, then replays on demand */

  function heroDemo(): void {
    const panel = q('[data-hero-panel]');
    const wave = q('[data-demo-wave]');
    const time = q('[data-demo-time]');
    const progress = q('[data-demo-progress]');
    const underline = q('[data-demo-underline]');
    const replay = q<HTMLButtonElement>('[data-demo-replay]');
    if (!panel || !wave) return;

    const clock = { seconds: 0 };
    const setEnergy = (value: number) => wave.style.setProperty('--energy', value.toFixed(3));

    const paint = () => {
      const ratio = Math.min(1, clock.seconds / CLIP_SECONDS);
      if (time) time.textContent = `0:0${Math.min(CLIP_SECONDS, Math.round(clock.seconds))}`;
      if (progress) progress.style.transform = `scaleX(${ratio.toFixed(3)})`;
      // The waveform breathes while the clip "plays" and settles afterwards.
      setEnergy(0.18 + 0.62 * Math.abs(Math.sin(ratio * Math.PI * 3)));
    };

    const timeline = gsap.timeline({
      paused: true,
      onUpdate: paint,
      onComplete: () => setEnergy(0.18),
    });
    timeline.fromTo(clock, { seconds: 0 }, { seconds: CLIP_SECONDS, duration: 4.2, ease: 'none' });
    if (underline) timeline.to(underline, { scaleX: 1, duration: 0.5, ease: EXPO }, 3.1);

    paint();
    gsap.delayedCall(1.1, () => timeline.restart());

    demoPlay = () => {
      clock.seconds = 0;
      if (underline) gsap.set(underline, { scaleX: 0 });
      timeline.restart();
    };

    if (replay) {
      const onClick = () => demoPlay?.();
      replay.addEventListener('click', onClick);
      teardown.push(() => replay.removeEventListener('click', onClick));
    }
  }

  /* ------------------------------------------------------------------ section reveals */

  function reveals(): void {
    qa('[data-reveal]').forEach((group) => {
      const items = group.querySelectorAll<El>('[data-reveal-item]');
      const targets: El[] = items.length ? Array.from(items) : [group];
      gsap.fromTo(
        targets,
        { opacity: 0, y: 26 },
        {
          opacity: 1,
          y: 0,
          duration: 0.75,
          ease: EXPO,
          stagger: 0.09,
          scrollTrigger: { trigger: group, start: 'top 84%', once: true },
        },
      );
    });
  }

  /* ------------------------------------------------- pointer spotlight on the vocab rail */

  function spotlight(): void {
    const zone = q('[data-spot-zone]');
    if (!zone) return;
    let pending: PointerEvent | null = null;
    let current: El | null = null;
    let frame = 0;

    const paint = () => {
      frame = 0;
      if (!pending) return;
      const card = (pending.target as El | null)?.closest?.<El>('[data-spot]');
      if (card && card !== current) {
        current?.classList.remove('is-spotting');
        current = card;
        card.classList.add('is-spotting');
      }
      if (!card) return;
      const rect = card.getBoundingClientRect();
      card.style.setProperty(
        '--mx',
        `${(((pending.clientX - rect.left) / rect.width) * 100).toFixed(2)}%`,
      );
      card.style.setProperty(
        '--my',
        `${(((pending.clientY - rect.top) / rect.height) * 100).toFixed(2)}%`,
      );
    };

    const onMove = (event: PointerEvent) => {
      pending = event;
      if (!frame) frame = requestAnimationFrame(paint);
    };
    const onLeave = () => {
      current?.classList.remove('is-spotting');
      current = null;
    };

    zone.addEventListener('pointermove', onMove);
    zone.addEventListener('pointerleave', onLeave);
    teardown.push(() => {
      zone.removeEventListener('pointermove', onMove);
      zone.removeEventListener('pointerleave', onLeave);
      if (frame) cancelAnimationFrame(frame);
    });
  }

  /* ------------------------------------- problem band: connected-speech chunks resolve in order */

  function problemChunks(): void {
    const chunks = qa('[data-sharpen]');
    if (!chunks.length) return;
    chunks.forEach((chunk, index) => {
      ScrollTrigger.create({
        trigger: chunk,
        start: 'top 88%',
        once: true,
        onEnter: () =>
          gsap.fromTo(
            chunk,
            { scale: 0.94 },
            {
              scale: 1,
              duration: 0.5,
              ease: EXPO,
              delay: index * 0.14,
              onStart: () => chunk.classList.add('is-sharp'),
            },
          ),
      });
    });
  }

  /* -------------------------------------- signature: the dictation screen, driven by scroll */

  function dictationLoop(isDesktop: boolean): void {
    const pin = q('[data-flow-pin]');
    if (!pin) return;
    const stage = q('[data-flow-stage]');

    const steps = qa('[data-flow-step]');
    const states = qa('[data-flow-state]');
    const segments = qa('[data-flow-segment]');
    const wave = q('[data-flow-wave]');
    const clockEl = q('[data-flow-clock]');
    const counter = q('[data-flow-counter]');
    const progress = q('[data-flow-progress]');
    const fixRow = q('[data-flow-fix]');
    const audioRow = q('[data-flow-audio]');
    const rail = q('[data-flow-rail]');

    let words: El[] = [];
    let wordSignature = '';

    /** The transcript is translated, so node lists are re-read only when their size changes. */
    const readWords = (): El[] => {
      const signature = String(root.querySelectorAll('[data-flow-word]').length);
      if (signature === wordSignature) return words;
      wordSignature = signature;
      words = qa('[data-flow-word]');
      return words;
    };

    const state = { t: 0 };

    const paint = (): void => {
      const clamped = gsap.utils.clamp(0, 0.9999, state.t);
      const index = Math.min(DICTATION_STAGES - 1, Math.floor(clamped * DICTATION_STAGES));
      const local = clamped * DICTATION_STAGES - index;
      const wordEls = readWords();
      const typed = revealCount(index, local, wordEls.length);

      wordEls.forEach((word, position) => {
        word.classList.toggle('is-pending', position >= typed);
        if (word.hasAttribute('data-flow-word-bad'))
          word.classList.toggle('is-flagged', index >= 2);
        word.classList.toggle('is-said', index >= 2);
      });

      steps.forEach((step, position) => step.classList.toggle('is-active', position === index));
      segments.forEach((segment, position) =>
        segment.classList.toggle('is-active', position === index),
      );
      // Inline opacity keeps one chip on screen even before the first paint, and it wins
      // over the CSS fallback that shows the first chip when no script runs.
      states.forEach((chip, position) => (chip.style.opacity = position === index ? '1' : '0'));
      if (stage) stage.dataset['stage'] = String(index);
      if (counter) counter.textContent = `0${index + 1}`;
      if (progress) progress.style.transform = `scaleX(${clamped.toFixed(4)})`;
      if (rail) rail.style.transform = `scaleY(${clamped.toFixed(4)})`;

      if (clockEl) {
        clockEl.textContent =
          index === 0 ? `0:0${Math.round(local * CLIP_SECONDS)}` : `0:0${CLIP_SECONDS}`;
      }
      if (audioRow) audioRow.classList.toggle('is-playing', index === 0);
      if (fixRow) fixRow.style.opacity = index >= 2 ? '1' : '0';
      if (wave) wave.style.setProperty('--energy', waveEnergy(index, local).toFixed(3));
    };

    paint();

    if (isDesktop) {
      ScrollTrigger.create({
        trigger: pin,
        start: 'top top+=92',
        end: `+=${DICTATION_STAGES * DICTATION_PIN_PER_STAGE}`,
        pin: true,
        pinSpacing: true,
        anticipatePin: 1,
        invalidateOnRefresh: true,
        onUpdate: (self) => {
          state.t = self.progress;
          paint();
        },
      });
      return;
    }

    // Small screens: the screen stays sticky and each stage drives the illustration as it enters.
    const glide = (target: number) =>
      gsap.to(state, {
        t: target,
        duration: 0.45,
        ease: 'power2.out',
        overwrite: true,
        onUpdate: paint,
      });

    const screenHeight = stage?.getBoundingClientRect().height ?? 0;
    // A stage becomes active near the bottom of the band the sticky screen leaves free, so the
    // stage that just switched stays readable instead of hiding behind it.
    const activateAt = Math.max(Math.round(screenHeight) + 112, window.innerHeight - 110);
    const list = q('.flow-list') ?? pin;
    let active = -1;

    // One geometry-driven trigger replaces overlapping ranges: overlapping callbacks could
    // re-fire on any layout change, which left two stages half-applied at the same time.
    ScrollTrigger.create({
      trigger: list,
      start: 'top bottom',
      end: 'bottom top',
      onUpdate: () => {
        let index = 0;
        steps.forEach((step, position) => {
          if (step.getBoundingClientRect().top <= activateAt) index = position;
        });
        if (index === active) return;
        active = index;
        // `paint` takes overall progress (0–1), so the stage index is normalised here.
        glide((index + 0.999) / DICTATION_STAGES);
      },
    });
  }

  /* ------------------------------------- shadowing: the score panel resolves as it enters */

  function shadowPanel(): void {
    const panel = q('[data-score-panel]');
    if (!panel) return;
    const arc = q<SVGCircleElement>('[data-score-arc]');
    const value = q('[data-score-value]');
    const words = qa('[data-score-word]');
    const phonemes = qa('[data-score-phoneme]');
    const target = Number(value?.dataset['scoreTarget'] ?? 0);
    const offset = Number(arc?.style.getPropertyValue('--score-offset') ?? 0);
    const counter = { value: 0 };

    if (words.length) gsap.set(words, { opacity: 0, y: 10 });
    if (phonemes.length) gsap.set(phonemes, { opacity: 0, y: 8 });

    const timeline = gsap.timeline({
      scrollTrigger: { trigger: panel, start: 'top 74%', once: true },
    });

    if (arc && Number.isFinite(offset)) {
      timeline.to(arc, { strokeDashoffset: offset, duration: 1.1, ease: EXPO }, 0);
    }
    if (value && Number.isFinite(target)) {
      timeline.to(
        counter,
        {
          value: target,
          duration: 1.1,
          ease: EXPO,
          onUpdate: () => (value.textContent = String(Math.round(counter.value))),
        },
        0,
      );
    }
    if (words.length)
      timeline.to(words, { opacity: 1, y: 0, duration: 0.45, stagger: 0.07, ease: EXPO }, 0.25);
    if (phonemes.length)
      timeline.to(phonemes, { opacity: 1, y: 0, duration: 0.45, stagger: 0.1, ease: EXPO }, 0.6);
  }

  /* ------------------------------------------------------- interactive recall quiz feedback */

  function quizFeedback(): void {
    const quiz = q('[data-quiz]');
    if (!quiz) return;

    const react = (event: Event) => {
      const option = (event.target as El | null)?.closest?.<El>('.vocab-option');
      if (!option || option.hasAttribute('disabled')) return;
      // Angular owns the answer state; animate once the microtask that swaps it in has run.
      requestAnimationFrame(() => {
        const feedback = quiz.querySelector<El>('[data-quiz-feedback]');
        if (feedback) {
          gsap.fromTo(
            feedback,
            { opacity: 0, y: 10, scale: 0.985 },
            { opacity: 1, y: 0, scale: 1, duration: 0.42, ease: EXPO, overwrite: true },
          );
        }
        const answered = quiz.querySelector<El>('.vocab-option.is-wrong, .vocab-option.is-correct');
        if (answered)
          gsap.fromTo(
            answered,
            { scale: 0.98 },
            { scale: 1, duration: 0.35, ease: EXPO, overwrite: true },
          );
      });
    };

    quiz.addEventListener('click', react);
    teardown.push(() => quiz.removeEventListener('click', react));
  }

  /* ------------------------------------------------------------------- magnetic CTAs */

  function magnetics(): void {
    if (typeof window.matchMedia !== 'function') return;
    if (!window.matchMedia('(hover: hover) and (pointer: fine)').matches) return;
    qa('[data-magnetic]').forEach((element) => {
      const moveX = gsap.quickTo(element, 'x', { duration: 0.45, ease: 'power3.out' });
      const moveY = gsap.quickTo(element, 'y', { duration: 0.45, ease: 'power3.out' });
      const onMove = (event: PointerEvent) => {
        const rect = element.getBoundingClientRect();
        moveX((event.clientX - (rect.left + rect.width / 2)) * 0.16);
        moveY((event.clientY - (rect.top + rect.height / 2)) * 0.26);
      };
      const onLeave = () => {
        moveX(0);
        moveY(0);
      };
      element.addEventListener('pointermove', onMove);
      element.addEventListener('pointerleave', onLeave);
      teardown.push(() => {
        element.removeEventListener('pointermove', onMove);
        element.removeEventListener('pointerleave', onLeave);
      });
    });
  }

  /* ---------------------------------------------------------------------- scroll spy */

  function scrollSpy(): void {
    const links = qa('[data-nav-link]');
    links.forEach((link) => {
      const id = link.getAttribute('href')?.replace('#', '');
      const section = id ? root.querySelector(`#${CSS.escape(id)}`) : null;
      if (!section) return;
      ScrollTrigger.create({
        trigger: section,
        start: 'top 45%',
        end: 'bottom 45%',
        onToggle: (self) => {
          if (!self.isActive) return;
          links.forEach((other) => other.removeAttribute('aria-current'));
          link.setAttribute('aria-current', 'true');
        },
      });
    });
  }

  return {
    destroy: () => {
      teardown.forEach((off) => off());
      teardown.length = 0;
      demoPlay = null;
      mm.revert();
    },
  };
}
