import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { timeout } from 'rxjs';
import { API_CONFIG } from '../../../core/config/api.config';
import { PremiumPackageType } from '../dto/premium.dto';

export interface PlanOffer { packageType: PremiumPackageType; months: number; amountVnd: number; }
export interface PlanBenefit {
  feature: string; plan: 'FREE' | 'PREMIUM'; unit: 'SECONDS' | 'OPERATIONS';
  period: 'DAY'; timezone: string; limit: number | null; state: string; revision: number;
}
export interface PlanCatalog {
  version: string; currency: string; durationUnit: string; timezone: string; allowanceMode: string;
  offers: PlanOffer[]; benefits: PlanBenefit[];
}
export interface PlanUsageRow {
  feature: string; timezone: string; period: string; resetsAt: string;
  limit: number | null; used: number | null; remaining: number | null;
  bonus: number; blocked: boolean; state: string;
}
export interface PlanUsage {
  plan: 'FREE' | 'PREMIUM'; premiumExpiresAt: string | null; observedAt: string;
  mode: string; features: PlanUsageRow[];
}

@Injectable({ providedIn: 'root' })
export class PlanUsageApi {
  private readonly http = inject(HttpClient);
  private readonly base = `${API_CONFIG.baseUrl}/premium`;
  catalog() { return this.http.get<PlanCatalog>(`${this.base}/catalog`).pipe(timeout(15000)); }
  usage() { return this.http.get<PlanUsage>(`${this.base}/usage`).pipe(timeout(15000)); }
}
