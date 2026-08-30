export type AdminRole = 'ADMIN' | 'USER';
export const ADMIN_ROLES: AdminRole[] = ['ADMIN', 'USER'];

export type AdminPlan = 'FREE' | 'PREMIUM';
export const ADMIN_PLANS: AdminPlan[] = ['FREE', 'PREMIUM'];

export type AdminUserStatusFilter = 'ACTIVE' | 'INACTIVE' | 'DEACTIVATED';
export const ADMIN_USER_STATUSES: AdminUserStatusFilter[] = ['ACTIVE', 'INACTIVE', 'DEACTIVATED'];

export type AdminPremiumPackage = 'ONE_MONTH' | 'THREE_MONTHS' | 'ONE_YEAR';
export const ADMIN_PREMIUM_PACKAGES: AdminPremiumPackage[] = ['ONE_MONTH', 'THREE_MONTHS', 'ONE_YEAR'];