import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { MascotComponent } from '../mascot/mascot';

export type BrandLogoVariant = 'horizontal' | 'vertical' | 'mascot' | 'head' | 'wordmark';
export type BrandLogoSize = 'sm' | 'md' | 'lg';

const MASCOT_CLASS: Record<BrandLogoSize, string> = {
  sm: 'h-9 w-9',
  md: 'h-10 w-10',
  lg: 'h-12 w-12',
};

const VERTICAL_MASCOT_CLASS: Record<BrandLogoSize, string> = {
  sm: 'h-14 w-14',
  md: 'h-20 w-20',
  lg: 'h-28 w-28',
};

const HEAD_CLASS: Record<BrandLogoSize, string> = {
  sm: 'h-8 w-8',
  md: 'h-10 w-10',
  lg: 'h-12 w-12',
};

const WORDMARK_CLASS: Record<BrandLogoSize, string> = {
  sm: 'h-[19px] w-auto',
  md: 'h-[22px] w-auto',
  lg: 'h-7 w-auto',
};

const SOLO_WORDMARK_CLASS: Record<BrandLogoSize, string> = {
  sm: 'h-[17px] w-auto',
  md: 'h-[22px] w-auto',
  lg: 'h-7 w-auto',
};

/**
 * Shared TN English brand logo backed by animation-ready layered SVGs in `public/brand/`.
 * Full-body mascot pairs with the bubble wordmark across headers/sidebars; intact head SVG
 * is used for tab favicons and compact badges.
 */
@Component({
  selector: 'app-brand-logo',
  standalone: true,
  imports: [MascotComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    class: 'inline-flex shrink-0 items-center select-none',
  },
  template: `
    @if (label(); as accessibleLabel) {
      <span class="sr-only">{{ accessibleLabel }}</span>
    }

    @switch (variant()) {
      @case ('horizontal') {
        <span class="inline-flex items-center" [class]="horizontalGapClass()">
          <app-mascot [mood]="animated() ? 'hover' : 'static'" [svgClass]="mascotClass()" />
          <img
            src="/brand/wordmark.svg"
            width="316"
            height="64"
            alt=""
            aria-hidden="true"
            decoding="async"
            draggable="false"
            class="shrink-0 object-contain"
            [class]="wordmarkClass()"
          />
        </span>
      }
      @case ('vertical') {
        <span class="inline-flex flex-col items-center" [class]="verticalGapClass()">
          <app-mascot [mood]="animated() ? 'hover' : 'static'" [svgClass]="verticalMascotClass()" />
          <img
            src="/brand/wordmark.svg"
            width="316"
            height="64"
            alt=""
            aria-hidden="true"
            decoding="async"
            draggable="false"
            class="shrink-0 object-contain"
            [class]="wordmarkClass()"
          />
        </span>
      }
      @case ('mascot') {
        <app-mascot [mood]="animated() ? 'hover' : 'static'" [svgClass]="mascotClass()" />
      }
      @case ('head') {
        <img
          src="/brand/mascot-head.svg"
          width="240"
          height="240"
          alt=""
          aria-hidden="true"
          decoding="async"
          draggable="false"
          class="shrink-0 object-contain"
          [class]="headClass()"
        />
      }
      @case ('wordmark') {
        <img
          src="/brand/wordmark.svg"
          width="316"
          height="64"
          alt=""
          aria-hidden="true"
          decoding="async"
          draggable="false"
          class="shrink-0 object-contain"
          [class]="soloWordmarkClass()"
        />
      }
    }
  `,
})
export class BrandLogoComponent {
  readonly variant = input<BrandLogoVariant>('horizontal');
  readonly size = input<BrandLogoSize>('md');
  readonly label = input<string | null>(null);
  readonly animated = input<boolean>(true);

  protected readonly mascotClass = computed(() => MASCOT_CLASS[this.size()]);
  protected readonly verticalMascotClass = computed(() => VERTICAL_MASCOT_CLASS[this.size()]);
  protected readonly headClass = computed(() => HEAD_CLASS[this.size()]);
  protected readonly wordmarkClass = computed(() => WORDMARK_CLASS[this.size()]);
  protected readonly soloWordmarkClass = computed(() => SOLO_WORDMARK_CLASS[this.size()]);
  protected readonly horizontalGapClass = computed(() =>
    this.size() === 'lg' ? 'gap-2.5' : 'gap-2',
  );
  protected readonly verticalGapClass = computed(() =>
    this.size() === 'sm' ? 'gap-1.5' : this.size() === 'lg' ? 'gap-2.5' : 'gap-2',
  );
}
