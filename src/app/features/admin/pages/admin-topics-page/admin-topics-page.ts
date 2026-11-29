import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  effect,
  inject,
  signal,
  untracked,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute } from '@angular/router';
import { PageNavigation, pageIndex } from '../../../../shared/navigation/page-navigation';
import { DOCUMENT } from '@angular/common';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { ButtonModule } from 'primeng/button';
import { DialogModule } from 'primeng/dialog';
import { InputTextModule } from 'primeng/inputtext';
import { TextareaModule } from 'primeng/textarea';
import { MessageModule } from 'primeng/message';
import { AdminTopic, AdminTopicsApi, ContentModule } from '../../services/admin-topics.api';
import { AdminPaginationComponent } from '../../components/admin-pagination/admin-pagination';
import { StrokeIcon } from '../../../../shared/components/stroke-icon/stroke-icon';
import { AuthService } from '../../../../core/services/auth.service';
import { ToastService } from '../../../../shared/services/toast.service';
import { Subscription, timeout } from 'rxjs';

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
  host: { '(document:keydown.escape)': 'escape($event)' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AdminTopicsPage {
  private readonly api = inject(AdminTopicsApi);
  private readonly navigation = inject(PageNavigation);
  private readonly auth = inject(AuthService);
  private readonly toast = inject(ToastService);
  private readonly transloco = inject(TranslocoService);
  private readonly document = inject(DOCUMENT);
  private readonly destroy = inject(DestroyRef);
  readonly module = inject(ActivatedRoute).snapshot.data['module'] as ContentModule | undefined;
  readonly titleKey = this.module ? `adminModules.${this.module}.categories` : 'adminTopics.title';
  readonly descriptionKey = this.module
    ? `adminModules.${this.module}.categoryHint`
    : 'adminTopics.description';
  private restoringList = false;
  private opener: HTMLElement | null = null;
  private read?: Subscription;
  private write?: Subscription;
  private request = 0;
  private revision = this.auth.authRevision();
  private destroyed = false;
  readonly page = signal<
    import('../../../../core/dto/page-response.dto').PageResponse<AdminTopic> | null
  >(null);
  readonly listFailed = signal(false);
  readonly loading = signal(false);
  readonly busy = signal(false);
  readonly reloadRequired = signal(false);
  readonly statusReloadRequired = signal(false);
  readonly error = signal<string | null>(null);
  readonly editing = signal<AdminTopic | null>(null);
  readonly showEditor = signal(false);
  readonly statusTarget = signal<AdminTopic | null>(null);
  keyword = '';
  name = '';
  nameEn = '';
  description = '';

  constructor() {
    this.navigation.watch((params) => {
      this.keyword = params['keyword'] ?? '';
      this.restoringList = true;
      try {
        this.load(pageIndex(params['page']));
      } finally {
        this.restoringList = false;
      }
    });
    effect(() => {
      const revision = this.auth.authRevision();
      if (revision === this.revision) return;
      untracked(() => {
        this.revision = revision;
        ++this.request;
        this.read?.unsubscribe();
        this.write?.unsubscribe();
        this.busy.set(false);
        this.loading.set(false);
        this.page.set(null);
        this.showEditor.set(false);
        this.statusTarget.set(null);
        this.editing.set(null);
        this.name = '';
        this.nameEn = '';
        this.description = '';
        this.error.set(null);
        if (this.auth.isAuthenticated()) this.load(pageIndex(this.navigation.params['page']));
      });
    });
    this.destroy.onDestroy(() => {
      this.destroyed = true;
      this.read?.unsubscribe();
      this.write?.unsubscribe();
    });
  }
  private current(revision: number) {
    return !this.destroyed && revision === this.auth.authRevision();
  }
  load(index = 0) {
    if (this.busy()) return;
    if (
      !this.restoringList &&
      this.navigation.update({ keyword: this.keyword.trim() || null, page: index || null })
    )
      return;
    const request = ++this.request,
      revision = this.auth.authRevision();
    this.read?.unsubscribe();
    this.loading.set(true);
    this.listFailed.set(false);
    // A background refresh must not erase an open mutation's conflict/uncertainty warning.
    if (!this.showEditor() && !this.statusTarget()) this.error.set(null);
    this.read = this.api
      .list(this.keyword.trim(), index, false, 20, this.module)
      .pipe(timeout(15000), takeUntilDestroyed(this.destroy))
      .subscribe({
        next: (page) => {
          if (request !== this.request || !this.current(revision)) return;
          if (page.page > 0 && page.items.length === 0) {
            this.loading.set(false);
            this.load(Math.max(0, page.totalPages - 1));
            return;
          }
          this.page.set(page);
          this.loading.set(false);
        },
        error: () => {
          if (request !== this.request || !this.current(revision)) return;
          this.loading.set(false);
          this.listFailed.set(true);
        },
      });
  }
  open(topic: AdminTopic | null = null) {
    if (this.busy()) return;
    this.opener = this.document.activeElement as HTMLElement | null;
    this.editing.set(topic);
    this.name = topic?.name ?? '';
    this.nameEn = topic?.nameEn ?? '';
    this.description = topic?.description ?? '';
    this.reloadRequired.set(false);
    this.error.set(null);
    this.showEditor.set(true);
  }
  restoreEditorFocus() {
    if (this.opener?.isConnected) this.opener.focus();
    else this.document.getElementById('module-category-create')?.focus();
  }
  escape(event: Event) {
    if (event.defaultPrevented || this.busy()) return;
    if (this.statusTarget()) {
      this.statusTarget.set(null);
      event.preventDefault();
    } else if (this.showEditor()) {
      this.showEditor.set(false);
      event.preventDefault();
    }
  }
  save() {
    if (this.busy() || this.reloadRequired() || !this.name.trim() || !this.showEditor()) return;
    const revision = this.auth.authRevision();
    this.busy.set(true);
    this.error.set(null);
    const topic = this.editing();
    const draft = {
      name: this.name.trim(),
      nameEn: this.nameEn.trim() || null,
      description: this.description.trim() || null,
      expectedVersion: topic?.version ?? 0,
    };
    this.write = (
      topic ? this.api.update(topic.id, draft, this.module) : this.api.create(draft, this.module)
    )
      .pipe(timeout(15000), takeUntilDestroyed(this.destroy))
      .subscribe({
        next: () => {
          if (!this.current(revision)) return;
          this.busy.set(false);
          this.showEditor.set(false);
          this.toast.success(this.transloco.translate('adminTopics.savedSuccess'));
          this.load(this.page()?.page ?? 0);
        },
        error: (e) => {
          if (!this.current(revision)) return;
          this.busy.set(false);
          this.reloadRequired.set(
            e.status === 409 || e.name === 'TimeoutError' || !e.status || e.status >= 500,
          );
          this.error.set(
            e.status === 409
              ? 'adminTopics.conflict'
              : this.reloadRequired()
                ? 'adminModules.saveUncertain'
                : 'adminTopics.saveError',
          );
        },
      });
  }
  toggle(topic: AdminTopic) {
    if (this.busy()) return;
    this.opener = this.document.activeElement as HTMLElement | null;
    this.error.set(null);
    this.statusReloadRequired.set(false);
    this.statusTarget.set(topic);
  }
  confirmStatus() {
    const topic = this.statusTarget();
    if (!topic || this.busy() || this.statusReloadRequired()) return;
    const revision = this.auth.authRevision();
    this.busy.set(true);
    this.error.set(null);
    this.write = this.api
      .status(topic, this.module)
      .pipe(timeout(15000), takeUntilDestroyed(this.destroy))
      .subscribe({
        next: () => {
          if (!this.current(revision)) return;
          this.busy.set(false);
          this.statusTarget.set(null);
          this.toast.success(this.transloco.translate('adminTopics.statusUpdated'));
          this.load(this.page()?.page ?? 0);
        },
        error: (e) => {
          if (!this.current(revision)) return;
          this.busy.set(false);
          const uncertain =
            e.status === 409 || e.name === 'TimeoutError' || !e.status || e.status >= 500;
          this.statusReloadRequired.set(uncertain);
          this.error.set(
            e.status === 409
              ? 'adminTopics.conflict'
              : uncertain
                ? 'adminModules.saveUncertain'
                : 'adminTopics.saveError',
          );
          if (uncertain) this.load(this.page()?.page ?? 0);
        },
      });
  }
}
