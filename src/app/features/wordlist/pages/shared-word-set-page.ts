import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  effect,
  inject,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { TranslocoDirective } from '@jsverse/transloco';
import { ButtonModule } from 'primeng/button';
import { Subscription } from 'rxjs';
import { BrandLogoComponent } from '../../../shared/components/brand-logo/brand-logo';
import { AuthService } from '../../../core/services/auth.service';
import { AuthNavigationService } from '../../../core/services/auth-navigation.service';
import { PersonalWordSetsApi } from '../api/personal-word-sets.api';
import { CopyWordSetResult, SharedWordSet } from '../api/wordlist.models';
import { wordImageUrl } from '../services/word-image-url';

@Component({
  selector: 'app-shared-word-set-page',
  standalone: true,
  imports: [TranslocoDirective, RouterLink, ButtonModule, BrandLogoComponent],
  templateUrl: './shared-word-set-page.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SharedWordSetPage {
  private readonly api = inject(PersonalWordSetsApi);
  private readonly route = inject(ActivatedRoute);
  private readonly auth = inject(AuthService);
  private readonly authNavigation = inject(AuthNavigationService);
  private readonly destroy = inject(DestroyRef);
  readonly isAuthenticated = this.auth.isAuthenticated;
  readonly data = signal<SharedWordSet | null>(null);
  readonly loading = signal(true);
  readonly unavailable = signal(false);
  readonly loadError = signal(false);
  readonly copying = signal(false);
  readonly copyError = signal(false);
  readonly result = signal<CopyWordSetResult | null>(null);
  readonly shownCount = signal(50);
  readonly shownWords = computed(() => this.data()?.words.slice(0, this.shownCount()) ?? []);
  readonly hasMore = computed(() => this.shownCount() < (this.data()?.words.length ?? 0));
  readonly image = wordImageUrl;
  readonly failedImages = signal<ReadonlySet<number>>(new Set());
  private token = '';
  private requestId = crypto.randomUUID();
  private loadRequest?: Subscription;
  private copyRequest?: Subscription;
  constructor() {
    this.route.paramMap.pipe(takeUntilDestroyed(this.destroy)).subscribe((params) => {
      this.token = params.get('token') ?? '';
      this.requestId = crypto.randomUUID();
      this.copyRequest?.unsubscribe();
      this.copying.set(false);
      this.result.set(null);
      this.load();
    });
    effect(() => {
      this.auth.authRevision();
      this.copyRequest?.unsubscribe();
      this.copying.set(false);
      this.copyError.set(false);
      this.result.set(null);
    });
    this.destroy.onDestroy(() => {
      this.loadRequest?.unsubscribe();
      this.copyRequest?.unsubscribe();
    });
  }
  load(): void {
    this.loadRequest?.unsubscribe();
    this.data.set(null);
    this.loading.set(true);
    this.loadError.set(false);
    this.unavailable.set(false);
    this.failedImages.set(new Set());
    this.shownCount.set(50);
    if (!/^[a-f0-9]{64}$/.test(this.token)) {
      this.loading.set(false);
      this.unavailable.set(true);
      return;
    }
    this.loadRequest = this.api
      .shared(this.token)
      .pipe(takeUntilDestroyed(this.destroy))
      .subscribe({
        next: (data) => {
          this.data.set(data);
          this.loading.set(false);
        },
        error: (err) => {
          this.loading.set(false);
          if (err.status === 404 || err.domainCode === 'RESOURCE_NOT_FOUND')
            this.unavailable.set(true);
          else this.loadError.set(true);
        },
      });
  }
  copy(): void {
    if (this.copying() || this.result() || !this.data()) return;
    if (!this.isAuthenticated()) {
      void this.authNavigation.redirectToLogin(`/shared/word-sets/${this.token}`);
      return;
    }
    const revision = this.auth.authRevision();
    this.copying.set(true);
    this.copyError.set(false);
    this.copyRequest = this.api
      .copy(this.token, this.requestId)
      .pipe(takeUntilDestroyed(this.destroy))
      .subscribe({
        next: (result) => {
          if (revision !== this.auth.authRevision()) return;
          this.result.set(result);
          this.copying.set(false);
        },
        error: () => {
          this.copying.set(false);
          this.copyError.set(true);
        },
      });
  }
  failed(index: number): void {
    this.failedImages.update((ids) => new Set(ids).add(index));
  }
}
