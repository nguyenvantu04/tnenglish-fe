const fs = require('fs');
const vi = {
  hub: {
    eyebrow: 'Từ vựng mới',
    title: 'Học từ vựng',
    subtitle: 'Chọn bộ từ và nhóm từ, rồi bắt đầu Flashcard hoặc Reverse. Các chế độ khác chưa mở.',
    search: 'Tìm bộ từ',
    all: 'Tất cả',
    dueCta: 'Ôn due hôm nay',
    statsUnavailable: 'Thống kê tiến độ cá nhân chưa có API ở lát cắt này. Không hiện số giả.',
    more: 'Phần khác',
    learned: 'Đã học',
    gamesDisabled: 'Trò chơi chưa mở',
    readingDisabled: 'Đọc hiểu chưa mở',
    unavailableNote:
      'Games và Reading không điều hướng tới trang thành công giả. Learned chờ checkpoint sau.',
    empty: 'Không có bộ từ phù hợp.',
  },
  collection: { empty: 'Bộ này chưa có nhóm từ.' },
  wordset: {
    progressUnavailable: 'Tiến độ từng từ không nằm trong payload catalog hiện tại.',
    setup: 'Chọn chế độ',
    audioAvailable: 'Có audio sau khi mở đáp án trong phiên.',
    empty: 'Nhóm từ chưa có từ.',
  },
  setup: {
    title: 'Chọn chế độ học',
    mode: 'Chế độ',
    intent: 'Mục đích',
    start: 'Bắt đầu',
    modeLater: 'Chưa có gameplay. Không mở phiên giả.',
    limitNote:
      'CRAM chỉ xáo tối đa 500 từ nguồn. AGAIN tối đa 3 lần vẫn là provisional, chưa audit parity.',
    cramCap: 'CRAM không cập nhật lịch SRS và không có preview điểm.',
  },
  modes: {
    FLASHCARD: 'Flashcard',
    REVERSE: 'Ngược',
    TYPING: 'Gõ từ',
    DICTATION: 'Chính tả',
    CLOZE: 'Điền chỗ',
    LISTENING: 'Nghe',
  },
  player: {
    reveal: 'Mở đáp án',
    play: 'Nghe',
    complete: 'Hoàn thành',
    completed: 'Phiên đã hoàn thành.',
    leave: 'Rời phiên',
    leaveConfirm: 'Rời phiên này? Phần chưa xong sẽ được đánh dấu abandon.',
    leaveYes: 'Rời',
    leaveNo: 'Ở lại',
    conflict:
      'Phiên đã thay đổi. Tải lại trước khi ghi tiếp. Không tạo event mới để vượt conflict.',
    reload: 'Tải lại phiên',
    retry: 'Thử lại cùng sự kiện',
    expired: 'Phiên hết hạn. Không còn prompt.',
    summary: '{{completed}}/{{total}}, reinforcement {{reinforcement}}',
    phase: {
      IDLE: 'Sẵn sàng',
      QUESTION: 'Câu hỏi',
      REVEALED: 'Đã mở',
      READY_TO_COMPLETE: 'Sẵn sàng kết thúc',
      SUBMITTING: 'Đang gửi',
      ERROR: 'Lỗi',
      CONFLICT: 'Xung đột',
      EXPIRED: 'Hết hạn',
      UNAUTHORIZED: 'Cần đăng nhập',
      PAYWALL: 'Cần quyền',
      MAINTENANCE: 'Bảo trì',
      COMPLETED: 'Xong',
      ABANDONED: 'Đã rời',
    },
    ratings: { AGAIN: '1 Quên', HARD: '2 Khó', GOOD: '3 Tốt', EASY: '4 Dễ' },
  },
  scope: {
    learnedTitle: 'Đã học',
    learnedBody: 'Trang đã học nằm ở checkpoint sau. Lát cắt này không giả lập số liệu.',
    reviewTitle: 'Ôn tập',
    reviewBody: 'Hàng đợi ôn tập riêng chưa mở. Dùng Ôn due nếu backend cho phép DAILY_DUE.',
    gamesTitle: 'Trò chơi',
    gamesBody: 'Bốn trò chơi chưa được triển khai. Đây không phải trang chơi thành công.',
  },
  errors: {
    login: 'Cần đăng nhập để học.',
    premium: 'Nội dung này cần Premium hoặc tài khoản không được phép.',
    generic: 'Không tải được. Bạn có thể thử lại.',
    writesDisabled: 'Ghi từ vựng đang tắt. Đây là bảo trì, không phải phiên học giả.',
  },
  common: { back: 'Quay lại', loading: 'Đang tải' },
};
const en = {
  hub: {
    eyebrow: 'New vocabulary',
    title: 'Study vocabulary',
    subtitle:
      'Pick a collection and word set, then start Flashcard or Reverse. Other modes are not open.',
    search: 'Search collections',
    all: 'All',
    dueCta: 'Review due today',
    statsUnavailable: 'Personal progress stats have no API in this slice. Counts are not invented.',
    more: 'More',
    learned: 'Learned',
    gamesDisabled: 'Games not open',
    readingDisabled: 'Reading not open',
    unavailableNote:
      'Games and Reading do not navigate to a fake success page. Learned waits for a later checkpoint.',
    empty: 'No matching collections.',
  },
  collection: { empty: 'This collection has no word sets.' },
  wordset: {
    progressUnavailable: 'Per-word progress is not in the current catalog payload.',
    setup: 'Choose mode',
    audioAvailable: 'Audio is available after reveal in a session.',
    empty: 'This word set has no words.',
  },
  setup: {
    title: 'Choose a study mode',
    mode: 'Mode',
    intent: 'Intent',
    start: 'Start',
    modeLater: 'No gameplay yet. This does not open a fake session.',
    limitNote:
      'CRAM shuffles at most 500 source ids. AGAIN max 3 is still provisional and unaudited.',
    cramCap: 'CRAM does not update the SRS schedule and has no rating preview.',
  },
  modes: {
    FLASHCARD: 'Flashcard',
    REVERSE: 'Reverse',
    TYPING: 'Typing',
    DICTATION: 'Dictation',
    CLOZE: 'Cloze',
    LISTENING: 'Listening',
  },
  player: {
    reveal: 'Reveal',
    play: 'Play',
    complete: 'Complete',
    completed: 'Session completed.',
    leave: 'Leave session',
    leaveConfirm: 'Leave this session? Unfinished work will be marked abandoned.',
    leaveYes: 'Leave',
    leaveNo: 'Stay',
    conflict:
      'The session changed. Reload before writing again. A new event id will not bypass the conflict.',
    reload: 'Reload session',
    retry: 'Retry the same event',
    expired: 'Session expired. The prompt is hidden.',
    summary: '{{completed}}/{{total}}, reinforcement {{reinforcement}}',
    phase: {
      IDLE: 'Ready',
      QUESTION: 'Question',
      REVEALED: 'Revealed',
      READY_TO_COMPLETE: 'Ready to complete',
      SUBMITTING: 'Sending',
      ERROR: 'Error',
      CONFLICT: 'Conflict',
      EXPIRED: 'Expired',
      UNAUTHORIZED: 'Sign in required',
      PAYWALL: 'Access required',
      MAINTENANCE: 'Maintenance',
      COMPLETED: 'Done',
      ABANDONED: 'Left',
    },
    ratings: { AGAIN: '1 Again', HARD: '2 Hard', GOOD: '3 Good', EASY: '4 Easy' },
  },
  scope: {
    learnedTitle: 'Learned',
    learnedBody: 'The learned page is a later checkpoint. This slice does not invent counts.',
    reviewTitle: 'Review',
    reviewBody: 'A separate review queue is not open. Use due review when DAILY_DUE is available.',
    gamesTitle: 'Games',
    gamesBody: 'The four games are not implemented. This is not a successful game page.',
  },
  errors: {
    login: 'Sign in to study.',
    premium: 'This content needs Premium or the account cannot access it.',
    generic: 'Could not load. You can retry.',
    writesDisabled: 'Vocabulary writes are off. This is maintenance, not a fake session.',
  },
  common: { back: 'Back', loading: 'Loading' },
};
for (const [file, block] of [
  ['public/i18n/vi.json', vi],
  ['public/i18n/en.json', en],
]) {
  const text = fs.readFileSync(file, 'utf8').trimEnd();
  if (text.includes('"vocabNext"')) {
    console.log('skip', file);
    continue;
  }
  const idx = text.lastIndexOf('}');
  const inserted =
    text.slice(0, idx).replace(/\s*$/, '') +
    ',\n  "vocabNext": ' +
    JSON.stringify(block, null, 2).split('\n').join('\n  ') +
    '\n}\n';
  try {
    JSON.parse(inserted);
  } catch (error) {
    throw new Error('Invalid i18n JSON for ' + file + ': ' + error);
  }
  fs.writeFileSync(file, inserted);
  console.log('patched', file);
}
