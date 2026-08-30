export interface UserUpdateRequest {
  userName: string;
  avatarUrl?: string;
  level: 'A1' | 'A2' | 'B1' | 'B2' | 'C1' | 'C2';
  dailyGoalMinutes: number;
}

export interface ChangePasswordRequest {
  currentPassword: string;
  newPassword: string;
}
export interface UserResponse {
  id: string,
  email: string,
  userName: string,
  avatarUrl?: string,
  level: "A1" | "A2" | "B1" | "B2" | "C1" | "C2",
  dailyGoalMinutes: number,
  plan: 'FREE' | 'PREMIUM',
  role: "USER" | "ADMIN",
  createdAt: string,
  // Premium fields (populated by backend after successful activation)
  premiumStartedAt?: string | null,
  premiumExpiresAt?: string | null,
  premiumActive?: boolean,
  deactivatedAt?: string | null
}