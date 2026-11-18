import { describe, expect, it } from 'vitest';
import { cleanSelectedWord, normalizeWordKey } from '../services/wordlist-store';
import { WordCaptureService, isCapturableWord, trimContext } from './word-capture.service';
import { wordBoundsAt } from './word-capture.directive';

describe('word capture helpers', () => {
  it('cleans highlighted text like the backend normalizer', () => {
    expect(cleanSelectedWord('  “Hello,  world!” ')).toBe('Hello, world');
    expect(cleanSelectedWord('Don’t')).toBe("Don't");
    expect(normalizeWordKey('Well-known.')).toBe('well-known');
    expect(cleanSelectedWord('...')).toBe('');
  });

  it('rejects whole sentences, numbers and punctuation', () => {
    expect(isCapturableWord('ambiguous')).toBe(true);
    expect(isCapturableWord('take it for granted')).toBe(true);
    expect(isCapturableWord('one two three four five six seven')).toBe(false);
    expect(isCapturableWord('2026')).toBe(false);
    expect(isCapturableWord('')).toBe(false);
  });

  it('extracts the sentence that contains the word', () => {
    const text = 'I came home late. The answer was ambiguous at best! Then I slept.';
    expect(trimContext(text, 'ambiguous')).toBe('The answer was ambiguous at best!');
    expect(trimContext('ambiguous', 'ambiguous')).toBeNull();
    expect(trimContext(null, 'x')).toBeNull();
  });
});

describe('WordCaptureService', () => {
  it('opens only for capturable words and closes cleanly', () => {
    const service = new WordCaptureService();
    expect(service.open({ word: '!!!', source: 'DICTATION' })).toBe(false);
    expect(service.state()).toBeNull();

    expect(
      service.open({ word: ' Resilient, ', source: 'DICTATION', context: 'She is resilient, truly.', mode: 'menu' }),
    ).toBe(true);
    expect(service.state()).toMatchObject({ word: 'Resilient', source: 'DICTATION', mode: 'menu' });

    service.expand();
    expect(service.state()?.mode).toBe('card');
    service.close();
    expect(service.state()).toBeNull();
  });

  it('menu starts with "save", which opens the save card instead of saving immediately', () => {
    const service = new WordCaptureService();
    service.open({ word: 'ambiguous', source: 'READING', mode: 'menu' });
    const [first] = service.actions();
    expect(first.id).toBe('save-to-wordlist');
    service.runAction(first);
    expect(service.state()?.mode).toBe('card');
  });

  it('lets later features register extra menu items in order', () => {
    const service = new WordCaptureService();
    let ran = '';
    const unregister = service.registerAction({
      id: 'dictionary',
      labelKey: 'x',
      icon: 'search',
      order: 10,
      run: (state) => {
        ran = state.word;
      },
    });
    expect(service.actions().map((a) => a.id)).toEqual(['save-to-wordlist', 'dictionary']);
    service.open({ word: 'cat', source: 'OTHER', mode: 'menu' });
    service.runAction(service.actions()[1]);
    expect(ran).toBe('cat');
    expect(service.state()).toBeNull();
    unregister();
    expect(service.actions()).toHaveLength(1);
  });
});

describe('wordBoundsAt', () => {
  it('finds the clicked word and ignores punctuation/space', () => {
    const text = "Don't stop, well-known 'hero'.";
    const word = (i: number) => {
      const b = wordBoundsAt(text, i);
      return b ? text.slice(b.start, b.end) : null;
    };
    expect(word(1)).toBe("Don't");
    expect(word(5)).toBe("Don't");
    expect(word(16)).toBe('well-known');
    expect(word(25)).toBe('hero');
    expect(word(10)).toBe('stop');
    expect(word(11)).toBeNull();
  });
});
