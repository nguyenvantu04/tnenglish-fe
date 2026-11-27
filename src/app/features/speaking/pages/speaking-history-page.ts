import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { TranslocoDirective } from '@jsverse/transloco';
import { NgOptionComponent, NgSelectComponent } from '@ng-select/ng-select';
import { DropdownDefaultsDirective } from '../../../shared/directives/dropdown-defaults';
import { HomeSidebarComponent } from '../../home/components/home-sidebar/home-sidebar';
import { LanguageSwitcherComponent } from '../../../shared/components/language-switcher/language-switcher';
import { StrokeIcon } from '../../../shared/components/stroke-icon/stroke-icon';
import { PaginationComponent } from '../../../shared/components/pagination/pagination';
import { SpeakingApi } from '../speaking.api';
import { SpeakingSession } from '../speaking.models';

@Component({
  selector: 'app-speaking-history-page',
  standalone: true,
  imports: [
    FormsModule,
    RouterLink,
    TranslocoDirective,
    NgSelectComponent,
    NgOptionComponent,
    DropdownDefaultsDirective,
    PaginationComponent,
    HomeSidebarComponent,
    LanguageSwitcherComponent,
    StrokeIcon,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './speaking-history-page.html',
})
export class SpeakingHistoryPage {
  private readonly api = inject(SpeakingApi);

  readonly drawer = signal(false);
  readonly items = signal<SpeakingSession[]>([]);
  readonly page = signal(0);
  readonly pageSize = 20;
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
  readonly statuses = ['READY', 'IN_PROGRESS', 'FINISHING', 'SCORING', 'COMPLETED', 'SCORING_FAILED', 'CANCELLED'] as const;
  readonly totalPages = computed(() => Math.max(1, Math.ceil(this.total() / this.pageSize)));
  readonly filtered = this.items;
  readonly completedCount = computed(() => this.items().filter((s) => s.status === 'COMPLETED').length);
  readonly activeCount = computed(() => this.items().filter((s) => this.isActiveSession(s.status)).length);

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

  clearFilters() {
    this.modeFilter.set(null);
    this.lessonModeFilter.set(null);
    this.statusFilter.set(null);
    this.from.set('');
    this.to.set('');
    this.load(0);
  }

  load(page: number) {
    this.loading.set(true);
    this.confirmingId.set(null);
    const generation = ++this.generation;
    this.api
      .history(page, {
        mode: this.modeFilter() ?? '',
        lessonMode: this.lessonModeFilter() ?? '',
        status: this.statusFilter() ?? '',
        from: this.from(),
        to: this.to(),
      })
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

  confirmRemove(id: string) {
    if (this.deleting()) return;
    this.deleting.set(true);
    this.deleteError.set(false);
    this.api.remove(id).subscribe({
      next: () => {
        this.deleting.set(false);
        this.confirmingId.set(null);
        this.load(this.page());
      },
      error: () => {
        this.deleting.set(false);
        this.deleteError.set(true);
      },
    });
  }
}
