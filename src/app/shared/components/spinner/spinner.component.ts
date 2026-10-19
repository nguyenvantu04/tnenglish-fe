import { ChangeDetectionStrategy, Component, input } from '@angular/core';

@Component({
  selector: 'app-spinner',
  standalone: true,
  template: `
    <div class="spinner" [class]="'spinner-' + size()">
      <svg viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
        <circle cx="12" cy="12" r="10" stroke="currentColor" stroke-opacity="0.2" stroke-width="3"/>
        <path d="M12 2a10 10 0 0 1 10 10" stroke="currentColor" stroke-width="3" stroke-linecap="round"/>
      </svg>
    </div>
  `,
  styles: `
    .spinner {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      color: var(--color-brand-500, #d92d7d);
      animation: appSpinnerRotate 0.75s linear infinite;
    }
    .spinner-sm svg { width: 1rem; height: 1rem; }
    .spinner-md svg { width: 1.5rem; height: 1.5rem; }
    .spinner-lg svg { width: 2.5rem; height: 2.5rem; }
    @keyframes appSpinnerRotate { to { transform: rotate(360deg); } }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SpinnerComponent {
  readonly size = input<'sm' | 'md' | 'lg'>('md');
}
