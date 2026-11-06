import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router } from '@angular/router';
import { Title } from '@angular/platform-browser';
import { TranslocoService } from '@jsverse/transloco';
import { of } from 'rxjs';

import { DictationPracticePageComponent } from './dictation-practice-page';
import { DictationService } from '../../services/dictation.service';
import { DictationSentenceResponse } from '../../dto/dictation-lesson.dto';

/**
 * Kiểm tra các quy tắc toán học của màn chép chính tả.
 *
 * <p>Điểm quan trọng nhất: số từ phía FE phải khớp ĐÚNG số từ backend chấm
 * điểm (DictationScorer.normalizeWords). Nếu lệch, giao diện hiển thị "x/N từ"
 * với số từ thực tế khác nhau, và các chip từ lệch vị trí so với danh sách diff
 * mà backend trả về.
 */
describe('DictationPracticePageComponent', () => {
  let component: DictationPracticePageComponent;

  const sentence = (over: Partial<DictationSentenceResponse> = {}): DictationSentenceResponse => ({
    id: 1,
    orderIndex: 0,
    startTime: 0,
    endTime: 5,
    audioUrl: null,
    transcript: null,
    wordCount: null,
    createdAt: '2026-01-01T00:00:00Z',
    ...over,
  });

  beforeEach(async () => {
    localStorage.clear();

    await TestBed.configureTestingModule({
      imports: [DictationPracticePageComponent],
      providers: [
        {
          provide: ActivatedRoute,
          useValue: {
            snapshot: { paramMap: { get: () => null } },
            // component giờ nghe paramMap để nạp lại khi đổi bài (bấm card gợi ý)
            paramMap: of({ get: () => null }),
          },
        },
        { provide: Router, useValue: { navigate: vi.fn() } },
        {
          provide: DictationService,
          useValue: { getById: () => of({ data: null }), submitSentence: () => of({ data: null }) },
        },
        { provide: Title, useValue: { setTitle: vi.fn() } },
        {
          provide: TranslocoService,
          useValue: { translate: (key: string) => key },
        },
      ],
    }).compileComponents();

    component = TestBed.createComponent(DictationPracticePageComponent).componentInstance;
  });

  it('toggles the subtitle rail without changing the selected tab and restores its preference', () => {
    component.activeTab.set('tips');
    component.toggleRail();
    expect(component.railCollapsed()).toBe(true);
    expect(component.activeTab()).toBe('tips');
    expect(localStorage.getItem('dictation_rail_collapsed')).toBe('true');
    const restored = TestBed.createComponent(DictationPracticePageComponent).componentInstance;
    expect(restored.railCollapsed()).toBe(true);
    component.toggleRail();
    expect(component.railCollapsed()).toBe(false);
    expect(localStorage.getItem('dictation_rail_collapsed')).toBe('false');
  });

  it('can toggle the subtitle rail when storage is blocked', () => {
    const storage = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('Storage blocked');
    });
    try {
      expect(() => component.toggleRail()).not.toThrow();
      expect(component.railCollapsed()).toBe(true);
    } finally {
      storage.mockRestore();
    }
  });

  it('counts completed sentences independently of the current sentence position', () => {
    component.sentences.set(
      Array.from({ length: 13 }, (_, index) =>
        sentence({ id: index + 1, transcript: index === 0 ? 'Completed sentence' : null }),
      ),
    );
    component.currentIndex.set(12);
    expect(component.progress()).toBe('13/13');
    expect(component.completedCount()).toBe(1);
    expect(component.overallProgressPercentage()).toBe(8);
  });

  describe('tách từ khớp backend', () => {
    it('tách "U.S." thành 2 từ như backend (dấu chấm thành khoảng trắng)', () => {
      component.sentences.set([sentence({ transcript: 'The U.S. economy grows' })]);
      component.currentIndex.set(0);

      expect(component.targetWordTokens().length).toBe(5);
      expect(component.targetWordTokens().map((t) => t.normalized)).toEqual([
        'the',
        'u',
        's',
        'economy',
        'grows',
      ]);
    });

    it('không tách "don\'t" (dấu nháy đơn chỉ bị bỏ, không ngắt từ)', () => {
      component.sentences.set([sentence({ transcript: "I don't know" })]);

      expect(component.targetWordTokens().length).toBe(3);
      expect(component.targetWordTokens().map((t) => t.normalized)).toEqual(['i', 'dont', 'know']);
    });

    it('tách "e-mail" thành 2 từ như backend', () => {
      component.sentences.set([sentence({ transcript: 'Send an e-mail today' })]);

      expect(component.targetWordTokens().length).toBe(5);
    });

    it('giữ nguyên chữ hoa trong phần hiển thị', () => {
      component.sentences.set([sentence({ transcript: 'Hello Ben' })]);

      expect(component.targetWordTokens()[1].raw).toBe('Ben');
      expect(component.targetWordTokens()[1].normalized).toBe('ben');
    });
  });

  describe('đếm từ', () => {
    it('dùng wordCount của backend khi có, kể cả khi transcript đang bị ẩn', () => {
      component.sentences.set([sentence({ transcript: null, wordCount: 18 })]);

      expect(component.expectedWordCount()).toBe(18);
    });

    it('lùi về số từ đếm được khi backend cũ không gửi wordCount', () => {
      component.sentences.set([sentence({ transcript: 'one two three', wordCount: null })]);

      expect(component.expectedWordCount()).toBe(3);
    });

    it('tính tiến độ theo số từ đã gõ', () => {
      component.sentences.set([sentence({ transcript: null, wordCount: 4 })]);
      component.userTyped.set('one two');

      expect(component.typedWordCount()).toBe(2);
      expect(component.wordProgressPercentage()).toBe(50);
    });
  });

  describe('hàng chấm tiến độ khi transcript bị ẩn', () => {
    it('vẽ đủ số ô và số chấm theo wordLengths, đánh dấu từ đang gõ đầu tiên', () => {
      component.sentences.set([
        sentence({ transcript: null, wordCount: 3, wordLengths: [3, 2, 5] }),
      ]);

      expect(component.typingSlots().map((slot) => slot.dots.length)).toEqual([3, 2, 5]);
      expect(component.typingSlots()[0].isCurrent).toBe(true);
    });

    it('hiện chữ đã gõ, giữ chấm còn lại và chạy sang từ kế tiếp khi gõ dấu cách', () => {
      component.sentences.set([sentence({ transcript: null, wordCount: 2, wordLengths: [3, 5] })]);

      component.userTyped.set('ca');
      expect(component.typingSlots()[0].typedChars).toEqual(['c', 'a']);
      expect(component.typingSlots()[0].dots.length).toBe(1);
      expect(component.typingSlots()[0].isCurrent).toBe(true);

      component.userTyped.set('cat ');
      expect(component.typingSlots()[0].isCurrent).toBe(false);
      expect(component.typingSlots()[1].isCurrent).toBe(true);
      expect(component.typingSlots()[1].dots.length).toBe(5);
    });

    it('không vẽ hàng chấm khi backend cũ không gửi wordLengths', () => {
      component.sentences.set([sentence({ transcript: null, wordCount: 4 })]);

      expect(component.typingSlots()).toEqual([]);
    });

    it('tô xanh/vàng/đỏ tức thời nhờ answerWords dù transcript còn bị ẩn', () => {
      component.sentences.set([
        sentence({
          transcript: null,
          wordCount: 3,
          wordLengths: [3, 2, 3],
          answerWords: ['cat', 'on', 'mat'],
        }),
      ]);
      component.userTyped.set('cat o mxt');

      expect(component.typingSlots().map((slot) => slot.state)).toEqual([
        'correct',
        'partial',
        'wrong',
      ]);
    });

    it('hàng chip (typingSlots): câu đã qua vẫn CHE •••, bấm mới hiện từng từ', () => {
      component.sentences.set([
        sentence({
          transcript: 'We can sit here on the grass.',
          wordCount: 7,
          wordLengths: [2, 3, 3, 4, 2, 3, 5],
          answerWords: ['we', 'can', 'sit', 'here', 'on', 'the', 'grass'],
        }),
      ]);
      component.currentIndex.set(0);
      component.userTyped.set('');

      // Chưa bấm → mọi ô vẫn che ••• (đúng như chip người dùng thấy)
      const before = component.typingSlots().map((slot) => slot.display);
      expect(before.every((text) => /^•+$/.test(text))).toBe(true);

      // Bấm từ thứ 4 → chỉ từ đó hiện ra, các từ khác giữ nguyên
      component.revealWordAt(3);
      const after = component.typingSlots().map((slot) => slot.display);
      expect(after[3].toLowerCase()).toContain('here');
      expect(after[0]).toBe(before[0]);
    });
  });

  describe('gợi ý khi transcript còn bị ẩn', () => {
    beforeEach(() => {
      component.sentences.set([
        sentence({
          transcript: null,
          wordCount: 3,
          wordLengths: [3, 3, 3],
          answerWords: ['the', 'cat', 'sat'],
        }),
      ]);
    });

    it('Alt+R mở trọn từ chưa lộ đầu tiên, không chèn chữ vào ô nhập', () => {
      component.userTyped.set('the cot');

      component.hintFixFirstWrong();

      expect(component.userTyped()).toBe('the cot');
      expect(component.typingSlots()[1].isRevealed).toBe(true);
      expect(component.typingSlots()[1].display).toBe('cat');
      expect(component.isCurrentAssisted()).toBe(true);
    });

    it('Alt+H mở chữ cái đầu của từ chưa lộ, không chèn chữ vào ô nhập', () => {
      component.hintFirstLetter();

      expect(component.userTyped()).toBe('');
      expect(component.typingSlots()[0].visual).toBe('hint');
      expect(component.typingSlots()[0].display).toBe('t••');
      expect(component.isCurrentAssisted()).toBe(true);
    });

    it('bấm chip để ẩn/hiện trọn từ tại vị trí đó', () => {
      component.revealWordAt(1);

      expect(component.userTyped()).toBe('');
      expect(component.typingSlots()[1].display).toBe('cat');

      component.revealWordAt(1);

      expect(component.typingSlots()[1].display).toBe('•••');
    });

    it('Show all mở toàn bộ chip mà không chèn vào ô nhập', () => {
      component.showAllWords();

      expect(component.userTyped()).toBe('');
      expect(component.typingSlots().every((slot) => slot.visual === 'correct')).toBe(true);
      expect(component.isCurrentAssisted()).toBe(true);
    });
  });

  describe('gợi ý mở từ khi đã gõ sai', () => {
    beforeEach(() => {
      component.sentences.set([sentence({ transcript: 'the cat sat on the mat' })]);
    });

    it('Alt+R mở trọn từ sai đầu tiên, giữ nguyên bài đã gõ', () => {
      component.userTyped.set('the cat sot on the mat');

      component.hintFixFirstWrong();

      expect(component.userTyped()).toBe('the cat sot on the mat');
      expect(component.typingSlots()[2].display).toBe('sat');
      expect(component.typingSlots()[2].isRevealed).toBe(true);
    });

    it('Alt+R bỏ qua các từ đã gõ đúng và mở từ kế tiếp', () => {
      component.userTyped.set('the cat');

      component.hintFixFirstWrong();

      expect(component.typingSlots()[2].display).toBe('sat');
      expect(component.typingSlots()[3].isRevealed).toBe(false);
    });
  });

  describe('cờ đã dùng gợi ý', () => {
    it('"Mở tất cả" mở hết chip và đánh dấu đã dùng gợi ý (không điền vào ô nhập)', () => {
      component.sentences.set([
        sentence({
          transcript: 'hello world',
          wordCount: 2,
          wordLengths: [5, 5],
          answerWords: ['hello', 'world'],
        }),
      ]);

      expect(component.isCurrentAssisted()).toBe(false);

      component.showAllWords();

      expect(component.isCurrentAssisted()).toBe(true);
      expect(component.typingSlots().every((slot) => slot.isRevealed)).toBe(true);
      expect(component.userTyped()).toBe('');
    });
  });
});
