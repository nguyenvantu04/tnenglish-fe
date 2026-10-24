import { DEFAULT_PRE_ROLL_SEC, DEFAULT_TAIL_SEC, paddedSegmentBounds } from './segment-padding';

describe('paddedSegmentBounds', () => {
	it('nới cửa sổ về trước và về sau', () => {
		const bounds = paddedSegmentBounds(10, 20);
		expect(bounds.seekFrom).toBeCloseTo(10 - DEFAULT_PRE_ROLL_SEC, 6);
		expect(bounds.stopAt).toBeCloseTo(20 + DEFAULT_TAIL_SEC, 6);
	});

	it('không xuống dưới 0 khi câu bắt đầu ở đầu audio', () => {
		const bounds = paddedSegmentBounds(0.1, 5);
		expect(bounds.seekFrom).toBe(0);
	});

	it('không nới khi pre-roll và tail bằng 0', () => {
		const bounds = paddedSegmentBounds(10, 20, 0, 0);
		expect(bounds.seekFrom).toBe(10);
		expect(bounds.stopAt).toBe(20);
	});

	it('bỏ qua giá trị âm hoặc NaN', () => {
		const bounds = paddedSegmentBounds(10, 20, -5, -5);
		expect(bounds.seekFrom).toBe(10);
		expect(bounds.stopAt).toBe(20);

		const invalid = paddedSegmentBounds(Number.NaN, Number.NaN);
		expect(invalid.seekFrom).toBe(0);
		expect(invalid.stopAt).toBe(0);
	});
});
