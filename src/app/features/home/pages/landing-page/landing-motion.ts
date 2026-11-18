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
  // Higher-frequency term breaks the pure-sine regularity so the waveform looks organic.
  const noise = 0.08 * Math.sin(local * Math.PI * 11);
  if (stage === 0) return 0.3 + 0.6 * Math.abs(Math.sin(local * Math.PI * 3)) + noise;
  if (stage === 2) return 0.2 + 0.35 * Math.abs(Math.sin(local * Math.PI * 4)) + noise;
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
    },
    (context) => {
      const conditions = context.conditions as { reduce: boolean };
      // Reduced motion keeps the DOM's final state: nothing is hidden, nothing is pinned.
      if (conditions.reduce) return;

      rails();
      heroEntrance();
      heroDemo();
      sectionEntrances();
      problemChunks();
      dictationLoop();
      shadowPanel();
      quizFeedback();
      scrollSpy();
      // Match-media changes must remove listeners as well as revert GSAP styles.
      return () => {
        teardown.splice(0).forEach((off) => off());
        demoPlay = null;
        qa('[data-flow-word]').forEach((word) =>
          word.classList.remove('is-pending', 'is-flagged', 'is-said'),
        );
        qa('[data-flow-step], [data-flow-segment]').forEach((el) =>
          el.classList.remove('is-active'),
        );
        q('[data-flow-stage]')?.removeAttribute('data-stage');
        q('[data-flow-audio]')?.classList.remove('is-playing');
        qa('[data-sharpen]').forEach((el) => el.classList.remove('is-sharp'));
      };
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
    // One coordinated entrance, not separate fly-ins for every word and chip.
    if (lines.length) gsap.set(lines, { opacity: 0, y: 12 });
    if (fades.length) gsap.set(fades, { opacity: 0, y: 8 });
    if (panel) gsap.set(panel, { opacity: 0, y: 12 });

    const timeline = gsap.timeline({ defaults: { ease: EXPO } });
    if (lines.length) timeline.to(lines, { opacity: 1, y: 0, duration: 0.5 }, 0);
    if (fades.length) timeline.to(fades, { opacity: 1, y: 0, duration: 0.45, stagger: 0.04 }, 0.06);
    if (panel) timeline.to(panel, { opacity: 1, y: 0, duration: 0.55 }, 0.12);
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
      onComplete: () => {
        setEnergy(0.18);
        // The replay label is the affordance; no attention-seeking bounce.
      },
    });
    timeline.fromTo(clock, { seconds: 0 }, { seconds: CLIP_SECONDS, duration: 4.2, ease: 'none' });
    if (underline) timeline.to(underline, { scaleX: 1, duration: 0.5, ease: EXPO }, 3.1);

    if (progress) gsap.set(progress, { scaleX: 0 });
    gsap.set(wave, { '--energy': 0 });
    paint();
    ScrollTrigger.create({
      trigger: panel,
      start: 'top 80%',
      end: 'bottom top',
      onEnter: () => {
        if (timeline.progress() < 1) timeline.play();
      },
      onEnterBack: () => {
        if (timeline.progress() < 1) timeline.play();
      },
      onLeave: () => timeline.pause(),
      onLeaveBack: () => timeline.pause(),
    });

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

  /** Reveal whole content groups once; never hide a focused control. */
  function sectionEntrances(): void {
    qa('[data-reveal]').forEach((group) => {
      if (group.closest('[data-reveal]') !== group || group.querySelector('[data-score-panel]'))
        return;
      const bounds = group.getBoundingClientRect();
      if (bounds.top < window.innerHeight * 0.9) return;
      const tween = gsap.fromTo(
        group,
        { opacity: 0, y: 12 },
        {
          opacity: 1,
          y: 0,
          duration: 0.45,
          ease: EXPO,
          paused: true,
        },
      );
      ScrollTrigger.create({
        trigger: group,
        start: 'top 90%',
        once: true,
        onEnter: () => tween.play(),
      });
      const showFocused = () => tween.progress(1);
      group.addEventListener('focusin', showFocused);
      teardown.push(() => group.removeEventListener('focusin', showFocused));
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
              // Accelerating gaps mirror how connected speech 'clicks' — fast then settling.
              delay: [0, 0.18, 0.34][index] ?? index * 0.14,
              onStart: () => chunk.classList.add('is-sharp'),
            },
          ),
      });
    });
  }

  /* -------------------------------------- signature: the dictation screen, driven by scroll */

  function dictationLoop(): void {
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

    // Register inline properties with the media context so switching to reduced motion
    // restores the static CSS, including comparison feedback and translated state labels.
    states.forEach((chip) => gsap.set(chip, { opacity: 0 }));
    if (fixRow) gsap.set(fixRow, { opacity: 1 });
    if (progress) gsap.set(progress, { scaleX: 1 });
    if (rail) gsap.set(rail, { scaleY: 1 });
    if (wave) gsap.set(wave, { '--energy': 0 });
    paint();

    // A six-second explanation runs in place: no pin, scroll scrub or infinite loop.
    const timeline = gsap.timeline({ paused: true, onUpdate: paint });
    timeline.to(state, { t: 0.3332, duration: 2.2, ease: 'none' });
    timeline.to(state, { t: 0.6665, duration: 2.2, ease: 'none' });
    timeline.to(state, { t: 0.9999, duration: 1.2, ease: EXPO });
    ScrollTrigger.create({
      trigger: stage ?? pin,
      start: 'top 78%',
      end: 'bottom top+=80',
      onEnter: () => {
        if (timeline.progress() < 1) timeline.play();
      },
      onEnterBack: () => {
        if (timeline.progress() < 1) timeline.play();
      },
      onLeave: () => timeline.pause(),
      onLeaveBack: () => timeline.pause(),
    });
    const replay = q<HTMLButtonElement>('[data-flow-replay]');
    if (replay) {
      const restart = () => {
        state.t = 0;
        paint();
        timeline.restart();
      };
      replay.addEventListener('click', restart);
      teardown.push(() => replay.removeEventListener('click', restart));
    }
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
      // Starts after the arc so the eye follows ring → number; power2 keeps early digits readable.
      timeline.to(
        counter,
        {
          value: target,
          duration: 1.2,
          ease: 'power2.out',
          onUpdate: () => (value.textContent = String(Math.round(counter.value))),
        },
        0.25,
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

    let frame = 0;
    const motionContext = gsap.context(() => undefined, quiz);
    const react = (event: Event) => {
      const option = (event.target as El | null)?.closest?.<El>('.vocab-option');
      if (!option || option.hasAttribute('disabled')) return;
      // Angular owns the answer state; animate once the microtask that swaps it in has run.
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() =>
        motionContext.add(() => {
          const feedback = quiz.querySelector<El>('[data-quiz-feedback]');
          if (feedback) {
            gsap.fromTo(
              feedback,
              { opacity: 0, y: 10, scale: 0.985 },
              { opacity: 1, y: 0, scale: 1, duration: 0.22, ease: EXPO, overwrite: true },
            );
          }
          const answered = quiz.querySelector<El>(
            '.vocab-option.is-wrong, .vocab-option.is-correct',
          );
          if (answered)
            gsap.fromTo(
              answered,
              { scale: 0.98 },
              { scale: 1, duration: 0.18, ease: EXPO, overwrite: true },
            );
        }),
      );
    };

    // Exit animation on the "next" button: collapse the feedback before Angular swaps it out.
    const onNext = (event: Event) => {
      const button = (event.target as El | null)?.closest?.<El>('.vocab-next');
      if (!button) return;
      const feedback = quiz.querySelector<El>('[data-quiz-feedback]');
      if (feedback) {
        gsap.to(feedback, {
          opacity: 0,
          y: -6,
          scale: 0.98,
          duration: 0.22,
          ease: 'power2.in',
          overwrite: true,
        });
      }
    };

    quiz.addEventListener('click', react);
    quiz.addEventListener('click', onNext);
    teardown.push(() => {
      quiz.removeEventListener('click', react);
      quiz.removeEventListener('click', onNext);
      cancelAnimationFrame(frame);
      motionContext.revert();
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
