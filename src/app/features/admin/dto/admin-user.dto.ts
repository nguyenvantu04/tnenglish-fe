export type AdminRole = 'USER' | 'ADMIN';
export type AdminPlan = 'FREE' | 'PREMIUM';
export type AdminLevel = 'A1' | 'A2' | 'B1' | 'B2' | 'C1' | 'C2';
export type AdminAuthProvider = 'LOCAL' | 'GOOGLE';
export type AdminPremiumPackage = 'ONE_MONTH' | 'THREE_MONTHS' | 'ONE_YEAR';
export type AdminUserStatus = 'active' | 'inactive';

export interface AdminUserResponse {
  id: string;
  email: string;
  userName: string;
  avatarUrl: string | null;
  level: AdminLevel | null;
  dailyGoalMinutes: number | null;
  role: AdminRole;
  plan: AdminPlan;
  premiumStartedAt: string | null;
  premiumExpiresAt: string | null;
  premiumActive: boolean | null;
  oauthProvider: AdminAuthProvider | null;
  emailVerified: boolean | null;
  lastLoginAt: string | null;
  createdAt: string;
  updatedAt: string | null;
  deactivatedAt: string | null;
}

export interface AdminUserListParams {
  keyword?: string;
  role?: AdminRole | '';
  status?: AdminUserStatus | '';
  plan?: AdminPlan | '';
  page?: number;
  size?: number;
}

export interface UserRoleUpdateRequest {
  role: AdminRole;
}

export interface AdminPremiumUpdateRequest {
  packageType: AdminPremiumPackage;
}

