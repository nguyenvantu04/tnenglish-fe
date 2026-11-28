import { StrokeIconName } from '../../../shared/components/stroke-icon/stroke-icon';

export type PreviewScreen = 'library' | 'setup' | 'room' | 'result' | 'history';
export type LessonKind = 'roleplay' | 'topic' | 'free';
export type LessonId = 'cafe' | 'hotel' | 'routine' | 'travel' | 'interview' | 'balance' | 'free';

export interface PreviewLesson {
  id: LessonId;
  level: string;
  kind: LessonKind;
  icon: StrokeIconName;
  category: 'daily' | 'travel' | 'work';
  minutes: number;
  greeting: string;
  questions: readonly string[];
  vocabulary: readonly string[];
  turns: readonly { answer: string; reply: string; seconds: number }[];
}

/** Authored dialogue fixtures, not responses or scores from an AI service. */
export const SPEAKING_PREVIEW_LESSONS: readonly PreviewLesson[] = [
  {
    id: 'cafe',
    level: 'A2',
    kind: 'roleplay',
    icon: 'speech',
    category: 'daily',
    minutes: 5,
    greeting: 'Good morning! What would you like to order?',
    questions: [],
    vocabulary: ['iced latte', 'oat milk', 'medium', 'to go'],
    turns: [
      {
        answer: 'Could I have a medium iced latte, please?',
        reply: 'Of course. Would you like regular milk or oat milk?',
        seconds: 18,
      },
      {
        answer: 'Oat milk, please. How much it is?',
        reply: 'That’s £4.50. Would you like anything else?',
        seconds: 22,
      },
      {
        answer: 'No, that’s all. Thank you. Have a great day!',
        reply: 'You’re welcome. Enjoy your coffee!',
        seconds: 16,
      },
    ],
  },
  {
    id: 'hotel',
    level: 'A2',
    kind: 'roleplay',
    icon: 'flag',
    category: 'travel',
    minutes: 5,
    greeting: 'Welcome to the Riverside Hotel. Do you have a reservation?',
    questions: [],
    vocabulary: ['reservation', 'quiet room', 'breakfast', 'check out'],
    turns: [
      {
        answer: 'Yes, I have a reservation under the name Alex Nguyen.',
        reply: 'Thank you, Alex. Is there anything you need for your stay?',
        seconds: 20,
      },
      {
        answer: 'Could I have a quiet room, please?',
        reply: 'Certainly. Your room is on the third floor. Do you have any questions?',
        seconds: 18,
      },
      {
        answer: 'What time is breakfast, and when do I need to check out?',
        reply: 'Breakfast is from seven to ten. Check-out is at noon. Enjoy your stay!',
        seconds: 25,
      },
    ],
  },
  {
    id: 'routine',
    level: 'A1',
    kind: 'topic',
    icon: 'clock',
    category: 'daily',
    minutes: 5,
    greeting: 'Let’s talk about your day. What do you usually do in the morning?',
    questions: [
      'What do you usually do in the morning?',
      'What do you do during the day?',
      'How do you relax in the evening?',
    ],
    vocabulary: ['wake up', 'have breakfast', 'go to work', 'read a book'],
    turns: [
      {
        answer: 'I wake up at seven. I have breakfast and walk to work.',
        reply: 'That sounds like a good start. What do you do during the day?',
        seconds: 24,
      },
      {
        answer: 'I work in a small office. I have lunch with my friends.',
        reply: 'And how do you relax in the evening?',
        seconds: 22,
      },
      {
        answer: 'I cook dinner and read a book. I go to bed at ten.',
        reply: 'Thanks for sharing your daily routine!',
        seconds: 20,
      },
    ],
  },
  {
    id: 'travel',
    level: 'B1',
    kind: 'topic',
    icon: 'book',
    category: 'travel',
    minutes: 10,
    greeting: 'Tell me about a trip you still remember. Where did you go?',
    questions: [
      'Where did you go on a memorable trip?',
      'What surprised you during the trip?',
      'Where would you like to travel next?',
    ],
    vocabulary: ['memorable', 'local food', 'explore', 'unexpected'],
    turns: [
      {
        answer: 'Last summer, I went to Da Lat with two friends. We stayed near a lake.',
        reply: 'That sounds lovely. What surprised you during the trip?',
        seconds: 35,
      },
      {
        answer: 'The weather changed very quickly, but we found a small café and tried local food.',
        reply: 'A nice way to make the most of it! Where would you like to go next?',
        seconds: 32,
      },
      {
        answer:
          'I would like to visit Japan because I enjoy exploring new places and trying different food.',
        reply: 'That sounds like a great plan. Thank you for sharing your story.',
        seconds: 34,
      },
    ],
  },
  {
    id: 'interview',
    level: 'B2',
    kind: 'roleplay',
    icon: 'users',
    category: 'work',
    minutes: 10,
    greeting: 'Thanks for coming in today. Could you tell me a little about your experience?',
    questions: [],
    vocabulary: ['experience', 'challenge', 'collaborate', 'responsibility'],
    turns: [
      {
        answer:
          'I have three years of experience in customer support, where I help a small team improve our response times.',
        reply: 'Could you describe a difficult situation and how you handled it?',
        seconds: 38,
      },
      {
        answer:
          'When our workload doubled, I created a shared guide and worked with the team to prioritise urgent requests.',
        reply: 'Thank you. What would you like to know about this role?',
        seconds: 42,
      },
      {
        answer:
          'How does the team measure success, and what would you expect from me in the first three months?',
        reply: 'Those are thoughtful questions. Let me explain our goals for the role.',
        seconds: 30,
      },
    ],
  },
  {
    id: 'balance',
    level: 'B2',
    kind: 'topic',
    icon: 'layers',
    category: 'work',
    minutes: 10,
    greeting: 'What do you think is the biggest benefit of working remotely?',
    questions: [
      'What is the biggest benefit of remote work?',
      'How do you keep healthy boundaries?',
      'What would an ideal working week look like?',
    ],
    vocabulary: ['flexibility', 'boundaries', 'commute', 'hybrid work'],
    turns: [
      {
        answer:
          'For me, the main benefit is flexibility. Without a long commute, I have more time for exercise and family.',
        reply: 'How do you make sure work does not take over your personal time?',
        seconds: 35,
      },
      {
        answer:
          'I finish at a fixed time and turn off work notifications. A separate workspace helps me switch off.',
        reply: 'What would your ideal working week look like?',
        seconds: 30,
      },
      {
        answer:
          'I would work from home three days a week and meet my colleagues in person on the other two days.',
        reply: 'That sounds like a thoughtful balance between focus and collaboration.',
        seconds: 32,
      },
    ],
  },
  {
    id: 'free',
    level: 'B1',
    kind: 'free',
    icon: 'sparkles',
    category: 'daily',
    minutes: 5,
    greeting: 'Let’s get to know each other. What do you enjoy doing in your free time?',
    questions: [],
    vocabulary: ['in my free time', 'I enjoy', 'I’d like to', 'this weekend'],
    turns: [
      {
        answer: 'I enjoy cooking and going for walks. This weekend, I want to try a new recipe.',
        reply: 'What would you like to cook?',
        seconds: 24,
      },
      {
        answer: 'I would like to make pasta for my family. We usually cook together on Sundays.',
        reply: 'That sounds fun. What do you like most about cooking together?',
        seconds: 25,
      },
      {
        answer: 'We get to talk and share ideas. It is a simple way to spend more time together.',
        reply: 'That is a lovely reason. Thank you for sharing!',
        seconds: 22,
      },
    ],
  },
];

export interface PreviewMessage {
  id: number;
  role: 'partner' | 'learner';
  text: string;
  input?: 'voice' | 'text';
}

export interface PreviewHistoryItem {
  id: number;
  lessonId: LessonId;
  daysAgo: number;
  time: string;
  seconds: number;
  steps: number;
  stopped: boolean;
  messages?: readonly PreviewMessage[];
  assessedSteps?: readonly number[];
}

export const SPEAKING_PREVIEW_HISTORY: readonly PreviewHistoryItem[] = [
  { id: 1, lessonId: 'cafe', daysAgo: 0, time: '09:20', seconds: 138, steps: 3, stopped: false },
  { id: 2, lessonId: 'hotel', daysAgo: 1, time: '20:10', seconds: 185, steps: 3, stopped: false },
  { id: 3, lessonId: 'routine', daysAgo: 1, time: '08:45', seconds: 122, steps: 2, stopped: true },
  { id: 4, lessonId: 'travel', daysAgo: 3, time: '19:30', seconds: 260, steps: 3, stopped: false },
];
