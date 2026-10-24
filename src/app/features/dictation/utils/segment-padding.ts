/**
 * Nới cửa sổ phát của một câu dictation.
 *
 * <p>VÌ SAO CẦN: cửa sổ phát nên rộng hơn cửa sổ lời nói một chút để tai người học
 * kịp bắt âm đầu và không bị cắt phựt ở âm cuối. Nhưng nới quá tay thì câu này phát
 * lẫn tiếng câu kề.
 *
 * <p>ĐO TRÊN DỮ LIỆU THẬT CỦA DỰ ÁN (7 lesson, 93 câu; ground truth = {@code words[]}
 * của Groq Whisper) khi mốc câu vẫn lấy từ {@code segments[]} và nới cố định 0.30/0.30:
 * <ul>
 *   <li><b>93/93 câu (100%)</b> phát thừa âm đuôi, trung vị +0.32 s, cực đại +10.62 s;</li>
 *   <li>13 cặp câu phát lấn tiếng của nhau;</li>
 *   <li>8/93 câu bị cắt mất âm cuối, nặng nhất −1.27 s;</li>
 *   <li>trên các lesson đi đường caption: mất âm đầu tới +5.88 s.</li>
 * </ul>
 * Nguyên nhân chính là <b>mốc câu lỏng</b> (lấy từ {@code segments[]}), không phải khoảng nới.
 * Backend nay đã siết mốc câu về đúng biên từ (xem {@code SentenceBoundaryRefiner}),
 * nên khoảng nới chỉ cần rất nhỏ — giữ 0.30 s sẽ tái tạo đúng lỗi "thừa âm đuôi".
 *
 * <p>Vì vậy hằng số được hạ về {@link DEFAULT_PRE_ROLL_SEC} / {@link DEFAULT_TAIL_SEC}
 * và còn được CO LẠI theo khoảng trống thật giữa hai câu khi caller truyền vào
 * {@code gapBeforeSec}/{@code gapAfterSec} ⇒ không bao giờ phát lấn sang câu kề.
 */

/** Nới sớm tối đa trước mốc câu để không cắt mất âm đầu (giây). */
export const DEFAULT_PRE_ROLL_SEC = 0.1;

/**
 * Dừng muộn tối đa sau mốc câu để không nuốt mất âm cuối (giây).
 *
 * <p><b>ĐO BẰNG AUDIO THẬT</b> (Daily Dictation 6, 13 câu, quét biên độ từng 50 ms): mốc kết thúc
 * TỪ mà Whisper trả về SỚM hơn tiếng nói thật ~0.1–0.40 s — 2/12 câu còn tiếng nói 0.30–0.40 s
 * ngay sau mốc. Với tail 0.05 s thì từ cuối bị cụt đúng bằng lượng đó (người học nghe
 * "chưa hết câu đã dừng").
 *
 * <p>Khoảng trống thật giữa các câu đo được 0.44–1.22 s ⇒ 0.40 s là đủ che phần hụt mà vẫn không
 * lấn câu kề, vì giá trị luôn bị co xuống {@code gap/2} khi caller truyền khoảng trống.
 */
export const DEFAULT_TAIL_SEC = 0.4;

/** Cửa sổ phát thực tế sau khi nới. */
export interface PaddedSegmentBounds {
	/** Mốc bắt đầu phát (đã nới về trước, không nhỏ hơn 0). */
	seekFrom: number;
	/** Mốc dừng phát (đã nới về sau). */
	stopAt: number;
}

/**
 * Tính cửa sổ phát đã nới cho một câu.
 *
 * @param start Mốc bắt đầu của câu (giây).
 * @param end Mốc kết thúc của câu (giây).
 * @param preRollSec Dịch sớm bao nhiêu giây; âm/bằng 0 ⇒ không dịch.
 * @param tailSec Dừng muộn bao nhiêu giây; âm/bằng 0 ⇒ không dịch.
 * @param gapBeforeSec Khoảng trống tới câu TRƯỚC (giây); bỏ qua/NaN ⇒ dùng nguyên `preRollSec`.
 * @param gapAfterSec Khoảng trống tới câu SAU (giây); bỏ qua/NaN ⇒ dùng nguyên `tailSec`.
 * @returns Cửa sổ phát thực tế.
 */
export function paddedSegmentBounds(
	start: number,
	end: number,
	preRollSec: number = DEFAULT_PRE_ROLL_SEC,
	tailSec: number = DEFAULT_TAIL_SEC,
	gapBeforeSec: number = Number.NaN,
	gapAfterSec: number = Number.NaN,
): PaddedSegmentBounds {
	const safeStart = Math.max(0, Number.isFinite(start) ? start : 0);
	const safeEnd = Math.max(safeStart, Number.isFinite(end) ? end : safeStart);
	const pre = Math.max(0, Number.isFinite(preRollSec) ? preRollSec : 0);
	const tail = Math.max(0, Number.isFinite(tailSec) ? tailSec : 0);
	// Cửa sổ rỗng (end <= start) thì không nới tail — tránh dừng muộn hơn cả điểm bắt đầu.
	const hasWindow = safeEnd > safeStart;

	// Không bao giờ nới quá NỬA khoảng trống tới câu kề ⇒ hai cửa sổ không chồng nhau.
	const effectivePre = clampToHalfGap(pre, gapBeforeSec);
	const effectiveTail = clampToHalfGap(tail, gapAfterSec);

	return {
		seekFrom: Math.max(0, safeStart - effectivePre),
		stopAt: hasWindow ? safeEnd + effectiveTail : safeEnd,
	};
}

/** Co khoảng nới xuống không quá nửa khoảng trống thật; NaN/âm ⇒ giữ nguyên `wanted`. */
function clampToHalfGap(wanted: number, gap: number): number {
	if (!Number.isFinite(gap) || gap <= 0) {
		return Number.isFinite(gap) ? 0 : wanted;
	}
	return Math.min(wanted, gap / 2);
}
