import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  HostListener,
  untracked,
  effect,
  inject,
  signal,
  computed,
  viewChild,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterLink, Router } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { HttpEventType } from '@angular/common/http';
import { firstValueFrom } from 'rxjs';
import { DialogModule } from 'primeng/dialog';
import { ButtonModule } from 'primeng/button';
import { MessageModule } from 'primeng/message';
import { Menu, MenuModule } from 'primeng/menu';
import { MenuItem } from 'primeng/api';
import {
  PersonalMediaApi,
  PersonalItem,
  PersonalOverview,
  PersonalDetail,
  PersonalSentence,
  PersonalAlignmentPreview,
  PersonalSentenceProposal,
  personalError,
} from './personal-media.api';
import { ToastService } from '../../shared/services/toast.service';
import { PersonalMediaDemo } from './personal-media-demo';
import { StrokeIcon } from '../../shared/components/stroke-icon/stroke-icon';
import { AuthService } from '../../core/services/auth.service';
import { PERSONAL_VI } from './personal-media.i18n';
import { LearnerHeader } from '../../shared/components/learner-header/learner-header';
import { PaginationComponent } from '../../shared/components/pagination/pagination';
@Component({
  selector: 'app-personal-media-library',
  imports: [
    LearnerHeader,
    PaginationComponent,
    FormsModule,
    RouterLink,
    TranslocoDirective,
    PersonalMediaDemo,
    StrokeIcon,
    DialogModule,
    ButtonModule,
    MessageModule,
    MenuModule,
  ],
  templateUrl: './personal-media-library.html',
  styleUrl: './personal-media.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PersonalMediaLibraryPage {
  private readonly toast = inject(ToastService);
  private readonly api = inject(PersonalMediaApi);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly destroy = inject(DestroyRef);
  private readonly auth = inject(AuthService);
  readonly i18n = inject(TranslocoService);
  readonly data = signal<PersonalOverview | null>(null);
  readonly loading = signal(true);
  readonly error = signal('');
  readonly actionError = signal('');
  readonly busy = signal(false);
  readonly uploading = signal<number | null>(null);
  readonly search = signal('');
  readonly filter = signal('ALL');
  private readonly requestedPage = signal(0);
  readonly pageSize = signal(12);
  readonly pageSizeOptions = [6, 12, 24, 48] as const;
  readonly importOpen = signal(false);
  readonly demoOpen = signal(false);
  readonly deleteItem = signal<PersonalItem | null>(null);
  readonly source = signal<'file' | 'youtube'>('youtube');
  readonly importBody = viewChild<ElementRef<HTMLElement>>('importBody');
  readonly libraryHeading = viewChild<ElementRef<HTMLElement>>('libraryHeading');
  readonly actionsMenu = viewChild<Menu>('actionsMenu');
  readonly menuItems = signal<MenuItem[]>([]);
  readonly menuFor = signal<string | null>(null);
  readonly deleteDialog = viewChild<ElementRef<HTMLDialogElement>>('deleteDialog');
  readonly editorOpen = signal(false);
  readonly editorLoading = signal(false);
  readonly editorBusy = signal(false);
  readonly editorError = signal('');
  readonly editing = signal<PersonalDetail | null>(null);
  readonly editorDirty = signal(false);
  readonly discardOpen = signal(false);
  readonly proposal = signal<PersonalAlignmentPreview | null>(null);
  readonly sentenceProposal = signal<PersonalSentenceProposal | null>(null);
  readonly coverUrls = signal<Record<string, string>>({});
  readonly coverPreview = signal('');
  readonly coverError = signal('');
  readonly coverName = signal('');
  private readonly coverKeys = new Map<string, number>();
  private coverBase64: string | undefined;
  private coverReadEpoch = 0;
  readonly editorAudioUrl = signal('');
  readonly editorAudio = viewChild<ElementRef<HTMLAudioElement>>('editorAudio');
  readonly editorBody = viewChild<ElementRef<HTMLElement>>('editorBody');
  editTitle = '';
  editRows: PersonalSentence[] = [];
  private editorEpoch = 0;
  private editKey = crypto.randomUUID();
  private editSignature = '';
  private previewEnd: number | null = null;
  private leaveDestination: string | null = null;
  title = '';
  youtubeUrl = '';
  subtitles = '';
  rights = false;
  file: File | null = null;
  subtitleName = '';
  private importKey = crypto.randomUUID();
  private pendingSignature = '';
  private timer: ReturnType<typeof setTimeout> | null = null;
  private generation = 0;
  private opener: HTMLElement | null = null;
  readonly items = computed(() => {
    const q = this.search().trim().toLocaleLowerCase();
    return (this.data()?.items ?? []).filter(
      (i) =>
        (!q || i.title.toLocaleLowerCase().includes(q)) &&
        (this.filter() === 'ALL' ||
          (this.filter() === 'READY' && i.state === 'READY') ||
          (this.filter() === 'PROCESSING' &&
            ['QUEUED', 'PROCESSING', 'TRANSCRIBING', 'REVIEW'].includes(i.state))),
    );
  });
  readonly totalPages = computed(() => Math.ceil(this.items().length / this.pageSize()));
  readonly page = computed(() =>
    Math.min(this.requestedPage(), Math.max(0, this.totalPages() - 1)),
  );
  readonly pageItems = computed(() =>
    this.items().slice(this.page() * this.pageSize(), (this.page() + 1) * this.pageSize()),
  );
  setSearch(value: string) {
    this.requestedPage.set(0);
    this.search.set(value);
  }
  setFilter(value: string) {
    this.requestedPage.set(0);
    this.filter.set(value);
  }
  setPage(value: number) {
    if (Number.isSafeInteger(value) && value >= 0 && value < this.totalPages()) {
      this.requestedPage.set(value);
      this.actionsMenu()?.hide();
      this.libraryHeading()?.nativeElement.scrollIntoView({ block: 'start' });
    }
  }
  setPageSize(value: number) {
    if (!(this.pageSizeOptions as readonly number[]).includes(value)) return;
    this.requestedPage.set(0);
    this.pageSize.set(value);
    this.actionsMenu()?.hide();
  }
  constructor() {
    effect(() => {
      this.auth.authRevision();
      untracked(() => {
        ++this.generation;
        this.clearCoverUrls();
        this.resetCoverDraft();
        this.data.set(null);
        this.requestedPage.set(0);
        this.importOpen.set(false);
        ++this.editorEpoch;
        this.pauseEditor();
        this.editorOpen.set(false);
        this.editorBusy.set(false);
        this.editorLoading.set(false);
        this.editorDirty.set(false);
        this.discardOpen.set(false);
        this.editing.set(null);
        this.editRows = [];
        this.editTitle = '';
        this.proposal.set(null);
        this.sentenceProposal.set(null);
        this.editorAudioUrl.set('');
        this.actionsMenu()?.hide();
        this.menuFor.set(null);
        this.deleteItem.set(null);
        this.deleteDialog()?.nativeElement.close();
        this.file = null;
        this.title = '';
        this.youtubeUrl = '';
        this.subtitles = '';
        void this.load();
      });
    });
    this.route.queryParamMap.pipe(takeUntilDestroyed()).subscribe((params) => {
      const id = params.get('edit');
      if (id && this.data() && /^[a-f\d-]{36}$/i.test(id)) void this.openEditor(id);
    });
    this.destroy.onDestroy(() => {
      ++this.editorEpoch;
      this.pauseEditor();
      this.clearCoverUrls();
      this.resetCoverDraft();
      ++this.generation;
      if (this.timer) clearTimeout(this.timer);
    });
  }
  async load(silent = false) {
    const generation = this.generation;
    if (!silent) this.loading.set(true);
    this.error.set('');
    try {
      const result = await firstValueFrom(this.api.overview());
      if (generation === this.generation) {
        this.data.set(result);
        this.requestedPage.set(this.page());
        this.loadCoverUrls(result.items, generation);
        const edit = this.route.snapshot.queryParamMap.get('edit');
        if (edit && !this.editorOpen() && /^[a-f\d-]{36}$/i.test(edit)) void this.openEditor(edit);
      }
    } catch (e) {
      if (generation === this.generation) this.error.set(personalError(e));
    } finally {
      if (generation === this.generation) {
        this.loading.set(false);
        if (this.timer) clearTimeout(this.timer);
        if (
          this.data()?.items.some((i) => ['QUEUED', 'PROCESSING', 'TRANSCRIBING'].includes(i.state))
        )
          this.timer = setTimeout(() => void this.load(true), 4500);
      }
    }
  }
  private clearCoverUrls() {
    Object.values(this.coverUrls()).forEach((url) => URL.revokeObjectURL(url));
    this.coverUrls.set({});
    this.coverKeys.clear();
  }
  private loadCoverUrls(items: PersonalItem[], generation: number) {
    const keep = new Set(items.filter((item) => item.coverUrl).map((item) => item.id));
    for (const id of this.coverKeys.keys()) {
      if (!keep.has(id)) {
        const url = this.coverUrls()[id];
        if (url) URL.revokeObjectURL(url);
        this.coverKeys.delete(id);
        this.coverUrls.update((urls) => {
          const next = { ...urls };
          delete next[id];
          return next;
        });
      }
    }
    for (const item of items) {
      if (!item.coverUrl || this.coverKeys.get(item.id) === item.revision) continue;
      this.coverKeys.set(item.id, item.revision);
      this.api
        .cover(item.id)
        .pipe(takeUntilDestroyed(this.destroy))
        .subscribe({
          next: (blob) => {
            if (generation !== this.generation || this.coverKeys.get(item.id) !== item.revision)
              return;
            const old = this.coverUrls()[item.id];
            if (old) URL.revokeObjectURL(old);
            this.coverUrls.update((urls) => ({ ...urls, [item.id]: URL.createObjectURL(blob) }));
          },
          error: () => {
            if (generation === this.generation && this.coverKeys.get(item.id) === item.revision)
              this.coverKeys.delete(item.id);
          },
        });
    }
  }
  private resetCoverDraft() {
    ++this.coverReadEpoch;
    if (this.coverPreview()) URL.revokeObjectURL(this.coverPreview());
    this.coverPreview.set('');
    this.coverBase64 = undefined;
    this.coverName.set('');
    this.coverError.set('');
  }
  async chooseCover(event: Event) {
    const input = event.target as HTMLInputElement,
      file = input.files?.[0];
    input.value = '';
    if (!file || this.editorBusy()) return;
    const epoch = this.editorEpoch,
      readEpoch = ++this.coverReadEpoch;
    if (!['image/jpeg', 'image/png'].includes(file.type) || file.size > 2 * 1024 * 1024) {
      this.coverError.set('PERSONAL_COVER_INVALID');
      return;
    }
    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      if (epoch !== this.editorEpoch || readEpoch !== this.coverReadEpoch || !this.editorOpen())
        return;
      let binary = '';
      for (let offset = 0; offset < bytes.length; offset += 32768)
        binary += String.fromCharCode(...bytes.subarray(offset, offset + 32768));
      if (this.coverPreview()) URL.revokeObjectURL(this.coverPreview());
      this.coverBase64 = btoa(binary);
      this.coverPreview.set(URL.createObjectURL(file));
      this.coverName.set(file.name);
      this.coverError.set('');
      this.markEditorDirty();
    } catch {
      if (epoch === this.editorEpoch && readEpoch === this.coverReadEpoch)
        this.coverError.set('PERSONAL_COVER_INVALID');
    }
  }
  message(code: string) {
    const key = 'personal.errors.' + code;
    return this.i18n.translate(
      Object.hasOwn(PERSONAL_VI.errors, code) ? key : 'personal.errors.generic',
    );
  }
  duration(seconds: number) {
    const s = Math.floor(seconds);
    return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
  }
  mb(bytes: number) {
    return Math.ceil(bytes / 1024 / 1024);
  }
  quotaNumber(value: number, decimals = 0) {
    return new Intl.NumberFormat(this.i18n.getActiveLang() === 'vi' ? 'vi-VN' : 'en-US', {
      minimumFractionDigits: decimals,
      maximumFractionDigits: decimals,
    }).format(value);
  }
  quotaMonth(month: string) {
    if (!/^\d{4}-\d{2}$/.test(month)) return month;
    const date = new Date(`${month}-01T00:00:00Z`);
    if (!Number.isFinite(date.getTime())) return month;
    return new Intl.DateTimeFormat(this.i18n.getActiveLang() === 'vi' ? 'vi-VN' : 'en-US', {
      month: 'long',
      year: 'numeric',
      timeZone: 'UTC',
    }).format(date);
  }
  quotaPercent(used: number, limit: number) {
    return limit > 0 ? Math.min(100, Math.max(0, (used / limit) * 100)) : 0;
  }
  openImport(event: Event) {
    if (!this.data()?.premium || this.editorOpen() || this.demoOpen()) return;
    this.opener = event.currentTarget as HTMLElement;
    this.actionError.set('');
    this.importOpen.set(true);
    this.importKey = crypto.randomUUID();
    this.pendingSignature = '';
    this.title = '';
    this.youtubeUrl = '';
    this.subtitles = '';
    this.file = null;
    this.rights = false;
    this.subtitleName = '';
    this.source.set('youtube');
    this.actionsMenu()?.hide();
  }
  closeImport() {
    if (this.busy()) return;
    this.importOpen.set(false);
  }
  openDemo(event: Event) {
    if (this.editorOpen() || this.importOpen()) return;
    this.opener = event.currentTarget as HTMLElement;
    this.demoOpen.set(true);
    this.actionsMenu()?.hide();
  }
  closeDemo() {
    this.demoOpen.set(false);
  }
  restoreFocus() {
    // PrimeNG finishes removing its focus trap after onHide; restore after that cleanup.
    setTimeout(() => {
      if (this.editorOpen() || this.importOpen() || this.discardOpen() || this.demoOpen()) return;
      if (this.opener?.isConnected) this.opener.focus();
      else this.libraryHeading()?.nativeElement.focus();
    });
  }
  openActions(item: PersonalItem, event: Event) {
    this.opener = event.currentTarget as HTMLElement;
    const label = (key: string) => this.i18n.translate('personal.' + key);
    this.menuItems.set([
      ...(item.state === 'READY'
        ? [
            {
              label: label('edit'),
              disabled: !this.data()?.premium,
              command: () => this.review(item),
            },
          ]
        : []),
      ...(item.version > 0
        ? [{ label: label('download'), command: () => void this.export(item) }]
        : []),
      ...(item.sourceType
        ? [{ label: label('downloadSource'), command: () => void this.downloadSource(item) }]
        : []),
      { separator: true },
      {
        label: label('confirmDelete'),
        styleClass: 'text-[var(--color-danger-600)]',
        command: () => this.openDelete(item),
      },
    ]);
    const sameItem = this.menuFor() === item.id;
    this.actionsMenu()?.hide();
    if (!sameItem) {
      this.menuFor.set(item.id);
      this.actionsMenu()?.show(event);
    }
  }
  choose(event: Event) {
    this.file = (event.target as HTMLInputElement).files?.[0] ?? null;
    if (this.file && !this.title) this.title = this.file.name.replace(/\.[^.]+$/, '');
  }
  changeSource(source: 'file' | 'youtube') {
    if (source === this.source()) return;
    this.source.set(source);
    this.actionError.set('');
    this.file = null;
    this.subtitles = '';
    this.subtitleName = '';
  }
  canCreate() {
    return (
      !this.busy() &&
      (this.source() === 'youtube' || !!this.title.trim()) &&
      this.rights &&
      (this.source() === 'youtube' ? !!this.youtubeUrl.trim() : !!this.file)
    );
  }
  async chooseSubtitles(event: Event) {
    const file = (event.target as HTMLInputElement).files?.[0];
    if (!file) return;
    if (file.size > 500000) {
      this.actionError.set('PERSONAL_SUBTITLES_INVALID');
      return;
    }
    const generation = this.generation,
      source = this.source();
    const text = await file.text();
    if (generation !== this.generation || !this.importOpen() || source !== this.source()) return;
    this.subtitles = text;
    this.subtitleName = file.name;
  }
  async create() {
    if (this.busy()) return;
    this.actionError.set('');
    if (!this.title.trim() && this.source() !== 'youtube') {
      this.actionError.set('PERSONAL_TITLE_REQUIRED');
      return;
    }
    if (!this.rights) {
      this.actionError.set('PERSONAL_RIGHTS_REQUIRED');
      return;
    }
    if (this.file && this.file.size > (this.data()?.maxFileBytes ?? 0)) {
      this.actionError.set('PERSONAL_FILE_TOO_LARGE');
      return;
    }
    if (!this.file && !(this.source() === 'youtube' && this.youtubeUrl.trim())) {
      this.actionError.set('PERSONAL_SOURCE_REQUIRED');
      return;
    }
    const signature = JSON.stringify([
      this.title,
      this.source(),
      this.youtubeUrl,
      this.subtitles,
      this.rights,
      this.file?.name,
      this.file?.size,
      this.file?.lastModified,
    ]);
    if (this.pendingSignature && this.pendingSignature !== signature)
      this.importKey = crypto.randomUUID();
    this.pendingSignature = signature;
    const form = new FormData();
    // Personal API requires a title; use a transparent link-derived fallback, never a fake fetched title.
    form.append('title', this.title.trim() || `YouTube · ${this.youtubeUrl.trim()}`.slice(0, 255));
    form.append('youtubeUrl', this.source() === 'youtube' ? this.youtubeUrl.trim() : '');
    form.append('subtitles', this.subtitles);
    form.append('rights', String(this.rights));
    if (this.file) form.append('file', this.file);
    this.busy.set(true);
    this.uploading.set(this.source() === 'file' && this.file ? 0 : null);
    const generation = this.generation;
    this.api.create(form, this.importKey).subscribe({
      next: (event) => {
        if (generation !== this.generation) return;
        if (event.type === HttpEventType.UploadProgress)
          this.uploading.set(event.total ? Math.round((event.loaded / event.total) * 100) : null);
        if (event.type === HttpEventType.Response) {
          this.busy.set(false);
          this.uploading.set(null);
          this.closeImport();
          this.toast.success(this.i18n.translate('actionFeedback.mediaImported'));
          void this.load();
        }
      },
      error: (e) => {
        if (generation !== this.generation) return;
        this.busy.set(false);
        this.uploading.set(null);
        this.actionError.set(personalError(e));
        this.importBody()?.nativeElement.scrollTo({ top: 0 });
      },
    });
  }
  openDelete(item: PersonalItem) {
    this.deleteItem.set(item);
    this.actionError.set('');
    this.deleteDialog()?.nativeElement.showModal();
  }
  closeDelete() {
    if (this.busy()) return;
    this.deleteDialog()?.nativeElement.close();
    this.deleteItem.set(null);
    this.opener?.focus();
  }
  async remove() {
    const item = this.deleteItem();
    if (!item || this.busy()) return;
    this.busy.set(true);
    try {
      await firstValueFrom(this.api.delete(item.id, crypto.randomUUID()));
      this.busy.set(false);
      this.closeDelete();
      this.toast.success(this.i18n.translate('actionFeedback.mediaDeleted'));
      await this.load();
      this.libraryHeading()?.nativeElement.focus();
    } catch (e) {
      this.actionError.set(personalError(e));
    } finally {
      this.busy.set(false);
    }
  }
  async retry(item: PersonalItem) {
    if (this.busy()) return;
    this.busy.set(true);
    this.actionError.set('');
    try {
      await firstValueFrom(this.api.retry(item, crypto.randomUUID()));
      this.toast.success(this.i18n.translate('actionFeedback.mediaRetry'));
      await this.load();
    } catch (e) {
      this.actionError.set(personalError(e));
    } finally {
      this.busy.set(false);
    }
  }
  async downloadSource(item: PersonalItem) {
    try {
      const url = await firstValueFrom(this.api.source(item.id));
      const a = document.createElement('a');
      a.href = url;
      a.rel = 'noreferrer';
      a.download = '';
      a.click();
    } catch (e) {
      this.actionError.set(personalError(e));
    }
  }
  async export(item: PersonalItem) {
    try {
      const blob = await firstValueFrom(this.api.export(item.id));
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `personal-media-${item.id}.json`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (e) {
      this.actionError.set(personalError(e));
    }
  }
  review(item: PersonalItem, event?: Event) {
    if (event) this.opener = event.currentTarget as HTMLElement;
    void this.openEditor(item.id);
  }
  async openEditor(id: string) {
    if (this.editorOpen() && (this.editorDirty() || this.editorBusy())) return;
    const epoch = ++this.editorEpoch,
      generation = this.generation;
    this.actionsMenu()?.hide();
    this.resetCoverDraft();
    this.editorOpen.set(true);
    this.editorLoading.set(true);
    this.editorError.set('');
    this.editorDirty.set(false);
    this.editing.set(null);
    this.proposal.set(null);
    this.sentenceProposal.set(null);
    this.editorAudioUrl.set('');
    this.editRows = [];
    this.editTitle = '';
    this.leaveDestination = null;
    try {
      const [detail, overview] = await Promise.all([
        firstValueFrom(this.api.get(id)),
        firstValueFrom(this.api.overview()),
      ]);
      if (epoch !== this.editorEpoch || generation !== this.generation) return;
      if (!overview.premium) {
        this.editorError.set('PERSONAL_PREMIUM_REQUIRED');
        return;
      }
      if (!['READY', 'REVIEW'].includes(detail.state)) {
        this.editorError.set('PERSONAL_NOT_READY');
        return;
      }
      this.data.set(overview);
      this.editing.set(detail);
      this.editTitle = detail.title;
      this.editRows = detail.sentences.map((row) => ({ ...row, wordTimings: [] }));
      this.editKey = crypto.randomUUID();
      this.editSignature = '';
      await this.refreshEditorAudio();
    } catch (e) {
      if (epoch === this.editorEpoch && generation === this.generation)
        this.editorError.set(personalError(e));
    } finally {
      if (epoch === this.editorEpoch && generation === this.generation)
        this.editorLoading.set(false);
    }
  }
  async refreshEditorAudio() {
    const item = this.editing(),
      epoch = this.editorEpoch;
    if (!item) return;
    this.pauseEditor();
    try {
      const ticket = await firstValueFrom(this.api.playback(item.id));
      if (epoch === this.editorEpoch)
        this.editorAudioUrl.set(this.api.media(ticket.audioUrl) ?? '');
    } catch {
      if (epoch === this.editorEpoch) this.editorError.set('playbackError');
    }
  }
  closeEditor() {
    if (this.editorBusy()) return;
    this.pauseEditor();
    if (this.editorDirty()) {
      this.leaveDestination = null;
      this.discardOpen.set(true);
      return;
    }
    this.finishEditor();
  }
  private finishEditor() {
    ++this.editorEpoch;
    this.pauseEditor();
    this.editorOpen.set(false);
    this.resetCoverDraft();
    this.editing.set(null);
    this.editRows = [];
    this.editTitle = '';
    this.editorAudioUrl.set('');
    this.editorDirty.set(false);
    this.proposal.set(null);
    this.sentenceProposal.set(null);
    if (this.route.snapshot.queryParamMap.has('edit'))
      void this.router.navigate([], {
        relativeTo: this.route,
        queryParams: { edit: null },
        queryParamsHandling: 'merge',
        replaceUrl: true,
      });
  }
  discardEditor() {
    const destination = this.leaveDestination;
    this.leaveDestination = null;
    this.discardOpen.set(false);
    this.editorDirty.set(false);
    this.finishEditor();
    if (destination) void this.router.navigateByUrl(destination);
  }
  markEditorDirty() {
    this.pauseEditor();
    this.editorDirty.set(true);
    this.proposal.set(null);
    this.sentenceProposal.set(null);
  }
  validRow(row: PersonalSentence, index: number, rows = this.editRows) {
    return (
      Number.isFinite(row.startTime) &&
      Number.isFinite(row.endTime) &&
      row.startTime >= 0 &&
      row.endTime > row.startTime &&
      row.endTime <= (this.editing()?.duration ?? 0) + 0.1 &&
      row.endTime - row.startTime <= 120 &&
      row.startTime >= (rows[index - 1]?.endTime ?? 0) - 0.001 &&
      !!row.transcript?.trim() &&
      row.transcript.length <= 1500
    );
  }
  validEditor() {
    return (
      !!this.editTitle.trim() &&
      this.editTitle.trim().length <= 255 &&
      this.editRows.length > 0 &&
      this.editRows.length <= 1000 &&
      this.editRows.every((row, i) => this.validRow(row, i))
    );
  }
  addEditorSentence() {
    if (this.editorBusy() || this.editRows.length >= 1000) return;
    const start = this.editRows.at(-1)?.endTime ?? 0;
    this.editRows = [
      ...this.editRows,
      {
        orderIndex: this.editRows.length,
        startTime: start,
        endTime: Math.min(start + 5, this.editing()?.duration ?? start),
        transcript: '',
        wordTimings: [],
      },
    ];
    this.markEditorDirty();
  }
  removeEditorSentence(index: number) {
    if (this.editorBusy()) return;
    this.editRows = this.editRows.filter((_, i) => i !== index);
    this.markEditorDirty();
  }
  markEditorTime(index: number, edge: 'startTime' | 'endTime') {
    const audio = this.editorAudio()?.nativeElement;
    if (!audio || !audio.readyState || this.editorBusy()) return;
    this.editRows[index][edge] = Math.round(audio.currentTime * 100) / 100;
    this.markEditorDirty();
  }
  listenEditor(row: PersonalSentence) {
    const audio = this.editorAudio()?.nativeElement;
    if (
      !audio ||
      !this.editorAudioUrl() ||
      !Number.isFinite(row.startTime) ||
      row.startTime < 0 ||
      !(row.endTime > row.startTime)
    )
      return;
    this.pauseEditor();
    this.previewEnd = row.endTime;
    audio.currentTime = row.startTime;
    void audio.play().catch(() => this.editorError.set('playbackError'));
  }
  editorTime() {
    const audio = this.editorAudio()?.nativeElement;
    if (audio && this.previewEnd !== null && audio.currentTime >= this.previewEnd)
      this.pauseEditor();
  }
  pauseEditor() {
    this.editorAudio()?.nativeElement.pause();
    this.previewEnd = null;
  }
  async saveEditor() {
    const item = this.editing(),
      epoch = this.editorEpoch;
    if (!item || this.editorBusy() || !this.validEditor() || !this.data()?.premium) return;
    this.pauseEditor();
    this.editorBusy.set(true);
    this.editorError.set('');
    const body = {
      revision: item.revision,
      title: this.editTitle.trim(),
      coverBase64: this.coverBase64,
      sentences: this.editRows.map((row, i) => ({ ...row, orderIndex: i, wordTimings: [] })),
    };
    const signature = JSON.stringify(body);
    if (this.editSignature && signature !== this.editSignature) this.editKey = crypto.randomUUID();
    this.editSignature = signature;
    try {
      await firstValueFrom(this.api.edit(item.id, body, this.editKey));
      if (epoch !== this.editorEpoch) return;
      this.editorDirty.set(false);
      this.editorBusy.set(false);
      this.finishEditor();
      this.toast.success(this.i18n.translate('actionFeedback.mediaSaved'));
      await this.load(true);
    } catch (e) {
      if (epoch === this.editorEpoch) {
        this.editorError.set(personalError(e));
        this.editorBody()?.nativeElement.scrollTo({ top: 0 });
      }
    } finally {
      if (epoch === this.editorEpoch) this.editorBusy.set(false);
    }
  }
  async suggestAlignment(sentence?: number) {
    const item = this.editing(),
      epoch = this.editorEpoch;
    if (!item || this.editorBusy() || this.editorDirty() || !this.data()?.premium) return;
    this.pauseEditor();
    this.editorBusy.set(true);
    this.editorError.set('');
    this.proposal.set(null);
    this.sentenceProposal.set(null);
    try {
      if (sentence === undefined) {
        const proposal = await firstValueFrom(this.api.alignment(item));
        if (
          epoch === this.editorEpoch &&
          proposal.revision === item.revision &&
          proposal.version === item.version
        )
          this.proposal.set(proposal);
      } else {
        const proposal = await firstValueFrom(this.api.alignmentSentence(item, sentence));
        if (
          epoch === this.editorEpoch &&
          proposal.sentence === sentence &&
          JSON.stringify(proposal.original.transcript) ===
            JSON.stringify(this.editRows[sentence - 1]?.transcript)
        )
          this.sentenceProposal.set(proposal);
      }
    } catch (e) {
      if (epoch === this.editorEpoch) this.editorError.set(personalError(e));
    } finally {
      if (epoch === this.editorEpoch) {
        this.editorBusy.set(false);
        this.editorBody()?.nativeElement.scrollTo({ top: 0 });
      }
    }
  }
  alignmentIssue(issue: { code: string; detail: string }) {
    if (issue.code === 'ACTIVE_AUDIO_AT_START')
      return this.i18n.translate('personal.alignmentActiveStart');
    if (issue.code === 'ACTIVE_AUDIO_AT_END')
      return this.i18n.translate('personal.alignmentActiveEnd');
    return issue.detail;
  }
  canApplyProposal() {
    const rows = this.proposal()?.sentences;
    return (
      this.proposal()?.quality.status === 'PASS' &&
      !!rows &&
      rows.length === this.editRows.length &&
      rows.every(
        (row, i) => row.transcript === this.editRows[i].transcript && this.validRow(row, i, rows),
      )
    );
  }
  applyProposal() {
    const proposal = this.proposal();
    if (!proposal || this.editorBusy() || !this.canApplyProposal()) return;
    this.editRows = proposal.sentences.map((row) => ({ ...row, wordTimings: [] }));
    this.markEditorDirty();
  }
  applySentenceProposal() {
    const proposal = this.sentenceProposal();
    if (!proposal?.applicable || this.editorBusy()) return;
    const rows = this.editRows.map((row, i) =>
      i === proposal.sentence - 1 ? { ...proposal.proposed, wordTimings: [] } : row,
    );
    if (!rows.every((row, i) => this.validRow(row, i, rows))) return;
    this.editRows = rows;
    this.markEditorDirty();
  }
  downloadEditorDraft() {
    const url = URL.createObjectURL(
      new Blob([JSON.stringify({ title: this.editTitle, sentences: this.editRows }, null, 2)], {
        type: 'application/json',
      }),
    );
    const link = document.createElement('a');
    link.href = url;
    link.download = 'transcript-draft.json';
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  canLeave(destination = '/home/videos') {
    if (this.busy() || this.editorBusy()) return false;
    if (!this.editorDirty()) return true;
    this.leaveDestination = destination;
    this.pauseEditor();
    this.discardOpen.set(true);
    return false;
  }
  @HostListener('window:beforeunload', ['$event']) beforeUnload(event: BeforeUnloadEvent) {
    if (this.editorDirty() || this.editorBusy() || this.busy()) {
      event.preventDefault();
      event.returnValue = '';
    }
  }
}
