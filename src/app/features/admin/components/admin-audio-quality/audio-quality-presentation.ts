export interface AudioIssueData {
  sentence: number;
  code: string;
  detail: string;
}

/** Keep report indices/counts intact: confirmation must refer to the original issue. */
export function describeAudioIssue(raw: AudioIssueData) {
  const detail = raw.detail ?? '';
  const location = /\bsentences? (\d+)(?:-(\d+))?(?=\s|$)/u.exec(detail);
  const start = raw.sentence > 0 ? raw.sentence : Number(location?.[1] ?? 0);
  const end = raw.sentence > 0 ? start : Number(location?.[2] ?? start);
  const valid = Number.isSafeInteger(start) && start > 0 && Number.isSafeInteger(end) && end >= start;
  const sentence = valid && start === end ? start : null;
  const code = raw.code === 'ALIGNMENT_REVIEW' ? detail.split(':', 1)[0] : raw.code;
  const keys: Record<string, string> = {
    WEAK_EXPRESSION_ALIGNMENT: 'weakAlignment',
    DISCONTINUOUS_EXPRESSION_ALIGNMENT: 'discontinuousAlignment',
    UNALIGNED_EXPRESSION: 'unalignedExpression',
    UNSUPPORTED_EXPRESSION: 'unsupportedExpression',
    AMBIGUOUS_SPOKEN_FORM: 'ambiguousExpression',
    ACTIVE_AUDIO_AT_START: 'startBoundary', ACTIVE_AUDIO_AT_END: 'endBoundary',
    SENTENCE_OVERLAP: 'sentenceOverlap', WORD_TIMING_MISSING: 'missingWords',
    INCOMPLETE_TEXT_COVERAGE: 'textCoverage', NO_CONTENT_ENERGY: 'silentSegment',
    PCM_UNAVAILABLE: 'missingAudio', MEDIA_HASH_UNAVAILABLE: 'missingAudio',
    EMPTY_TRANSCRIPT: 'missingTranscript', INVALID_BOUNDS: 'invalidBounds',
    WORD_OUTSIDE_BOUNDS: 'wordOutside', WORD_TIMING_OVERLAP: 'wordOverlap',
    NO_SPOKEN_CONTENT: 'noSpokenContent', LOW_ALIGNMENT_CONFIDENCE: 'lowConfidence',
    ALIGNMENT_FALLBACK: 'fallback', FORCED_ALIGNMENT_DISABLED: 'notVerified',
    ALIGNMENT_NOT_VERIFIED: 'notVerified', STORED_SENTENCE_COUNT_CHANGED: 'sentenceCountChanged',
    STORED_WINDOW_CUTS_ALIGNED_CONTENT: 'storedCuts', STORED_WORD_TIMING_INCOMPLETE: 'storedWords',
    TRANSCRIPT_TAIL_REMOVED_REQUIRES_REVIEW: 'tailRemoved',
    JOINT_READING_SEARCH_REQUIRES_REVIEW: 'readingSearch', READING_SEARCH_LIMIT: 'readingSearch',
    SENTENCE_STABILITY_UNVERIFIED: 'proposalUnstable', SENTENCE_ALIGNMENT_UNSTABLE: 'proposalUnstable',
    SENTENCE_BOUNDARY_UNVERIFIED: 'proposalBoundaryUnverified',
    SENTENCE_START_UNVERIFIED: 'proposalStartUnverified', SENTENCE_END_UNVERIFIED: 'proposalEndUnverified',
    SENTENCE_VAD_UNAVAILABLE: 'proposalVadUnavailable', SENTENCE_SPEECH_UNVERIFIED: 'proposalSpeechUnverified',
  };
  const expression = /^([A-Z_]+): sentence \d+\s+(.+)$/u.exec(detail)?.[2]
    ?? (raw.code === 'UNSUPPORTED_EXPRESSION' ? detail : '');
  return {
    sentence,
    range: valid && start !== end ? { start, end } : null,
    expression,
    messageKey: 'audioQuality.' + (keys[code] ?? (raw.code === 'ALIGNMENT_REVIEW' ? 'alignmentHelp' : 'timingHelp')),
  };
}

/** Presentation hint only. The server's reviewable flag remains the approval authority. */
export function isListeningReviewIssue(issue: AudioIssueData): boolean {
  if (['ACTIVE_AUDIO_AT_START', 'ACTIVE_AUDIO_AT_END', 'UNSUPPORTED_EXPRESSION',
    'WORD_TIMING_MISSING', 'INCOMPLETE_TEXT_COVERAGE', 'NO_CONTENT_ENERGY'].includes(issue.code)) {
    return issue.sentence > 0;
  }
  return issue.code === 'ALIGNMENT_REVIEW' &&
    /^(JOINT_READING_SEARCH_REQUIRES_REVIEW|READING_SEARCH_LIMIT: .+|(WEAK_EXPRESSION_ALIGNMENT|DISCONTINUOUS_EXPRESSION_ALIGNMENT|UNALIGNED_EXPRESSION|AMBIGUOUS_SPOKEN_FORM|UNSUPPORTED_EXPRESSION|STORED_WINDOW_CUTS_ALIGNED_CONTENT|STORED_WORD_TIMING_INCOMPLETE): sentence [1-9][0-9]* .+|(LOW_ALIGNMENT_CONFIDENCE|ALIGNMENT_FALLBACK): sentences [1-9][0-9]*-[1-9][0-9]*)$/.test(issue.detail ?? '');
}

/** Old servers only returned up to five codes: never infer a total from that string. */
export function audioPublishMessage(message: unknown, translate: (key: string, params?: Record<string, unknown>) => string): string | null {
  if (typeof message !== 'string') return null;
  if (/^(?:Cần duyệt căn âm:|Cần kiểm tra lời đọc và mốc câu trước khi xuất bản\.)/u.test(message)) {
    const total = /^Cần kiểm tra lời đọc và mốc câu trước khi xuất bản\. Có (\d+) mục cần kiểm tra\./u.exec(message)?.[1];
    return translate('audioQuality.publishBlocked') + ' ' + (total ? translate('audioQuality.reviewCount', { count: Number(total) }) + '. ' : '') + translate('audioQuality.publishNext');
  }
  if (/^(?:Thiếu báo cáo|Báo cáo (?:căn âm|đã đổi)|Audio đã (?:thay đổi|đổi)|Nội dung (?:đã thay đổi|hoặc mốc câu đã đổi)|Không (?:đọc được audio|xác minh được audio)|Chưa xác nhận được lời đọc và mốc câu)/u.test(message)) {
    return translate('audioQuality.unverified') + ' ' + translate('audioQuality.publishNext');
  }
  return null;
}
