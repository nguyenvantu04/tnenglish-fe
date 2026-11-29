export interface Copy { vi: string; en: string; }
export interface Lesson {
  id: string; level: string; type: 'EMAIL' | 'DESCRIPTION' | 'OPINION';
  title: string; summary: Copy; prompt: string; points: string[];
  recipient: string; purpose: string; min: number; max: number; minutes: number;
}
export interface Suggestion { quote: string; replacement: string; category: 'grammar' | 'vocabulary'; reason: Copy; }
export interface Report {
  score: number; criteria: number[]; comments: Copy[]; summary: Copy;
  strengths: Copy[]; priorities: Copy[]; suggestions: Suggestion[];
}

// Original, local illustrative content. Not imported learning content or a production seed.
export const LESSONS: Lesson[] = [
  { id: 'weekend', level: 'A2', type: 'EMAIL', title: 'A weekend worth sharing',
    summary: { vi: 'Kể cho một người bạn về cuối tuần vừa qua và rủ bạn ấy cùng đi lần tới.', en: 'Tell a friend about your weekend and invite them to join you next time.' },
    prompt: 'Your friend Alex wants to hear about your weekend. Write an email about a place you visited. Tell Alex what you did, say what you enjoyed, and invite Alex to go there with you next time.',
    points: ['Where did you go, and what did you do?', 'What did you enjoy about the visit?', 'When could you go there with Alex?'],
    recipient: 'Your friend Alex', purpose: 'Share an experience and make an invitation', min: 60, max: 100, minutes: 15 },
  { id: 'neighbourhood', level: 'A1', type: 'DESCRIPTION', title: 'A place near my home',
    summary: { vi: 'Giới thiệu một địa điểm quen thuộc trong khu phố của bạn.', en: 'Describe a familiar place in your neighbourhood.' },
    prompt: 'Describe a place near your home. You can imagine a place if you prefer. Say where it is, what you can do there, and why you like it.',
    points: ['What is the place, and where is it?', 'What can you do there?', 'Why do you like it?'], recipient: 'A new neighbour', purpose: 'Describe a familiar place', min: 30, max: 60, minutes: 10 },
  { id: 'repair', level: 'B1', type: 'EMAIL', title: 'A small problem, a clear request',
    summary: { vi: 'Viết cho nơi lưu trú để giải thích một vấn đề và đề nghị hỗ trợ.', en: 'Explain a problem at your accommodation and ask for help.' },
    prompt: 'You are staying in a guesthouse. The desk lamp in your room does not work, and you need it for an evening course. Write an email to the manager explaining the problem, why it matters, and what help you would like.',
    points: ['Explain the problem and when it started.', 'Say why you need the lamp.', 'Make a clear, polite request.'], recipient: 'The guesthouse manager', purpose: 'Explain a problem and request help politely', min: 100, max: 160, minutes: 20 },
  { id: 'carfree', level: 'B2', type: 'OPINION', title: 'Should our town try a car-free day?',
    summary: { vi: 'Cân nhắc lợi ích và khó khăn của một ngày không ô tô trong thị trấn.', en: 'Consider the benefits and difficulties of a car-free day in a town.' },
    prompt: 'Your local community website is discussing a monthly car-free day in the town centre. Write a short article giving your opinion. Consider a benefit and a difficulty, then suggest how the town could make the idea work fairly for different residents.',
    points: ['State your opinion and explain a benefit.', 'Consider a difficulty for some residents.', 'Suggest a practical way forward.'], recipient: 'Readers of a community website', purpose: 'Develop and support a balanced opinion', min: 160, max: 250, minutes: 25 },
  { id: 'memorable', level: 'B1', type: 'DESCRIPTION', title: 'An unexpected lesson',
    summary: { vi: 'Kể về một lần kế hoạch thay đổi và điều bạn học được từ trải nghiệm đó.', en: 'Describe a time a plan changed and what you learned from it.' },
    prompt: 'Write about a real or imagined occasion when a plan changed unexpectedly. Explain what you had planned, what happened instead, and what you learned from the experience.',
    points: ['Describe the original plan.', 'Explain what changed and how you reacted.', 'Say what you learned.'], recipient: 'Readers of a student magazine', purpose: 'Tell a connected story and reflect on it', min: 100, max: 160, minutes: 20 },
  { id: 'sharedspace', level: 'B2', type: 'OPINION', title: 'A better shared space',
    summary: { vi: 'Đề xuất cách tận dụng một phòng trống trong trung tâm cộng đồng.', en: 'Suggest a useful purpose for an empty room in a community centre.' },
    prompt: 'A community centre has one empty room. Some residents want a quiet study space; others prefer a space for group activities. Give your opinion, discuss both needs, and propose a realistic arrangement.',
    points: ['Explain the needs of both groups.', 'Support your preferred arrangement.', 'Suggest how the room could be managed.'], recipient: 'The community centre committee', purpose: 'Compare needs and justify a proposal', min: 160, max: 250, minutes: 25 },
];

