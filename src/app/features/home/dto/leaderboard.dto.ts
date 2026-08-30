export interface WeeklyLeaderboardEntryResponse {
  rank: number | null;
  userId: string;
  userName: string;
  avatarUrl: string | null;
  totalStudyMinutes: number;
  currentUser: boolean;
}

export interface WeeklyLeaderboardResponse {
  from: string;
  to: string;
  topUsers: WeeklyLeaderboardEntryResponse[];
  currentUser: WeeklyLeaderboardEntryResponse;
}
