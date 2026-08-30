import { HttpClient, HttpParams } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { ApiResponse } from '../dto/api-response.dto';
import { API_CONFIG } from '../config/api.config';
import { FileUploadResponse } from '../dto/file-upload.dto';

@Injectable({ providedIn: 'root' })
export class FileUploadService {
  private readonly http = inject(HttpClient);
  private readonly base = `${API_CONFIG.baseUrl}/files`;

  upload(file: File, folder?: string): Observable<ApiResponse<FileUploadResponse>> {
    const formData = new FormData();
    formData.append('file', file);
    if (folder) formData.append('folder', folder);
    return this.http.post<ApiResponse<FileUploadResponse>>(`${this.base}/upload`, formData, {
      withCredentials: API_CONFIG.withCredentials,
    });
  }

  delete(path: string): Observable<ApiResponse<void>> {
    const params = new HttpParams().set('path', path);
    return this.http.delete<ApiResponse<void>>(this.base, {
      params,
      withCredentials: API_CONFIG.withCredentials,
    });
  }
}
