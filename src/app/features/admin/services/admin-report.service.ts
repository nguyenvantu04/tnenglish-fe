import { HttpClient, HttpParams } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { API_CONFIG } from '../../../core/config/api.config';

export type ReportFormat = 'PDF' | 'XLSX' | 'CSV';

@Injectable({ providedIn: 'root' })
export class AdminReportService {
  private readonly http = inject(HttpClient);
  private readonly base = `${API_CONFIG.baseUrl}/admin/reports`;

  downloadPremiumRevenueReport(month: number, year: number, format: ReportFormat = 'PDF'): void {
    const params = new HttpParams()
      .set('month', month)
      .set('year', year)
      .set('format', format);

    this.http
      .get(`${this.base}/premium-revenue`, {
        params,
        responseType: 'blob',
        withCredentials: API_CONFIG.withCredentials,
      })
      .subscribe({
        next: (blob) => {
          const ext = format.toLowerCase();
          const fileName = `doanh-thu-premium-${month}-${year}.${ext}`;
          this.triggerDownload(blob, fileName);
        },
        error: (err) => {
          console.error('Failed to download report:', err);
        },
      });
  }

  private triggerDownload(blob: Blob, fileName: string): void {
    const url = window.URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = fileName;
    anchor.click();
    window.URL.revokeObjectURL(url);
  }
}
