import { DEFAULT_PRE_ROLL_SEC, DEFAULT_TAIL_SEC, paddedSegmentBounds } from './segment-padding';

/**
 * Hợp đồng BE ↔ FE cho cửa sổ phát.
 *
 * Backend sinh `start_time`/`end_time` cho từng câu (đã siết về biên lời nói, câu #1 giữ
 * `start = 0` để GIỮ INTRO). Frontend phải KHÔNG phát lấn sang câu kề, cũng không bỏ mất
 * phần đầu/cuối của chính câu đó.
 *
 * Số liệu dưới đây là mốc THẬT lấy từ DB sau migration (lesson 28 "Daily Dictation 4").
 *
 * <p>LƯU Ý QUY ƯỚC: `gapBeforeSec`/`gapAfterSec` là KHOẢNG TRỐNG (giây), KHÔNG phải mốc
 * tuyệt đối. Truyền nhầm mốc tuyệt đối sẽ làm clamp không chạy (xem test cuối).
 */
describe('segment-padding — hợp đồng BE ↔ FE', () => {
	/** lesson 28 sau migration: #1 giữ intro (bắt đầu 0), #1→#2 liền kề (gap 0). */
	const lesson28 = [
		{ start: 0.0, end: 14.72 },
		{ start: 14.72, end: 17.28 },
		{ start: 18.5, end: 24.26 },
	];

	function windowsFor(sentences: { start: number; end: number }[]) {
		return sentences.map((s, i) =>
			paddedSegmentBounds(
				s.start,
				s.end,
				DEFAULT_PRE_ROLL_SEC,
				DEFAULT_TAIL_SEC,
				i > 0 ? s.start - sentences[i - 1].end : Number.NaN,
				i < sentences.length - 1 ? sentences[i + 1].start - s.end : Number.NaN,
			),
		);
	}

	it('câu #1 giữ intro nên cửa sổ phát bắt đầu từ 0 (không cắt nhạc/tiêu đề)', () => {
		const windows = windowsFor(lesson28);
		expect(windows[0].seekFrom).toBe(0);
	});

	it('KHÔNG câu nào phát lấn sang câu kề', () => {
		const windows = windowsFor(lesson28);
		for (let i = 0; i + 1 < windows.length; i++) {
			expect(windows[i].stopAt).toBeLessThanOrEqual(windows[i + 1].seekFrom + 1e-9);
		}
	});

	it('câu #1 → #2 liền kề (gap = 0) ⇒ KHÔNG nới tail, dừng đúng mốc từ cuối', () => {
		const windows = windowsFor(lesson28);
		expect(windows[0].stopAt).toBeCloseTo(14.72, 6);
	});

	it('khoảng nới không bao giờ vượt nửa khoảng trống thật', () => {
		const sentences = [
			{ start: 0.0, end: 10.0 },
			{ start: 10.2, end: 14.0 }, // khoảng trống 0.20s → nới tối đa 0.10s
		];
		const windows = windowsFor(sentences);
		expect(windows[0].stopAt).toBeLessThanOrEqual(10.0 + 0.1 + 1e-9);
		expect(windows[1].seekFrom).toBeGreaterThanOrEqual(10.2 - 0.1 - 1e-9);
	});

	it('mốc từ chồng lấn (nhiễu ASR) ⇒ khoảng nới bằng 0, không lẫn câu kề', () => {
		// lesson 25 có 1 cặp chồng lấn thật: từ cuối câu trước dứt SAU khi từ đầu câu sau bắt đầu.
		const sentences = [
			{ start: 0.0, end: 23.38 },
			{ start: 22.74, end: 30.0 },
		];
		const windows = windowsFor(sentences);
		expect(windows[0].stopAt).toBeCloseTo(23.38, 6);
		expect(windows[1].seekFrom).toBeCloseTo(22.74, 6);
	});

	it('NaN ⇒ dùng trọn tail — đây là cách BIÊN dùng cho câu đầu/câu cuối', () => {
		// Page (dictation-practice-page.ts) là NGUỒN SỰ THẬT DUY NHẤT: nó tự gọi util này với
		// gapBefore=NaN ở câu đầu và gapAfter=NaN ở câu cuối ⇒ dùng trọn 0.10/0.40.
		// Đo bằng audio thật: mốc kết thúc từ của Whisper SỚM hơn tiếng nói thật ~0.1–0.40s
		// (Daily Dictation 6: 2/12 câu còn tiếng nói 0.30–0.40s ngay sau mốc). Tail 0.05s
		// làm từ cuối bị cụt ⇒ người học nghe "chưa hết câu đã dừng".
		expect(DEFAULT_TAIL_SEC).toBeGreaterThanOrEqual(0.3);
		const bounds = paddedSegmentBounds(10.0, 20.0);
		expect(bounds.stopAt).toBeCloseTo(20.0 + DEFAULT_TAIL_SEC, 6);
		expect(bounds.seekFrom).toBeCloseTo(10.0 - DEFAULT_PRE_ROLL_SEC, 6);
	});
});
