import { HttpClient, HttpParams } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { Observable, throwError } from 'rxjs';
import { ApiResponse } from '../../../core/dto/api-response.dto';
import { PageResponse } from '../../../core/dto/page-response.dto';
import { API_CONFIG } from '../../../core/config/api.config';
import { AdminWordSetResponse, WordSetCreateRequest, WordSetUpdateRequest } from '../dto/admin-word-set.dto';
import { CsvImportResponse, ExcelImportResponse } from '../dto/admin-vocabulary.dto';

@Injectable({ providedIn: 'root' })
export class AdminWordSetService {
  private readonly http = inject(HttpClient);
  private readonly base = `${API_CONFIG.baseUrl}/admin/word-sets`;

  getAll(params: { vocabularySetId: number; page?: number; size?: number }): Observable<ApiResponse<PageResponse<AdminWordSetResponse>>> {
    let httpParams = new HttpParams().set('vocabularySetId', params.vocabularySetId);
    if (params.page != null) httpParams = httpParams.set('page', params.page);
    if (params.size != null) httpParams = httpParams.set('size', params.size);
    return this.http.get<ApiResponse<PageResponse<AdminWordSetResponse>>>(this.base, {
      params: httpParams,
      withCredentials: API_CONFIG.withCredentials,
    });
  }

  create(payload: WordSetCreateRequest): Observable<ApiResponse<AdminWordSetResponse>> {
    return this.http.post<ApiResponse<AdminWordSetResponse>>(this.base, payload, {
      withCredentials: API_CONFIG.withCredentials,
    });
  }

  update(id: number, payload: WordSetUpdateRequest): Observable<ApiResponse<AdminWordSetResponse>> {
    return this.http.put<ApiResponse<AdminWordSetResponse>>(`${this.base}/${id}`, payload, {
      withCredentials: API_CONFIG.withCredentials,
    });
  }

  delete(id: number): Observable<ApiResponse<void>> {
    return this.http.delete<ApiResponse<void>>(`${this.base}/${id}`, {
      withCredentials: API_CONFIG.withCredentials,
    });
  }

  restore(id: number): Observable<ApiResponse<AdminWordSetResponse>> {
    return this.http.put<ApiResponse<AdminWordSetResponse>>(`${this.base}/${id}/restore`, null, {
      withCredentials: API_CONFIG.withCredentials,
    });
  }

  importCsv(wordSetId: number, file: File): Observable<ApiResponse<CsvImportResponse>> {
    const formData = this.buildImportFormData(file);
    return this.http.post<ApiResponse<CsvImportResponse>>(
      `${this.base}/${wordSetId}/vocabularies/import-csv`,
      formData,
      { withCredentials: API_CONFIG.withCredentials }
    );
  }

  importExcel(wordSetId: number, file: File): Observable<ApiResponse<ExcelImportResponse>> {
    const formData = this.buildImportFormData(file);
    return this.http.post<ApiResponse<ExcelImportResponse>>(
      `${this.base}/${wordSetId}/vocabularies/import-excel`,
      formData,
      { withCredentials: API_CONFIG.withCredentials }
    );
  }

  downloadImportErrorReport(errorDownLoadUrl: string): Observable<Blob> {
    const url = this.resolveApiDownloadUrl(errorDownLoadUrl);
    if (!url) {
      return throwError(() => new Error('Invalid import error report URL'));
    }

    return this.http.get(url, {
      responseType: 'blob',
      withCredentials: API_CONFIG.withCredentials,
    });
  }

  private resolveApiDownloadUrl(errorDownLoadUrl: string): string | null {
    try {
      const apiBase = new URL(API_CONFIG.baseUrl);
      if (errorDownLoadUrl.startsWith('http://') || errorDownLoadUrl.startsWith('https://')) {
        const absoluteUrl = new URL(errorDownLoadUrl);
        return absoluteUrl.origin === apiBase.origin ? absoluteUrl.toString() : null;
      }

      return `${API_CONFIG.baseUrl}${errorDownLoadUrl.startsWith('/') ? '' : '/'}${errorDownLoadUrl}`;
    } catch {
      return null;
    }
  }

  private buildImportFormData(file: File): FormData {
    const formData = new FormData();
    formData.append('file', file);
    return formData;
  }
}
