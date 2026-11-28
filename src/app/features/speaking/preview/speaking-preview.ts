import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  HostListener,
  Injector,
  afterNextRender,
  computed,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { CdkTrapFocus } from '@angular/cdk/a11y';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { NgOptionComponent, NgSelectComponent } from '@ng-select/ng-select';
import { TranslocoDirective, TranslocoService, provideTranslocoScope } from '@jsverse/transloco';
import { of } from 'rxjs';
import { AuthService } from '../../../core/services/auth.service';
import { StrokeIcon } from '../../../shared/components/stroke-icon/stroke-icon';
import { DropdownDefaultsDirective } from '../../../shared/directives/dropdown-defaults';
import { HomeSidebarComponent } from '../../home/components/home-sidebar/home-sidebar';
import { UserService } from '../../user/services/user-service';
import { WordlistStore } from '../../wordlist/services/wordlist-store';
import {
  LessonId,
  LessonKind,
  PreviewHistoryItem,
  PreviewLesson,
  PreviewMessage,
  PreviewScreen,
  SPEAKING_PREVIEW_HISTORY,
  SPEAKING_PREVIEW_LESSONS,
} from './speaking-preview.data';
import { SPEAKING_PREVIEW_EN, SPEAKING_PREVIEW_VI } from './speaking-preview.i18n';

type Modal = 'goals' | 'finish' | 'conversation' | 'delete' | null;

