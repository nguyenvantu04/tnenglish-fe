import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  inject,
  signal,
} from '@angular/core';
import { LearnerHeader } from '../../../shared/components/learner-header/learner-header';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { NgOptionComponent, NgSelectComponent } from '@ng-select/ng-select';
import { DropdownDefaultsDirective } from '../../../shared/directives/dropdown-defaults';
import { LearnerNavigation } from '../../../shared/components/learner-header/learner-header';
import { PageScrollDirective } from '../../../core/navigation/page-scroll.directive';
import { MascotComponent } from '../../../shared/components/mascot/mascot';
import { StrokeIcon } from '../../../shared/components/stroke-icon/stroke-icon';
import { PaginationComponent } from '../../../shared/components/pagination/pagination';
import { SpeakingApi } from '../speaking.api';
import { SpeakingSession } from '../speaking.models';

@Component({
  selector: 'app-speaking-history-page',
  standalone: true,
  imports: [
    LearnerHeader,
    FormsModule,
    RouterLink,
    TranslocoDirective,
    NgSelectComponent,
    NgOptionComponent,
    DropdownDefaultsDirective,
    PaginationComponent,
    PageScrollDirective,
    MascotComponent,
    StrokeIcon,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './speaking-history-page.html',
})
export class SpeakingHistoryPage {
  private readonly api = inject(SpeakingApi);
  private readonly destroy = inject(DestroyRef);
  private readonly i18n = inject(TranslocoService);
  readonly activeLang = toSignal(this.i18n.langChanges$, {
    initialValue: this.i18n.getActiveLang(),
  });

  readonly drawer = inject(LearnerNavigation).drawerOpen;
  readonly items = signal<SpeakingSession[]>([]);
  readonly page = signal(0);
  readonly pageSize = signal(20);
  readonly pageSizeOptions = [10, 20, 50] as const;
  readonly total = signal(0);
  readonly loading = signal(true);
  readonly deleting = signal(false);
  readonly error = signal(false);
  readonly deleteError = signal(false);
  readonly confirmingId = signal<string | null>(null);
  readonly modeFilter = signal<string | null>(null);
  readonly lessonModeFilter = signal<string | null>(null);
  readonly statusFilter = signal<string | null>(null);
  readonly from = signal('');
  readonly to = signal('');
  private generation = 0;

  readonly modes = ['REALTIME', 'TURN_BASED'] as const;
  readonly lessonModes = ['ROLEPLAY', 'TOPIC', 'FREE_TALK'] as const;
  readonly statuses = [
    'READY',
    'IN_PROGRESS',
    'FINISHING',
    'SCORING',
    'COMPLETED',
    'SCORING_FAILED',
    'CANCELLED',
  ] as const;
  readonly totalPages = computed(() => Math.max(1, Math.ceil(this.total() / this.pageSize())));
  readonly filtered = this.items;
  readonly completedCount = computed(
    () => this.items().filter((s) => s.status === 'COMPLETED').length,
  );
  readonly activeCount = computed(
    () => this.items().filter((s) => this.isActiveSession(s.status)).length,
  );

  constructor() {
    this.load(0);
  }

  isActiveSession(status: string): boolean {
    return ['READY', 'IN_PROGRESS', 'FINISHING'].includes(status);
  }

  lessonModeLabelKey(lessonMode: string | undefined): string {
    if (lessonMode === 'TOPIC') return 'speaking.topicTitle';
    if (lessonMode === 'FREE_TALK') return 'speaking.freeTalkTitle';
    return 'speaking.roleplayTitle';
  }

  sessionDate(item: SpeakingSession): string {
    const raw = item.createdAt;
    if (!raw || !Number.isFinite(Date.parse(raw))) return '';
    return new Intl.DateTimeFormat(this.activeLang() === 'en' ? 'en-GB' : 'vi-VN', {
      dateStyle: 'medium',
      timeStyle: 'short',
      timeZone: 'Asia/Ho_Chi_Minh',
    }).format(new Date(raw));
  }

  durationLabel(item: SpeakingSession): string {
    const seconds = item.elapsedSeconds;
    if (typeof seconds !== 'number' || !Number.isFinite(seconds)) {
      return this.i18n.translate('speaking.plannedDuration', { minutes: item.plannedSeconds / 60 });
    }
    const total = Math.max(0, Math.floor(seconds));
    return this.i18n.translate('speaking.sessionDuration', {
      minutes: Math.floor(total / 60),
      seconds: String(total % 60).padStart(2, '0'),
    });
  }

  requestRemove(id: string) {
    this.confirmingId.set(id);
    window.requestAnimationFrame(() => document.getElementById(`confirm-delete-${id}`)?.focus());
  }

  cancelRemove(id: string) {
    this.confirmingId.set(null);
    window.requestAnimationFrame(() => document.getElementById(`delete-session-${id}`)?.focus());
  }

  clearFilters() {
    this.modeFilter.set(null);
    this.lessonModeFilter.set(null);
    this.statusFilter.set(null);
    this.from.set('');
    this.to.set('');
    this.load(0);
  }

  load(page: number, size = this.pageSize()) {
    this.loading.set(true);
    this.confirmingId.set(null);
    const generation = ++this.generation;
    this.api
      .history(
        page,
        {
          mode: this.modeFilter() ?? '',
          lessonMode: this.lessonModeFilter() ?? '',
          status: this.statusFilter() ?? '',
          from: this.from(),
          to: this.to(),
        },
        size,
      )
      .pipe(takeUntilDestroyed(this.destroy))
      .subscribe({
        next: (value) => {
          if (generation !== this.generation) return;
          this.page.set(page);
          this.total.set(value.total);
          this.items.set(value.items);
          this.error.set(false);
          this.loading.set(false);
        },
        error: () => {
          if (generation !== this.generation) return;
          this.error.set(true);
          this.loading.set(false);
        },
      });
  }

  setPageSize(size: number) {
    if (!(this.pageSizeOptions as readonly number[]).includes(size)) return;
    this.pageSize.set(size);
    this.load(0, size);
  }

  confirmRemove(id: string) {
    if (this.deleting()) return;
    this.deleting.set(true);
    this.deleteError.set(false);
    this.api
      .remove(id)
      .pipe(takeUntilDestroyed(this.destroy))
      .subscribe({
        next: () => {
          this.deleting.set(false);
          this.confirmingId.set(null);
          this.load(this.items().length === 1 ? Math.max(0, this.page() - 1) : this.page());
          window.requestAnimationFrame(() =>
            document.getElementById('speaking-history-title')?.focus(),
          );
        },
        error: () => {
          this.deleting.set(false);
          this.deleteError.set(true);
        },
      });
  }
}
