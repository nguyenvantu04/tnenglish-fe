import { Injectable } from '@angular/core';

@Injectable({ providedIn: 'root' })
export class HomeOverviewCacheService {
  private version = 0;

  currentVersion(): number {
    return this.version;
  }

  invalidate(): void {
    this.version += 1;
  }
}
