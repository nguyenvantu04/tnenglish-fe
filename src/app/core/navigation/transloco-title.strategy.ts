import { DestroyRef, Injectable, inject } from '@angular/core';
import { Title } from '@angular/platform-browser';
import { ActivatedRouteSnapshot, RouterStateSnapshot, TitleStrategy } from '@angular/router';
import { TranslocoService } from '@jsverse/transloco';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { EMPTY, Subscription, catchError, switchMap } from 'rxjs';

@Injectable()
export class TranslocoTitleStrategy extends TitleStrategy {
  private readonly documentTitle = inject(Title);
  private readonly transloco = inject(TranslocoService);
  private readonly destroyRef = inject(DestroyRef);
  private currentSnapshot: RouterStateSnapshot | null = null;

  private titleTranslation?: Subscription;

  override updateTitle(snapshot: RouterStateSnapshot): void {
    this.currentSnapshot = snapshot;
    this.applyCurrentTitle();
  }

  private applyCurrentTitle(): void {
    const snapshot = this.currentSnapshot;
    if (!snapshot) return;

    this.titleTranslation?.unsubscribe();
    const titleKey = this.findTitleKey(snapshot.root);
    if (titleKey) {
      this.titleTranslation = this.transloco.langChanges$.pipe(
        switchMap((lang) => this.transloco.selectTranslate<string>(titleKey, {}, lang).pipe(
          // Keep the previous title on a load failure; a later language change can recover.
          catchError(() => EMPTY),
        )),
        takeUntilDestroyed(this.destroyRef),
      ).subscribe((title) => this.documentTitle.setTitle(title));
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
