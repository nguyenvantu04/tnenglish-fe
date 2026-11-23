import { ChangeDetectionStrategy, Component, DestroyRef, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { PageNavigation, pageIndex } from '../../../../shared/navigation/page-navigation';
import { DOCUMENT } from '@angular/common';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { TranslocoDirective } from '@jsverse/transloco';
import { ButtonModule } from 'primeng/button';
import { DialogModule } from 'primeng/dialog';
import { InputTextModule } from 'primeng/inputtext';
import { TextareaModule } from 'primeng/textarea';
import { MessageModule } from 'primeng/message';
import { AdminTopic, AdminTopicsApi } from '../../services/admin-topics.api';
import { AdminPaginationComponent } from '../../components/admin-pagination/admin-pagination';
import { StrokeIcon } from '../../../../shared/components/stroke-icon/stroke-icon';

@Component({
  selector: 'app-admin-topics-page',
  providers: [PageNavigation],
  standalone: true,
  imports: [
    FormsModule,
    TranslocoDirective,
    ButtonModule,
    DialogModule,
    InputTextModule,
    TextareaModule,
    MessageModule,
    AdminPaginationComponent,
    StrokeIcon,
  ],
  templateUrl: './admin-topics-page.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AdminTopicsPage {
  private readonly api = inject(AdminTopicsApi);
  private readonly navigation = inject(PageNavigation);
  private restoringList = false;
  private readonly document = inject(DOCUMENT);
  private opener: HTMLElement | null = null;
  private readonly destroy = inject(DestroyRef);
  readonly page = signal<
    import('../../../../core/dto/page-response.dto').PageResponse<AdminTopic> | null
  >(null);
  readonly listFailed = signal(false);
  readonly loading = signal(false);
  readonly busy = signal(false);
  readonly error = signal<string | null>(null);
  readonly editing = signal<AdminTopic | null>(null);
  readonly showEditor = signal(false);
  keyword = '';
  name = '';
  nameEn = '';
  description = '';
  private request = 0;
  constructor() {
    this.navigation.panel('editor', this.showEditor, false);
    this.navigation.watch((params) => {
      this.keyword = params['keyword'] ?? '';
      this.restoringList = true;
      try {
        this.load(pageIndex(params['page']));
      } finally {
        this.restoringList = false;
      }
    });
    this.triggerSilentSync();
  }
  load(index = 0) {
    if (
      !this.restoringList &&
      this.navigation.update({ keyword: this.keyword.trim() || null, page: index || null })
    )
      return;
    const request = ++this.request;
    this.loading.set(true);
    this.listFailed.set(false);
    this.error.set(null);
    this.api
      .list(this.keyword.trim(), index)
      .pipe(takeUntilDestroyed(this.destroy))
      .subscribe({
        next: (page) => {
          if (request === this.request) {
            this.page.set(page);
            this.loading.set(false);
          }
        },
        error: () => {
          if (request === this.request) {
            this.loading.set(false);
            this.listFailed.set(true);
            this.error.set('adminTopics.loadError');
          }
        },
      });
  }
  open(topic: AdminTopic | null = null) {
    this.opener = this.document.activeElement as HTMLElement | null;
    this.editing.set(topic);
    this.name = topic?.name ?? '';
    this.nameEn = topic?.nameEn ?? '';
    this.description = topic?.description ?? '';
    this.error.set(null);
    this.showEditor.set(true);
  }
  restoreEditorFocus() {
    if (this.opener?.isConnected) this.opener.focus();
  }
  save() {
    if (this.busy() || !this.name.trim()) return;
    this.busy.set(true);
    this.error.set(null);
    const topic = this.editing();
    const draft = {
      name: this.name.trim(),
      nameEn: this.nameEn.trim() || null,
      description: this.description.trim() || null,
      expectedVersion: topic?.version ?? 0,
    };
    (topic ? this.api.update(topic.id, draft) : this.api.create(draft))
      .pipe(takeUntilDestroyed(this.destroy))
      .subscribe({
        next: () => {
          this.busy.set(false);
          this.showEditor.set(false);
          this.load(this.page()?.page ?? 0);
          this.triggerSilentSync();
        },
        error: (e) => {
          this.busy.set(false);
          this.error.set(e.status === 409 ? 'adminTopics.conflict' : 'adminTopics.saveError');
        },
      });
  }
  toggle(topic: AdminTopic) {
    if (this.busy()) return;
    this.busy.set(true);
    this.error.set(null);
    this.api
      .status(topic)
      .pipe(takeUntilDestroyed(this.destroy))
      .subscribe({
        next: () => {
          this.busy.set(false);
          this.load(this.page()?.page ?? 0);
          this.triggerSilentSync();
        },
        error: (e) => {
          this.busy.set(false);
          this.error.set(e.status === 409 ? 'adminTopics.conflict' : 'adminTopics.saveError');
        },
      });
  }

  private triggerSilentSync(): void {
    for (const module of ['vocabulary', 'dictation'] as const) {
      this.api
        .sync(module, true)
        .pipe(takeUntilDestroyed(this.destroy))
        .subscribe({
          next: () => {},
          error: () => {},
        });
    }
  }
}
