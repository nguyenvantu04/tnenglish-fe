import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { catchError, map } from 'rxjs';
import { API_CONFIG } from '../../../core/config/api.config';
import { ApiEnvelope } from '../../vocab-next/api/vocabulary-next.models';
import { toApiError } from '../../vocab-next/api/vocabulary-next.api';
import { CopyWordSetResult, PersonalWordSet, SharedWordSet } from './wordlist.models';

@Injectable({ providedIn: 'root' })
export class PersonalWordSetsApi {
  private readonly http = inject(HttpClient);
  private readonly root = `${API_CONFIG.baseUrl}/vocabulary/me/word-sets`;
  private readonly sharedRoot = `${API_CONFIG.baseUrl}/vocabulary/shared/word-sets`;
  list() {
    return this.http.get<ApiEnvelope<PersonalWordSet[]>>(this.root).pipe(
      map((r) => r.data),
      catchError(toApiError),
    );
  }
  create(name: string, description: string, requestId: string) {
    return this.http
      .post<ApiEnvelope<PersonalWordSet>>(this.root, { name, description, requestId })
      .pipe(
        map((r) => r.data),
        catchError(toApiError),
      );
  }
  update(id: number, name: string, description: string) {
    return this.http
      .patch<ApiEnvelope<PersonalWordSet>>(`${this.root}/${id}`, { name, description })
      .pipe(
        map((r) => r.data),
        catchError(toApiError),
      );
  }
  remove(id: number) {
    return this.http.delete(`${this.root}/${id}`).pipe(
      map(() => undefined),
      catchError(toApiError),
    );
  }
  members(id: number, wordIds: number[], add: boolean) {
    return this.http.patch(`${this.root}/${id}/members`, { wordIds, add }).pipe(
      map(() => undefined),
      catchError(toApiError),
    );
  }
  share(id: number, enabled: boolean, rotate = false) {
    return this.http
      .patch<ApiEnvelope<PersonalWordSet>>(`${this.root}/${id}/share`, { enabled, rotate })
      .pipe(
        map((r) => r.data),
        catchError(toApiError),
      );
  }
  shared(token: string) {
    return this.http
      .get<ApiEnvelope<SharedWordSet>>(`${this.sharedRoot}/${encodeURIComponent(token)}`)
      .pipe(
        map((r) => r.data),
        catchError(toApiError),
      );
  }
  copy(token: string, requestId: string) {
    return this.http
      .post<
        ApiEnvelope<CopyWordSetResult>
      >(`${this.sharedRoot}/${encodeURIComponent(token)}/copy`, { requestId })
      .pipe(
        map((r) => r.data),
        catchError(toApiError),
      );
  }
}
