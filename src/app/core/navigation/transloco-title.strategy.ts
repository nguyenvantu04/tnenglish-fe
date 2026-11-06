import { DestroyRef, Injectable, inject } from '@angular/core';
import { Title } from '@angular/platform-browser';
import { ActivatedRouteSnapshot, RouterStateSnapshot, TitleStrategy } from '@angular/router';
import { TranslocoService } from '@jsverse/transloco';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';

@Injectable()
export class TranslocoTitleStrategy extends TitleStrategy {
  private readonly documentTitle = inject(Title);
  private readonly transloco = inject(TranslocoService);
  private readonly destroyRef = inject(DestroyRef);
  private currentSnapshot: RouterStateSnapshot | null = null;

  constructor() {
    super();
    this.transloco.langChanges$
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => this.applyCurrentTitle());
  }

  override updateTitle(snapshot: RouterStateSnapshot): void {
    this.currentSnapshot = snapshot;
    this.applyCurrentTitle();
  }

  private applyCurrentTitle(): void {
    const snapshot = this.currentSnapshot;
    if (!snapshot) return;

    const titleKey = this.findTitleKey(snapshot.root);
    if (titleKey) {
      this.documentTitle.setTitle(this.transloco.translate(titleKey));
      return;
    }

    const fallbackTitle = this.buildTitle(snapshot);
    if (fallbackTitle) {
      this.documentTitle.setTitle(fallbackTitle);
    }
  }

  private findTitleKey(route: ActivatedRouteSnapshot): string | null {
    let current: ActivatedRouteSnapshot | null = route;
    let titleKey: string | null = null;

    while (current) {
      const candidate = current.data['titleKey'];
      if (typeof candidate === 'string' && candidate.length > 0) {
        titleKey = candidate;
      }
      current = current.firstChild ?? null;
    }

    return titleKey;
  }
}