/** Isolated visual prototype: no Speaking API, microphone, AI, audio or progress writes. */
@Component({
  selector: 'app-speaking-preview',
  standalone: true,
  imports: [
    NgTemplateOutlet,
    CdkTrapFocus,
    FormsModule,
    RouterLink,
    NgSelectComponent,
    NgOptionComponent,
    TranslocoDirective,
    StrokeIcon,
    DropdownDefaultsDirective,
    HomeSidebarComponent,
  ],
  providers: [
    {
      provide: UserService,
      useValue: {
        getMe: () =>
          of({
            data: {
              userName: 'Minh Anh',
              email: 'preview@tnenglish.com',
              role: 'USER',
              premiumActive: true,
            },
          }),
      },
    },
    { provide: WordlistStore, useValue: { learningCount: () => 0 } },
    { provide: AuthService, useValue: { logout: () => of(null) } },
    provideTranslocoScope({
      scope: 'speaking-preview',
      alias: 'speakingPreview',
      loader: {
        vi: () => Promise.resolve(SPEAKING_PREVIEW_VI),
        en: () => Promise.resolve(SPEAKING_PREVIEW_EN),
      },
    }),
  ],
  templateUrl: './speaking-preview.html',
  styleUrl: './speaking-preview.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SpeakingPreviewComponent {
  private readonly transloco = inject(TranslocoService);
  private readonly injector = inject(Injector);
  private readonly route = inject(ActivatedRoute);
  private opener: HTMLElement | null = null;
  private messageId = 0;
  private historyId = 10;

  readonly sidebar = viewChild(HomeSidebarComponent);
  readonly screenHeading = viewChild<ElementRef<HTMLElement>>('screenHeading');
  readonly chatBox = viewChild<ElementRef<HTMLElement>>('chatBox');
  readonly answerInput = viewChild<ElementRef<HTMLTextAreaElement>>('answerInput');
  readonly micControl = viewChild<ElementRef<HTMLButtonElement>>('micControl');
  readonly activeLang = toSignal(this.transloco.langChanges$, {
    initialValue: this.transloco.getActiveLang(),
  });
  readonly lessons = SPEAKING_PREVIEW_LESSONS;
  readonly goalIndices = [0, 1, 2];
  readonly screens: readonly PreviewScreen[] = ['library', 'history'];
  readonly levels = ['A1', 'A2', 'B1', 'B2'];
  readonly kinds: readonly ('all' | LessonKind)[] = ['all', 'roleplay', 'topic', 'free'];
  readonly screen = signal<PreviewScreen>('library');
  readonly selected = signal<LessonId>('cafe');
  readonly kind = signal<'all' | LessonKind>('all');
  readonly query = signal('');
  readonly level = signal('');
  readonly drawer = signal(false);
  readonly modal = signal<Modal>(null);
  readonly voice = signal('warm');
  readonly duration = signal(5);
  readonly feedbackTiming = signal('turn');
  readonly freeTopic = signal('');
  readonly supportOpen = signal(false);
  readonly settingsOpen = signal(false);
  readonly recording = signal(false);
  readonly muted = signal(false);
  readonly showTyped = signal(false);
  readonly typed = signal('');
  readonly hintOpen = signal(false);
  readonly step = signal(0);
  readonly assessedSteps = signal<readonly number[]>([]);
  readonly voiceSeconds = signal(0);
  readonly messages = signal<readonly PreviewMessage[]>([]);
  readonly lastAssessed = signal(false);
  readonly customAnswer = signal(false);
  readonly history = signal<readonly PreviewHistoryItem[]>(SPEAKING_PREVIEW_HISTORY);
  readonly historyFilter = signal('all');
  readonly historyPage = signal(0);
  readonly deleteId = signal<number | null>(null);

  readonly lesson = computed(
    () => this.lessons.find((item) => item.id === this.selected()) ?? this.lessons[0],
  );
  readonly filtered = computed(() => {
    const query = this.query().trim().toLocaleLowerCase();
    this.activeLang();
    return this.lessons.filter(
      (item) =>
        item.kind !== 'free' &&
        (this.kind() === 'all' || item.kind === this.kind()) &&
        (!this.level() || item.level === this.level()) &&
        (!query ||
          `${this.transloco.translate('speakingPreview.' + this.key(item, 'title'))} ${this.transloco.translate('speakingPreview.' + this.key(item, 'description'))}`
            .toLocaleLowerCase()
            .includes(query)),
    );
  });
  readonly answers = computed(() =>
    this.messages().filter((message) => message.role === 'learner'),
  );
  readonly done = computed(() => this.assessedSteps().length);
  readonly complete = computed(() => this.step() >= this.lesson().turns.length);
  readonly questionIndex = computed(() => Math.min(this.step() + 1, 3));
  readonly correctionPresent = computed(
    () =>
      this.lesson().id === 'cafe' &&
      this.answers().some((message) => message.text.includes('How much it is?')),
  );
  readonly resultStopped = computed(() => !this.complete());
  readonly isFree = computed(() => this.lesson().kind === 'free');
  readonly currentTurn = computed(
    () => this.lesson().turns[Math.min(this.step(), this.lesson().turns.length - 1)],
  );
  readonly currentHint = computed(() =>
    this.currentTurn().answer.replace('How much it is?', 'How much is it?'),
  );
  readonly clock = computed(() =>
    this.formatTime(Math.max(0, this.duration() * 60 - this.voiceSeconds())),
  );
  readonly historyFiltered = computed(() =>
    this.history().filter(
      (item) =>
        this.historyFilter() === 'all' ||
        (this.historyFilter() === 'stopped' ? item.stopped : !item.stopped),
    ),
  );
  readonly historyPages = computed(() => Math.max(1, Math.ceil(this.historyFiltered().length / 4)));
  readonly historyRows = computed(() =>
    this.historyFiltered().slice(this.historyPage() * 4, this.historyPage() * 4 + 4),
  );
  readonly totalMinutes = computed(() =>
    Math.round(this.history().reduce((sum, item) => sum + item.seconds, 0) / 60),
  );

  constructor() {
    const params = this.route.snapshot.queryParamMap;
    const id = params.get('lesson');
    const lesson = this.lessons.find((item) => item.id === id);
    if (lesson) this.selected.set(lesson.id);
    const view = params.get('view');
    if (view === 'room' || view === 'result') {
      this.seedConversation(view === 'result' ? 3 : 1);
      this.screen.set(view);
    } else if (view === 'setup' || view === 'history') {
      this.screen.set(view);
    }
    afterNextRender(() => this.sidebar()?.active.set('/home/speaking'));
  }

  key(lesson: PreviewLesson, field: string): string {
    return `lessons.${lesson.id}.${field}`;
  }

  lookup(id: LessonId): PreviewLesson {
    return this.lessons.find((lesson) => lesson.id === id) ?? this.lessons[0];
  }

  navigate(screen: PreviewScreen): void {
    this.recording.set(false);
    this.screen.set(screen);
    this.drawer.set(false);
    afterNextRender(
      () => {
        const heading = this.screenHeading()?.nativeElement;
        heading?.closest('main')?.scrollTo({ top: 0, behavior: 'instant' });
        heading?.focus({ preventScroll: true });
      },
      { injector: this.injector },
    );
  }

  selectLesson(lesson: PreviewLesson): void {
    this.selected.set(lesson.id);
    this.duration.set(lesson.minutes);
    this.supportOpen.set(false);
    this.settingsOpen.set(false);
    this.navigate('setup');
  }

  clearFilters(): void {
    this.kind.set('all');
    this.query.set('');
    this.level.set('');
  }

  start(): void {
    this.seedConversation(0);
    this.navigate('room');
  }

  private seedConversation(count: number): void {
    const lesson = this.lesson();
    this.messages.set([{ id: ++this.messageId, role: 'partner', text: lesson.greeting }]);
    this.step.set(0);
    this.assessedSteps.set([]);
    this.voiceSeconds.set(0);
    this.recording.set(false);
    this.muted.set(false);
    this.showTyped.set(false);
    this.hintOpen.set(false);
    this.typed.set('');
    this.lastAssessed.set(false);
    this.customAnswer.set(false);
    for (let index = 0; index < count; index++) this.appendAnswer('voice');
  }

  toggleRecording(): void {
    if (this.muted() || this.complete()) return;
    if (this.recording()) {
      this.recording.set(false);
      this.appendAnswer('voice');
      return;
    }
    this.showTyped.set(false);
    this.recording.set(true);
  }

  toggleMute(): void {
    this.recording.set(false);
    this.muted.update((value) => !value);
  }

  toggleTyped(): void {
    this.recording.set(false);
    this.showTyped.update((value) => !value);
    if (this.showTyped()) {
      afterNextRender(() => this.answerInput()?.nativeElement.focus(), { injector: this.injector });
    }
  }

  submitTyped(): void {
    const text = this.typed().trim();
    if (!text || this.complete()) return;
    this.appendAnswer('text', text);
    this.typed.set('');
  }

  typedKeydown(event: KeyboardEvent): void {
    if (event.key === 'Enter' && !event.shiftKey && !event.isComposing) {
      event.preventDefault();
      this.submitTyped();
    }
  }

  private appendAnswer(input: 'voice' | 'text', text?: string): void {
    const index = this.step();
    const fixture = this.lesson().turns[index];
    if (!fixture) return;
    const assessed = input === 'voice' || text === fixture.answer || text === this.currentHint();
    this.messages.update((messages) => [
      ...messages,
      { id: ++this.messageId, role: 'learner', text: text ?? fixture.answer, input },
      ...(assessed
        ? [{ id: ++this.messageId, role: 'partner' as const, text: fixture.reply }]
        : []),
    ]);
    if (assessed) this.assessedSteps.update((steps) => [...steps, index]);
    if (input === 'voice') this.voiceSeconds.update((seconds) => seconds + fixture.seconds);
    this.lastAssessed.set(assessed);
    this.customAnswer.set(!assessed);
    if (assessed) this.step.update((value) => value + 1);
    this.hintOpen.set(false);
    afterNextRender(
      () => {
        const box = this.chatBox()?.nativeElement;
        if (box) box.scrollTop = box.scrollHeight;
      },
      { injector: this.injector },
    );
  }

  openModal(modal: Modal): void {
    this.opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    this.modal.set(modal);
  }

  closeModal(): void {
    const opener = this.opener;
    this.opener = null;
    this.modal.set(null);
    afterNextRender(
      () => {
        if (opener?.isConnected) opener.focus();
      },
      { injector: this.injector },
    );
  }

  @HostListener('document:keydown.escape', ['$event'])
  escape(event: Event): void {
    if (this.modal()) {
      event.preventDefault();
      this.closeModal();
    }
  }

  backdrop(event: MouseEvent): void {
    if (event.target === event.currentTarget) this.closeModal();
  }

  finish(): void {
    this.modal.set(null);
    this.opener = null;
    this.recording.set(false);
    if (this.answers().length > 0) {
      this.history.update((history) => [
        {
          id: ++this.historyId,
          lessonId: this.lesson().id,
          daysAgo: 0,
          time: new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit' }).format(
            new Date(),
          ),
          seconds: this.voiceSeconds(),
          steps: this.step(),
          stopped: !this.complete(),
          messages: [...this.messages()],
          assessedSteps: [...this.assessedSteps()],
        },
        ...history,
      ]);
    }
    this.navigate('result');
  }

  openHistory(item: PreviewHistoryItem, conversation = false): void {
    this.selected.set(item.lessonId);
    this.duration.set(this.lookup(item.lessonId).minutes);
    this.seedConversation(item.messages ? 0 : item.steps);
    if (item.messages) {
      this.messages.set(item.messages);
      this.step.set(item.steps);
      this.assessedSteps.set(item.assessedSteps ?? []);
    }
    this.voiceSeconds.set(item.seconds);
    this.navigate('result');
    if (conversation) {
      afterNextRender(() => this.openModal('conversation'), { injector: this.injector });
    }
  }

  requestDelete(item: PreviewHistoryItem): void {
    this.deleteId.set(item.id);
    this.openModal('delete');
  }

  removeHistory(): void {
    const id = this.deleteId();
    this.history.update((history) => history.filter((item) => item.id !== id));
    this.historyPage.set(Math.min(this.historyPage(), this.historyPages() - 1));
    this.modal.set(null);
    this.opener = null;
    this.navigate('history');
  }

  changeHistoryFilter(value: string): void {
    this.historyFilter.set(value);
    this.historyPage.set(0);
  }

  dateLabel(item: PreviewHistoryItem): string {
    this.activeLang();
    if (item.daysAgo < 2)
      return this.transloco.translate(
        `speakingPreview.${item.daysAgo === 0 ? 'today' : 'yesterday'}`,
      );
    const date = new Date();
    date.setDate(date.getDate() - item.daysAgo);
    return new Intl.DateTimeFormat(this.activeLang() === 'en' ? 'en-GB' : 'vi-VN', {
      day: 'numeric',
      month: 'numeric',
    }).format(date);
  }

  formatTime(seconds: number): string {
    return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
  }

  toggleLanguage(): void {
    this.transloco.setActiveLang(this.activeLang() === 'vi' ? 'en' : 'vi');
  }
}
