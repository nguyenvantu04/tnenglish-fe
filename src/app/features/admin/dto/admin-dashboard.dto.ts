// Mirrors BE AdminDashboardStatsResponse (GET /admin/dashboard/stats)
export interface DashboardStatsResponse {
  totalUsers: number;
  activeUsers: number;
  newUsersToday: number;
  newUsersThisWeek: number;
  newUsersThisMonth: number;
  activeUsersToday: number;
  totalCategories: number;
  totalVocabularySets: number;
  publishedVocabularySets: number;
  totalWordSets: number;
  totalVocabularies: number;
  totalWordsLearned: number;
  totalWordsMastered: number;
  // Premium & revenue (amounts in VND, status = PAID only)
  activePremiumUsers: number;
  expiredPremiumUsers: number;
  premiumPayments: number;
  premiumRevenueTotalVnd: number;
  premiumPaymentsThisMonth: number;
  premiumRevenueThisMonthVnd: number;
}
