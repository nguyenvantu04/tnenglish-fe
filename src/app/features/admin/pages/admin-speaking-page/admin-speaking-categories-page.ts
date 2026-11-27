import { ChangeDetectionStrategy, Component } from '@angular/core';
import { TranslocoDirective } from '@jsverse/transloco';
import { StrokeIcon } from '../../../../shared/components/stroke-icon/stroke-icon';
import { AdminTopicsPage } from '../admin-topics-page/admin-topics-page';

/** Compatibility wrapper; admin routes supply data.module=speaking for the service-owned category page. */
@Component({
  selector: 'app-admin-speaking-categories-page',
  standalone: true,
  imports: [TranslocoDirective, StrokeIcon, AdminTopicsPage],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="space-y-5" *transloco="let t">
      <div
        class="flex items-start gap-3 rounded-2xl border border-[var(--color-brand-200)] bg-[var(--color-brand-50)] px-5 py-4 text-sm text-[var(--color-brand-700)]"
        role="note"
      >
        <app-stroke-icon
          name="layers"
          iconClass="mt-0.5 h-5 w-5 shrink-0 text-[var(--color-brand-600)]"
        />
        <p>{{ t('adminModules.speaking.categoryHint') }}</p>
      </div>
      <app-admin-topics-page />
    </section>
  `,
})
export class AdminSpeakingCategoriesPage {}
