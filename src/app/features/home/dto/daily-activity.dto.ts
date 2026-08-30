export interface DailyActivityResponse {
  activityDate: string;
  newWordsLearned: number;
  wordsReviewed: number;
  studyMinutes: number;
  goalReached: boolean;
  dailyGoalMinutes: number;
  checkedIn: boolean;
}

export interface StreakResponse {
  currentStreak: number;
}

export interface StudyMinutesRequest {
  minutes: number;
}
