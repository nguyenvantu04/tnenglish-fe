import { HttpClient, HttpParams } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { Observable } from 'rxjs';

import { API_CONFIG } from '../../../core/config/api.config';
import { ApiResponse } from '../../../core/dto/api-response.dto';
import {
  PremiumPaymentResponse,
  PremiumPaymentReturnResponse,
  PremiumRegisterRequest,
} from '../dto/premium.dto';

@Injectable({ providedIn: 'root' })
export class PremiumService {
  private readonly http = inject(HttpClient);
  private readonly base = `${API_CONFIG.baseUrl}/premium`;

  register(payload: PremiumRegisterRequest): Observable<ApiResponse<PremiumPaymentResponse>> {
    return this.http.post<ApiResponse<PremiumPaymentResponse>>(
      `${this.base}/register`,
      payload,
      { withCredentials: API_CONFIG.withCredentials },
    );
  }

  handlePaymentReturn(params: Record<string, string>): Observable<ApiResponse<PremiumPaymentReturnResponse>> {
    let httpParams = new HttpParams();
    for (const [key, value] of Object.entries(params)) {
      httpParams = httpParams.set(key, value);
    }

    return this.http.get<ApiResponse<PremiumPaymentReturnResponse>>(
      `${this.base}/payos/return`,
      {
        params: httpParams,
        withCredentials: API_CONFIG.withCredentials,
      },
    );
  }
}
