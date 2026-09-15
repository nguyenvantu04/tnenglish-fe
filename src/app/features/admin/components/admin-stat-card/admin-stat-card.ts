import { NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { RouterLink } from '@angular/router';

@Component({
  selector: 'app-admin-stat-card',
  standalone: true,
  imports: [RouterLink, NgTemplateOutlet],
  templateUrl: './admin-stat-card.html',
  styleUrls: ['./admin-stat-card.css', '../../styles/admin-shells.css'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AdminStatCardComponent {
  readonly label = input.required<string>();
  readonly value = input.required<number>();
  /** Optional pre-formatted display value (e.g. currency). Falls back to value().toLocaleString(). */
  readonly valueText = input<string>('');
  readonly icon = input.required<string>();
  readonly subtitle = input<string>('');
  readonly route = input<string | null>(null);
  readonly accentClass = input<string>('bg-[var(--color-brand-100)] text-[var(--color-brand-600)]');
  readonly variant = input<'default' | 'pro'>('default');
}