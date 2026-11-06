import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { TranslocoDirective } from '@jsverse/transloco';

@Component({
  selector: 'app-vocab-scope',
  standalone: true,
  imports: [RouterLink, TranslocoDirective],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="mx-auto max-w-3xl px-4 py-10" *transloco="let t">
      <h1 class="font-display text-3xl">{{ t('vocabNext.scope.' + scope + 'Title') }}</h1>
      <p class="mt-3 text-[var(--color-on-surface-muted)]">
        {{ t('vocabNext.scope.' + scope + 'Body') }}
      </p>
      <a class="btn-primary mt-6 inline-flex min-h-11 items-center" routerLink="/vocab">{{
        t('vocabNext.common.back')
      }}</a>
    </section>
  `,
})
export class ScopePage {
  readonly scope = inject(ActivatedRoute).snapshot.data['scope'] ?? 'review';
}
