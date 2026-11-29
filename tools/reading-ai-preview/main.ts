import { ChangeDetectionStrategy, Component, Injectable, inject, signal } from '@angular/core';
import { bootstrapApplication } from '@angular/platform-browser';
import {
  provideTransloco,
  TranslocoDirective,
  TranslocoLoader,
  TranslocoService,
  Translation,
} from '@jsverse/transloco';
import { of } from 'rxjs';
import { StrokeIcon } from '../../src/app/shared/components/stroke-icon/stroke-icon';
import { BrandLogoComponent } from '../../src/app/shared/components/brand-logo/brand-logo';
import { EN, VI } from './preview.i18n';

type State = 'idle' | 'loading' | 'ready' | 'error';
const QUESTIONS = [
  {
    text: 'The library opens on Sundays.',
    type: 'type1',
    chosen: 'False',
    answer: 'Not Given',
    correct: false,
    paragraph: 'B',
    quote:
      'From Monday to Friday, the library now stays open until eight in the evening instead of closing at five.',
    options: [],
  },
  {
    text: 'Why did the library introduce its new activities?',
    type: 'type2',
    chosen: 'B',
    answer: 'C',
    correct: false,
    paragraph: 'C',
    quote:
      'Before choosing the activities, the library team asked local residents what they wanted.',
    options: [
      { id: 'A', text: 'To earn more money from visitors' },
      { id: 'B', text: 'To help students study in the evening' },
      { id: 'C', text: 'To respond to local people’s interests' },
    ],
  },
  {
    text: 'Library members can borrow books without paying.',
    type: 'type1',
    chosen: 'True',
    answer: 'True',
    correct: true,
    paragraph: 'A',
    quote: 'Borrowing books is free for members, and joining the library costs nothing.',
    options: [],
  },
];

@Component({
  selector: 'app-root',
  standalone: true,
  imports: [TranslocoDirective, StrokeIcon, BrandLogoComponent],
  templateUrl: './preview.html',
  styleUrl: './preview.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class ReadingAiPreview {
  readonly lang = inject(TranslocoService);
  readonly selected = signal(0);
  readonly questions = QUESTIONS;
  readonly states = signal<State[]>(['idle', 'idle', 'idle']);
  readonly opened = signal([false, false, false]);
  readonly feedback = signal<(string | null)[]>([null, null, null]);
  readonly passageOpen = signal(false);
  readonly highlight = signal('');
  readonly navigationNote = signal(false);
  private generation = 0;

  get question() {
    return QUESTIONS[this.selected()];
  }
  get state() {
    return this.states()[this.selected()];
  }
  get isOpen() {
    return this.opened()[this.selected()];
  }

  setLanguage(language: string) {
    this.lang.setActiveLang(language);
    document.documentElement.lang = language;
  }
  choose(index: number) {
    if (index < 0 || index >= QUESTIONS.length) return;
    this.selected.set(index);
    this.highlight.set('');
  }
  toggle() {
    const index = this.selected();
    this.opened.update((values) => values.map((value, i) => (i === index ? !value : value)));
    if (this.isOpen && this.state === 'idle') this.request();
  }
  request() {
    const index = this.selected();
    const generation = this.generation;
    this.states.update((values) => values.map((value, i) => (i === index ? 'loading' : value)));
    // Local-only interaction demo: no HTTP client, provider call or learner-data write.
    window.setTimeout(() => {
      if (generation !== this.generation) return;
      this.states.update((values) => values.map((value, i) => (i === index ? 'ready' : value)));
    }, 1000);
  }
  showError() {
    this.generation++;
    this.states.update((values) => values.map((value) => (value === 'loading' ? 'idle' : value)));
    const index = this.selected();
    this.opened.update((values) => values.map((value, i) => (i === index ? true : value)));
    this.states.update((values) => values.map((value, i) => (i === index ? 'error' : value)));
  }
  reset() {
    this.generation++;
    this.selected.set(0);
    this.states.set(['idle', 'idle', 'idle']);
    this.opened.set([false, false, false]);
    this.feedback.set([null, null, null]);
    this.highlight.set('');
    this.passageOpen.set(false);
  }
  giveFeedback(value: string) {
    const index = this.selected();
    this.feedback.update((values) => values.map((current, i) => (i === index ? value : current)));
  }
  jump() {
    this.highlight.set(this.question.paragraph);
    this.passageOpen.set(true);
    window.setTimeout(() => {
      const paragraph = document.getElementById(`paragraph-${this.question.paragraph}`);
      paragraph?.scrollIntoView({ block: 'center' });
      paragraph?.focus({ preventScroll: true });
    });
  }
  back() {
    const trigger = document.getElementById('ai-trigger');
    trigger?.scrollIntoView({ block: 'center' });
    trigger?.focus({ preventScroll: true });
  }
}

@Injectable({ providedIn: 'root' })
class PreviewLoader implements TranslocoLoader {
  getTranslation(language: string) {
    return of<Translation>({ p: language === 'en' ? EN : VI });
  }
}
bootstrapApplication(ReadingAiPreview, {
  providers: [
    provideTransloco({
      config: {
        availableLangs: ['vi', 'en'],
        defaultLang: 'vi',
        reRenderOnLangChange: true,
        prodMode: false,
      },
      loader: PreviewLoader,
    }),
  ],
}).catch(console.error);
