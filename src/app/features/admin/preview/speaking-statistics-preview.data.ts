// Local fixtures only. This preview never calls the Speaking statistics API.
export interface PreviewLesson {
  id: string;
  title: string;
  level: string;
  kind: 'ROLEPLAY' | 'TOPIC';
  versions: number[];
  objectives: [string, string, string];
}

export const PREVIEW_LESSONS: PreviewLesson[] = [
  { id: 'cafe', title: 'Ordering at a café', level: 'A2', kind: 'ROLEPLAY', versions: [1, 2], objectives: ['Order a drink politely', 'Ask about the price', 'Respond to a follow-up question'] },
  { id: 'hotel', title: 'Checking into a hotel', level: 'A2', kind: 'ROLEPLAY', versions: [1, 2], objectives: ['Confirm a reservation', 'Ask about breakfast', 'Clarify the check-out time'] },
  { id: 'directions', title: 'Finding your way around', level: 'A2', kind: 'ROLEPLAY', versions: [1], objectives: ['Ask for directions', 'Check your understanding', 'Thank the person for their help'] },
  { id: 'shopping', title: 'Shopping for clothes', level: 'A2', kind: 'ROLEPLAY', versions: [1], objectives: ['Describe what you are looking for', 'Ask for a different size', 'Make a purchase decision'] },
  { id: 'restaurant', title: 'Dinner with a friend', level: 'B1', kind: 'ROLEPLAY', versions: [1, 2], objectives: ['Explain a dietary preference', 'Ask for a recommendation', 'Resolve an issue politely'] },
  { id: 'interview', title: 'Your first job interview', level: 'B1', kind: 'ROLEPLAY', versions: [1], objectives: ['Introduce your experience', 'Give a specific example', 'Ask a relevant question'] },
  { id: 'weekend', title: 'A memorable weekend', level: 'B1', kind: 'TOPIC', versions: [1], objectives: ['Describe a past experience', 'Explain why it was memorable', 'Connect ideas in a clear sequence'] },
  { id: 'travel', title: 'Travel and new experiences', level: 'B1', kind: 'TOPIC', versions: [1], objectives: ['Express a travel preference', 'Support your opinion with reasons', 'Compare two destinations'] },
];

export interface PreviewSession {
  id: string;
  lessonId: string;
  version: number;
  date: string;
  mode: 'REALTIME' | 'TURN_BASED';
  kind: PreviewLesson['kind'];
  purpose: 'LEARNER' | 'ADMIN_TEST';
  completed: boolean;
  evaluated: boolean;
  achieved: number[];
}

export interface PreviewCall {
  sessionId: string;
  operation: 'conversation' | 'transcription' | 'evaluation';
  latency: number;
  failed: boolean;
  units: number;
}

export function localDate(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

export function dateBefore(end: string, days: number): string {
  const date = new Date(`${end}T12:00:00`);
  date.setDate(date.getDate() - days);
  return localDate(date);
}

export function createPreviewData(end: string): { sessions: PreviewSession[]; calls: PreviewCall[] } {
  const sessions: PreviewSession[] = [];
  for (const [lessonIndex, lesson] of PREVIEW_LESSONS.entries()) {
    for (const version of lesson.versions) {
      for (let index = 0; index < 24; index++) {
        const seed = lessonIndex * 13 + version * 7 + index;
        const completed = seed % 7 !== 0;
        const evaluated = completed && seed % 11 !== 0;
        sessions.push({
          id: `${lesson.id}-${version}-${index}`,
          lessonId: lesson.id,
          version,
          date: dateBefore(end, (index * 3 + lessonIndex + version) % 37),
          mode: seed % 3 === 0 ? 'REALTIME' : 'TURN_BASED',
          kind: lesson.kind,
          purpose: index % 8 === 0 ? 'ADMIN_TEST' : 'LEARNER',
          completed,
          evaluated,
          achieved: evaluated ? [0, 1, 2].filter((objective) => (seed * (objective + 2) + objective) % 10 >= 2 + objective) : [],
        });
      }
    }
  }
  const calls: PreviewCall[] = sessions.flatMap((session, index) => {
    const operations: PreviewCall['operation'][] = ['conversation', 'conversation', 'transcription'];
    if (session.evaluated) operations.push('evaluation');
    return operations.map((operation, step) => ({
      sessionId: session.id,
      operation,
      latency: (operation === 'evaluation' ? 1600 : operation === 'transcription' ? 700 : 450) + ((index * 97 + step * 131) % 1200),
      failed: (index + step * 3) % 47 === 0,
      units: operation === 'transcription' ? 0 : 180 + ((index * 37 + step * 71) % 650),
    }));
  });
  return { sessions, calls };
}
