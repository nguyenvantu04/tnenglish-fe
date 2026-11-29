import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { TranslocoDirective } from '@jsverse/transloco';
import { WordCaptureDirective } from '../../wordlist/capture/word-capture.directive';
import { Paragraph, ReadingMetadata } from '../api/reading.models';
import { registerReadingTranslations } from '../reading.i18n';

interface HighlightSegments {
  before: string;
  match: string;
  after: string;
}

@Component({
  selector: 'app-reading-passage',
  standalone: true,
  imports: [TranslocoDirective, WordCaptureDirective],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: ` <article
    *transloco="let t"
    [attr.aria-labelledby]="showTitle() ? 'passage-title' : null"
    [attr.aria-label]="showTitle() ? null : metadata().title"
  >
    @if (showTitle()) {
      <h2 id="passage-title" class="mb-6 font-display text-xl font-semibold" lang="en">
        {{ metadata().title }}
      </h2>
    }
    <div class="max-w-prose space-y-6 text-start" lang="en">
      @for (p of paragraphs(); track p.id; let i = $index) {
        @let isHighlighted = highlight() === p.id;
        @let segments = isHighlighted ? matchQuote(p.text, quote()) : null;
        <div
          [id]="'paragraph-' + p.id"
          tabindex="-1"
          class="scroll-mt-20 rounded-lg transition-colors focus:outline-none focus-visible:outline-2 focus-visible:outline-[var(--color-brand-500)]"
          [class.p-1]="!reviewMode()"
          [class.bg-[var(--color-brand-50)]]="!reviewMode() && isHighlighted"
          [class.border-l-2]="reviewMode() && isHighlighted"
          [class.border-[var(--color-brand-500)]]="reviewMode() && isHighlighted"
          [class.pl-4]="reviewMode() && isHighlighted"
          [class.rounded-l-none]="reviewMode() && isHighlighted"
        >
          <div class="mb-2 flex flex-wrap items-center gap-2">
            <span
              class="text-sm font-semibold tabular-nums"
              [class.text-[var(--color-brand-600)]]="reviewMode() && isHighlighted"
              [class.text-[var(--color-on-surface-muted)]]="!(reviewMode() && isHighlighted)"
              >{{ label(i) }}.</span
            >
            @if (reviewMode() && isHighlighted) {
              <span
                class="rounded-full bg-[var(--color-brand-50)] px-2 py-0.5 text-2xs font-semibold text-[var(--color-brand-700)]"
              >
                {{
                  t(segments ? 'reading.reviewEvidenceQuote' : 'reading.reviewEvidenceParagraph')
                }}
              </span>
            }
          </div>
          <p
            appWordCapture
            captureSource="READING"
            [captureRef]="sourceRef()"
            [captureDisabled]="!pointerCapture()"
            class="whitespace-pre-line text-[var(--color-on-surface)]"
            [class.text-base]="reviewMode()"
            [class.leading-7]="reviewMode()"
            [class.text-lg]="!reviewMode()"
            [class.leading-relaxed]="!reviewMode()"
          >
            @if (segments) {
              {{ segments.before
              }}<mark
                class="rounded bg-[var(--color-brand-100)] px-1 py-0.5 text-[var(--color-on-surface)] underline decoration-[var(--color-brand-600)] decoration-2 underline-offset-4"
                >{{ segments.match }}</mark
              >{{ segments.after }}
            } @else {
              {{ p.text }}
            }
          </p>
        </div>
      }
    </div>
    @if (metadata().provenance; as source) {
      <footer
        class="mt-8 border-t border-[var(--hairline)] pt-4 text-xs leading-relaxed text-[var(--color-on-surface-muted)]"
      >
        <span>{{ t('reading.source') }}: </span
        ><a
          [href]="safeUrl(source.sourceUrl)"
          target="_blank"
          rel="noopener noreferrer"
          class="text-[var(--color-brand-600)]"
          >{{ source.sourceName }}</a
        >
        <p class="mt-2">{{ source.attribution }}</p>
      </footer>
    }
  </article>`,
})
export class ReadingPassage {
  readonly i18n = registerReadingTranslations();
  readonly metadata = input.required<ReadingMetadata>();
  readonly paragraphs = input.required<Paragraph[]>();
  readonly sourceRef = input('');
  readonly highlight = input('');
  readonly quote = input('');
  readonly pointerCapture = input(false);
  readonly showTitle = input(true);
  readonly reviewMode = input(false);

  label(index: number) {
    return String.fromCharCode(65 + index);
  }

  safeUrl(url: string) {
    return /^https?:\/\//i.test(url) ? url : null;
  }

  /** Find exact or whitespace/case-tolerant span in paragraph text without fabricating highlights. */
  matchQuote(text: string, rawQuote: string): HighlightSegments | null {
    const q = rawQuote.trim();
    if (!q) return null;

    const exactIdx = text.indexOf(q);
    if (exactIdx >= 0) {
      return {
        before: text.slice(0, exactIdx),
        match: text.slice(exactIdx, exactIdx + q.length),
        after: text.slice(exactIdx + q.length),
      };
    }

    const lowerIdx = text.toLowerCase().indexOf(q.toLowerCase());
    if (lowerIdx >= 0) {
      return {
        before: text.slice(0, lowerIdx),
        match: text.slice(lowerIdx, lowerIdx + q.length),
        after: text.slice(lowerIdx + q.length),
      };
    }

    // Linear-time whitespace-collapsed case-insensitive match without dynamic RegExp
    const normChars: string[] = [];
    const indexMap: number[] = [];
    let inSpace = false;
    for (let i = 0; i < text.length; i++) {
      const ch = text[i];
      if (/\s/.test(ch)) {
        if (!inSpace && normChars.length > 0) {
          normChars.push(' ');
          indexMap.push(i);
          inSpace = true;
        }
      } else {
        normChars.push(ch.toLowerCase());
        indexMap.push(i);
        inSpace = false;
      }
    }
    const normalizedText = normChars.join('');
    const normalizedQuote = q.toLowerCase().replace(/\s+/g, ' ');
    const normIdx = normalizedText.indexOf(normalizedQuote);
    if (normIdx >= 0) {
      const start = indexMap[normIdx];
      const endPos = normIdx + normalizedQuote.length - 1;
      const end = endPos < indexMap.length ? indexMap[endPos] + 1 : text.length;
      return {
        before: text.slice(0, start),
        match: text.slice(start, end),
        after: text.slice(end),
      };
    }

    return null;
  }
}