export const ORIGINAL = `Hi Alex,

Last Saturday, I go to a small market near the river with my sister. We bought some fruit and tried a noodle soup. The weather was sunny, so we walked by the river after lunch. I really enjoyed the food because it was fresh and cheap. The market was very interested, and the people were friendly.

Would you like to go there with me next Sunday? We can meet at the bus station at nine.

See you soon,
Linh`;
export const REVISED = ORIGINAL.replace('I go', 'I went').replace('very interested', 'very interesting');

export const INITIAL_REPORT: Report = {
  score: 70, criteria: [4, 4, 3, 3],
  summary: { vi: 'Bạn kể rõ chuyến đi và có lời mời cụ thể. Hãy chỉnh thì quá khứ và cách dùng tính từ để bài tự nhiên hơn.', en: 'You describe the visit clearly and include a specific invitation. Check the past tense and adjective choice to make the email more natural.' },
  comments: [
    { vi: 'Có đủ hoạt động, cảm nhận và lời mời rõ thời gian.', en: 'The activities, personal reaction and timed invitation are all included.' },
    { vi: 'Các ý đi theo thứ tự chuyến đi, rồi đến lời mời.', en: 'The visit is described in order, followed by the invitation.' },
    { vi: 'Từ vựng phù hợp A2; cần phân biệt interested và interesting.', en: 'Vocabulary suits A2; distinguish interested from interesting.' },
    { vi: 'Phần lớn bài dùng quá khứ; go chưa khớp với Last Saturday.', en: 'Most of the email uses past tense; go does not match Last Saturday.' },
  ],
  strengths: [
    { vi: 'Lời mời có ngày, nơi gặp và thời gian cụ thể.', en: 'The invitation gives a day, meeting place and time.' },
    { vi: 'Bạn giải thích được vì sao mình thích món ăn.', en: 'You explain why you enjoyed the food.' },
  ],
  priorities: [
    { vi: 'Dùng thì quá khứ nhất quán khi kể chuyến đi.', en: 'Keep the past tense consistent when describing the visit.' },
    { vi: 'Dùng đuôi -ing để mô tả điều gây hứng thú.', en: 'Use an -ing adjective for something that causes interest.' },
  ],
  suggestions: [
    { quote: 'I go', replacement: 'I went', category: 'grammar', reason: { vi: 'Last Saturday chỉ thời điểm đã qua. Dạng quá khứ của go là went.', en: 'Last Saturday refers to the past. The past form of go is went.' } },
    { quote: 'very interested', replacement: 'very interesting', category: 'vocabulary', reason: { vi: 'Interesting mô tả khu chợ gây hứng thú. Interested mô tả cảm giác của một người.', en: 'Interesting describes a market that causes interest. Interested describes how a person feels.' } },
  ],
};
export const REVISED_REPORT: Report = {
  score: 80, criteria: [4, 4, 4, 4],
  summary: { vi: 'Bài đã dùng thì quá khứ nhất quán và mô tả khu chợ đúng hơn. Nội dung rõ, phù hợp một email A2 gửi bạn bè.', en: 'The past tense is now consistent and the market is described more accurately. The content is clear and suits an A2 email to a friend.' },
  comments: [INITIAL_REPORT.comments[0], INITIAL_REPORT.comments[1],
    { vi: 'Từ ngữ đơn giản, đúng nghĩa và phù hợp ngữ cảnh.', en: 'Simple vocabulary is used accurately and appropriately.' },
    { vi: 'Các dạng quá khứ và lời mời được dùng phù hợp.', en: 'Past-tense forms and the invitation are used appropriately.' }],
  strengths: INITIAL_REPORT.strengths,
  priorities: [{ vi: 'Ở bài tiếp theo, thử thêm một chi tiết cảm nhận cụ thể thay vì lặp tính từ chung.', en: 'In your next email, try one specific personal detail rather than another general adjective.' }],
  suggestions: [],
};
export function illustrativeReport(lessonId: string, text: string): Report | null {
  if (lessonId !== 'weekend') return null;
  const value = text.replace(/\r\n?/g, '\n').trim();
  if (value === ORIGINAL) return INITIAL_REPORT;
  if (value === REVISED) return REVISED_REPORT;
  return null;
}
