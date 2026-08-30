import { HttpErrorResponse } from '@angular/common/http';

export function getAdminErrorMessage(err: unknown, fallback = 'Đã xảy ra lỗi.'): string {
  if (err instanceof HttpErrorResponse) {
    return err.error?.message || err.message || fallback;
  }
  if (err && typeof err === 'object' && 'message' in err) {
    return (err as any).message || fallback;
  }
  return fallback;
}