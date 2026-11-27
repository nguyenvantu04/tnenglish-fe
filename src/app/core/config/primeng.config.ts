import { providePrimeNG } from 'primeng/config';
import { definePreset } from '@primeuix/themes';
import Aura from '@primeuix/themes/aura';

/** PrimeNG owns control borders/focus; do not wrap its controls in `.field`. */
export const tnEnglishThemeTokens = {
  components: {
    button: {
      colorScheme: {
        light: {
          root: {
            secondary: {
              background: 'var(--color-surface-bright)',
              hoverBackground: 'var(--color-brand-50)',
              activeBackground: 'var(--color-brand-100)',
              borderColor: 'var(--color-outline)',
              hoverBorderColor: 'var(--color-brand-600)',
              activeBorderColor: 'var(--color-brand-700)',
              color: 'var(--color-on-surface)',
              hoverColor: 'var(--color-brand-700)',
              activeColor: 'var(--color-brand-700)',
              focusRing: {
                color: 'var(--color-brand-500)',
                shadow: 'none',
              },
            },
            danger: {
              background: 'var(--color-danger-600)',
              hoverBackground: 'var(--color-danger-700)',
              activeBackground: 'var(--color-danger-700)',
              borderColor: 'var(--color-danger-600)',
              hoverBorderColor: 'var(--color-danger-700)',
              activeBorderColor: 'var(--color-danger-700)',
              color: 'var(--color-surface-bright)',
              hoverColor: 'var(--color-surface-bright)',
              activeColor: 'var(--color-surface-bright)',
              focusRing: {
                color: 'var(--color-brand-500)',
                shadow: 'none',
              },
            },
          },
          outlined: {
            primary: {
              borderColor: 'var(--color-brand-600)',
              color: 'var(--color-brand-600)',
              hoverBackground: 'var(--color-brand-50)',
              activeBackground: 'var(--color-brand-100)',
            },
            secondary: {
              borderColor: 'var(--color-outline)',
              color: 'var(--color-on-surface)',
              hoverBackground: 'var(--color-surface-muted)',
              activeBackground: 'var(--color-brand-50)',
            },
            danger: {
              borderColor: 'var(--color-danger-600)',
              color: 'var(--color-danger-600)',
              hoverBackground: 'var(--color-danger-50)',
              activeBackground: 'var(--color-danger-100)',
            },
          },
        },
      },
    },
  },
  semantic: {
    primary: {
      50: 'var(--color-brand-50)',
      100: 'var(--color-brand-100)',
      200: 'var(--color-brand-200)',
      300: 'var(--color-brand-300)',
      400: 'var(--color-brand-400)',
      500: 'var(--color-brand-500)',
      600: 'var(--color-brand-600)',
      700: 'var(--color-brand-700)',
      800: 'var(--color-brand-700)',
      900: 'var(--color-brand-700)',
      950: 'var(--color-brand-700)',
    },
    focusRing: {
      width: '2px',
      style: 'solid',
      color: 'var(--color-brand-500)',
      offset: '2px',
      shadow: '0 0 0 4px color-mix(in srgb, var(--color-brand-500) 15%, transparent)',
    },
    formField: {
      borderRadius: 'var(--radius-token)',
      focusRing: {
        width: '0',
        offset: '0',
        shadow: '0 0 0 4px color-mix(in srgb, var(--color-brand-500) 15%, transparent)',
      },
    },
    colorScheme: {
      light: {
        primary: {
          color: '{primary.500}',
          contrastColor: 'var(--color-surface-bright)',
          hoverColor: '{primary.600}',
          activeColor: '{primary.700}',
        },
        highlight: {
          background: 'var(--color-brand-50)',
          focusBackground: 'var(--color-brand-100)',
          color: 'var(--color-brand-700)',
          focusColor: 'var(--color-brand-700)',
        },
        formField: {
          background: 'var(--color-surface-bright)',
          borderColor: 'var(--color-outline)',
          hoverBorderColor: 'var(--color-brand-400)',
          focusBorderColor: 'var(--color-brand-500)',
          color: 'var(--color-on-surface)',
          placeholderColor: 'var(--color-on-surface-muted)',
          invalidBorderColor: 'var(--color-danger-600)',
        },
        text: {
          color: 'var(--color-on-surface)',
          hoverColor: 'var(--color-on-surface)',
          mutedColor: 'var(--color-on-surface-muted)',
          hoverMutedColor: 'var(--color-on-surface)',
        },
        content: {
          background: 'var(--color-surface-bright)',
          hoverBackground: 'var(--color-surface)',
          borderColor: 'var(--hairline)',
          color: 'var(--color-on-surface)',
          hoverColor: 'var(--color-on-surface)',
        },
      },
    },
  },
};

export const tnEnglishPreset = definePreset(Aura, tnEnglishThemeTokens);

export const tnEnglishPrimeNGOptions = {
  ripple: false,
  theme: {
    preset: tnEnglishPreset,
    options: {
      darkModeSelector: false,
      cssLayer: {
        name: 'primeng',
        order: 'theme, base, primeng, components, utilities',
      },
    },
  },
};

export const provideTnEnglishPrimeNG = () => providePrimeNG(tnEnglishPrimeNGOptions);
