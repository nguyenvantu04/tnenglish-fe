import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

@Component({
  selector: 'app-admin-status-badge',
  standalone: true,
  templateUrl: './admin-status-badge.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AdminStatusBadgeComponent {
  readonly label = input('');
  readonly tone = input<'success' | 'danger' | 'warning' | 'premium' | 'neutral' | 'info'>('neutral');

  readonly classes = computed(() => {
    const base = 'inline-flex items-center rounded-full px-2.5 py-1 text-xs font-semibold';
    switch (this.tone()) {
      case 'success': return `${base} bg-emerald-100 text-emerald-700`;
      case 'danger': return `${base} bg-rose-100 text-rose-700`;
      case 'warning': return `${base} bg-amber-100 text-amber-700`;
      case 'premium': return `${base} border border-yellow-200 bg-yellow-50 text-yellow-700`;
      case 'info': return `${base} bg-blue-100 text-blue-700`;
      default: return `${base} bg-slate-100 text-slate-700`;
    }
  });
}