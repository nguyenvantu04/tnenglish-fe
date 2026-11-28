import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  effect,
  inject,
  input,
  output,
  signal,
  untracked,
} from '@angular/core';
import { DOCUMENT } from '@angular/common';
import { COLLECTION_LEVEL_OPTIONS, contentLevelLabelKey, isCefrLevel } from '../../../../core/models/content-level.model';
import { FormsModule } from '@angular/forms';
import { TranslocoDirective } from '@jsverse/transloco';
import {
  NgOptionComponent,
  NgSelectComponent,
  NgLabelTemplateDirective,
  NgOptionTemplateDirective,
} from '@ng-select/ng-select';
import { DialogModule } from 'primeng/dialog';
import { ButtonModule } from 'primeng/button';
import { StrokeIcon } from '../../../../shared/components/stroke-icon/stroke-icon';
import { DropdownDefaultsDirective } from '../../../../shared/directives/dropdown-defaults';
import { AdminCollectionCreateDraft } from '../../services/admin-vocabulary.api';

export interface CollectionCreationRequest extends AdminCollectionCreateDraft {
  coverFile: File | null;
  published: boolean;
}

@Component({
  selector: 'app-admin-collection-create-dialog',
  standalone: true,
  imports: [
    FormsModule,
    TranslocoDirective,
    NgSelectComponent,
    NgOptionComponent,
    NgLabelTemplateDirective,
    NgOptionTemplateDirective,
    DropdownDefaultsDirective,
    DialogModule,
    ButtonModule,
    StrokeIcon,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ng-container *transloco="let t">
      <p-dialog
        styleClass="collection-create-preview"
        [visible]="visible()"
        (visibleChange)="!$event && close.emit()"
        (onShow)="resetScroll()"
        (onHide)="restoreFocus.emit()"
        [modal]="true"
        [blockScroll]="true"
        [closable]="!saving()"
        [closeOnEscape]="false"
        [draggable]="false"
        [resizable]="false"
        [style]="{
          width: '42rem',
          maxWidth: 'calc(100vw - 2rem)',
          maxHeight: 'calc(100dvh - 2rem)',
        }"
        [contentStyle]="{ overflowY: 'auto', overscrollBehavior: 'contain' }"
      >
        <ng-template #header>
          <div class="min-w-0 pr-4">
            <h2 id="collection-create-title" class="font-display text-xl font-semibold">
              {{ t('adminVocab.createCollection') }}
            </h2>
            <p class="mt-2 max-w-lg text-sm leading-6 text-[var(--color-on-surface-muted)]">
              {{ t('adminVocab.collections.createHint') }}
            </p>
          </div>
        </ng-template>
        @if (visible()) {
          <form
            id="collection-create-form"
            class="grid gap-6 pb-2 text-sm"
            novalidate
            (ngSubmit)="submit()"
          >
            @if (error()) {
              <p class="banner-error" role="alert">{{ t(error()!) }}</p>
            }
            @if (uncertain()) {
              <div class="banner-warning" role="alert">
                <p>{{ t('adminVocab.createCollectionUncertain') }}</p>
                <button
                  pButton
                  type="button"
                  class="mt-3"
                  size="small"
                  [outlined]="true"
                  [disabled]="saving()"
                  (click)="resetForm(); reset.emit()"
                >
                  {{ t('adminVocab.discardCreateCollection') }}
                </button>
              </div>
            }
            <p class="text-xs text-[var(--color-on-surface-muted)]">
              {{ t('adminVocab.collections.requiredHint') }}
            </p>
            <div>
              <label for="admin-create-collection-name" class="mb-2 block font-medium"
                >{{ t('adminVocab.collectionName') }}
                <span class="text-[var(--color-danger-600)]" aria-hidden="true">*</span></label
              >
              <input
                id="admin-create-collection-name"
                name="collectionName"
                [placeholder]="t('adminVocab.collections.namePlaceholder')"
                class="field-control w-full"
                [(ngModel)]="name"
                (ngModelChange)="nameError.set(false)"
                maxlength="200"
                required
                [disabled]="locked()"
                [attr.aria-invalid]="nameError()"
                [attr.aria-describedby]="nameError() ? 'collection-name-error' : null"
                [style.border-color]="nameError() ? 'var(--color-danger-600)' : null"
              />
              @if (nameError()) {
                <p
                  id="collection-name-error"
                  class="mt-2 text-xs text-[var(--color-danger-600)]"
                  role="alert"
                >
                  {{ t('adminVocab.collections.nameRequired') }}
                </p>
              }
            </div>
            <div>
              <label for="admin-create-collection-description" class="mb-2 block font-medium">{{
                t('adminVocab.collectionDescription')
              }}</label>
              <textarea
                id="admin-create-collection-description"
                name="description"
                [placeholder]="t('adminVocab.collections.descriptionPlaceholder')"
                class="field-control w-full resize-y"
                [(ngModel)]="description"
                rows="2"
                maxlength="1000"
                [disabled]="locked()"
              ></textarea>
            </div>
            <div class="grid gap-4 sm:grid-cols-2">
              <div>
                <label for="collection-create-level" class="mb-2 block font-medium">{{
                  t('adminVocab.collections.level')
                }}</label>
                <ng-select
                  appDropdownDefaults
                  labelForId="collection-create-level"
                  name="level"
                  [items]="levelOptions"
                  [(ngModel)]="level"
                  [clearable]="false"
                  [searchable]="false"
                  [disabled]="locked()"
                  [placeholder]="t('levelPolicy.multi')"
                >
                  <ng-template ng-label-tmp let-item="item">{{
                    isCefrLevel(item) ? item : t(contentLevelLabelKey(item))
                  }}</ng-template>
                  <ng-template ng-option-tmp let-item="item">{{
                    isCefrLevel(item) ? item : t(contentLevelLabelKey(item))
                  }}</ng-template>
                </ng-select>
                <p class="mt-2 text-xs leading-5 text-[var(--color-on-surface-muted)]">
                  {{ t('levelPolicy.hint') }}
                </p>
              </div>
              <div>
                <label for="collection-create-status" class="mb-2 block font-medium">{{
                  t('adminVocab.status')
                }}</label>
                <ng-select
                  appDropdownDefaults
                  labelForId="collection-create-status"
                  name="status"
                  [(ngModel)]="published"
                  [clearable]="false"
                  [searchable]="false"
                  [disabled]="locked()"
                >
                  <ng-option [value]="false">{{ t('adminVocab.draft') }}</ng-option>
                  <ng-option [value]="true">{{ t('adminVocab.published') }}</ng-option>
                </ng-select>
                <p class="mt-2 text-xs leading-5 text-[var(--color-on-surface-muted)]">
                  {{
                    t(
                      published
                        ? 'adminVocab.collections.publishHint'
                        : 'adminVocab.collections.draftHint'
                    )
                  }}
                </p>
              </div>
            </div>
            <fieldset [disabled]="locked()">
              <legend class="mb-3 font-medium">
                {{ t('adminVocab.collections.accessLabel') }}
                <span class="text-[var(--color-danger-600)]" aria-hidden="true">*</span>
              </legend>
              <div class="grid grid-cols-2 items-stretch gap-3">
                @for (plan of plans; track plan.value) {
                  <label
                    class="relative flex h-full min-h-28 cursor-pointer items-start gap-3 rounded-xl border bg-[var(--color-surface-bright)] p-4"
                    [class]="
                      access === plan.value
                        ? 'border-[var(--color-brand-600)] bg-[var(--color-brand-50)]'
                        : 'border-[var(--color-outline)]'
                    "
                  >
                    <input
                      type="radio"
                      name="access"
                      class="mt-1 h-4 w-4 shrink-0 accent-[var(--color-brand-600)]"
                      [value]="plan.value"
                      [(ngModel)]="access"
                      [disabled]="locked()"
                    />
                    <span class="min-w-0"
                      ><span class="block font-display text-sm font-semibold">{{
                        t(plan.label)
                      }}</span
                      ><span
                        class="mt-2 block text-xs leading-5 text-[var(--color-on-surface-muted)]"
                        >{{ t(plan.hint) }}</span
                      ></span
                    >
                  </label>
                }
              </div>
            </fieldset>
            <section class="rounded-xl border border-[var(--hairline)]">
              <button
                type="button"
                class="flex min-h-12 w-full items-center justify-between gap-3 rounded-xl p-4 text-left font-medium"
                [attr.aria-expanded]="coverOpen()"
                aria-controls="collection-cover-panel"
                (click)="coverOpen.set(!coverOpen())"
              >
                <span class="flex items-center gap-2"
                  ><app-stroke-icon name="image" iconClass="h-4 w-4" />{{
                    t('adminVocab.collections.cover')
                  }}</span
                ><app-stroke-icon [name]="coverOpen() ? 'x' : 'plus'" iconClass="h-4 w-4" />
              </button>
              @if (coverOpen()) {
                <div
                  id="collection-cover-panel"
                  class="space-y-4 border-t border-[var(--hairline)] p-4"
                >
                  <div
                    class="flex rounded-xl bg-[var(--color-surface-muted)] p-1"
                    role="tablist"
                    [attr.aria-label]="t('adminVocab.collections.coverSource')"
                  >
                    <button
                      type="button"
                      role="tab"
                      class="flex min-h-10 min-w-0 flex-1 items-center justify-center gap-2 rounded-lg border px-2 py-2 text-sm font-semibold focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--color-brand-500)] disabled:cursor-not-allowed disabled:opacity-50"
                      [class]="
                        coverMode() === 'upload'
                          ? 'border-[var(--color-brand-400)] bg-[var(--color-brand-100)] text-[var(--color-brand-700)]'
                          : 'border-transparent bg-transparent text-[var(--color-on-surface-muted)] hover:bg-[var(--color-surface-bright)] hover:text-[var(--color-on-surface)]'
                      "
                      [attr.aria-selected]="coverMode() === 'upload'"
                      [disabled]="locked()"
                      (click)="switchCoverMode('upload')"
                    >
                      <app-stroke-icon name="upload" iconClass="h-3.5 w-3.5" />
                      {{ t('adminVocab.collections.uploadFile') }}
                    </button>
                    <button
                      type="button"
                      role="tab"
                      class="flex min-h-10 min-w-0 flex-1 items-center justify-center gap-2 rounded-lg border px-2 py-2 text-sm font-semibold focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--color-brand-500)] disabled:cursor-not-allowed disabled:opacity-50"
                      [class]="
                        coverMode() === 'url'
                          ? 'border-[var(--color-brand-400)] bg-[var(--color-brand-100)] text-[var(--color-brand-700)]'
                          : 'border-transparent bg-transparent text-[var(--color-on-surface-muted)] hover:bg-[var(--color-surface-bright)] hover:text-[var(--color-on-surface)]'
                      "
                      [attr.aria-selected]="coverMode() === 'url'"
                      [disabled]="locked()"
                      (click)="switchCoverMode('url')"
                    >
                      <app-stroke-icon name="image" iconClass="h-3.5 w-3.5" />
                      {{ t('adminVocab.collections.pasteUrl') }}
                    </button>
                  </div>
                  @if (coverMode() === 'upload') {
                    <input
                      #fileInput
                      type="file"
                      class="sr-only"
                      accept="image/png,image/jpeg,image/webp"
                      [disabled]="locked() || checkingCover()"
                      (change)="selectFile($event)"
                    />
                    @if (coverFile(); as file) {
                      <div
                        class="flex items-center gap-3 rounded-xl border border-[var(--hairline)] bg-[var(--color-surface)] p-3 shadow-xs"
                      >
                        <img
                          [src]="preview()!"
                          [alt]="t('adminVocab.collections.coverPreview')"
                          class="h-16 w-12 shrink-0 rounded-lg object-cover"
                        />
                        <div class="min-w-0 flex-1">
                          <p class="truncate font-medium">{{ file.name }}</p>
                          <p class="mt-1 text-xs text-[var(--color-on-surface-muted)] tabular-nums">
                            {{ fileSize(file.size) }}
                          </p>
                        </div>
                        <button
                          type="button"
                          class="min-h-8 rounded-lg px-2.5 py-1 text-xs font-medium text-[var(--color-brand-600)] hover:bg-[var(--color-brand-50)]"
                          [disabled]="locked()"
                          (click)="fileInput.click()"
                        >
                          {{ t('adminVocab.collections.changeCover') }}
                        </button>
                        <button
                          type="button"
                          class="relative grid h-8 w-8 shrink-0 place-items-center rounded-lg text-[var(--color-on-surface-muted)] before:absolute before:-inset-1 hover:bg-[var(--color-surface-muted)] hover:text-[var(--color-danger-600)]"
                          [attr.aria-label]="t('adminVocab.collections.removeCover')"
                          [disabled]="locked()"
                          (click)="removeCover()"
                        >
                          <app-stroke-icon name="x" iconClass="h-4 w-4" />
                        </button>
                      </div>
                    } @else {
                      <button
                        type="button"
                        class="group flex min-h-32 w-full flex-col items-center justify-center gap-2.5 rounded-2xl border-2 border-dashed border-[var(--hairline-strong)] bg-[var(--color-surface)]/70 p-6 text-center transition-all hover:border-[var(--color-brand-400)] hover:bg-[var(--color-brand-50)]/40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-brand-500)]"
                        [disabled]="locked() || checkingCover()"
                        (click)="fileInput.click()"
                        (dragover)="$event.preventDefault()"
                        (drop)="dropFile($event)"
                      >
                        <span
                          class="grid size-10 place-items-center rounded-xl bg-[var(--color-brand-50)] text-[var(--color-brand-600)] transition-transform group-hover:scale-110"
                        >
                          <app-stroke-icon name="upload" iconClass="h-5 w-5" />
                        </span>
                        <div class="space-y-1">
                          <p class="text-xs font-medium text-[var(--color-on-surface)]">
                            {{ t('adminVocab.collections.dropCoverPrompt') }}
                            <span
                              class="font-semibold text-[var(--color-brand-600)] underline underline-offset-2"
                            >
                              {{ t('adminVocab.collections.chooseFile') }}
                            </span>
                          </p>
                          <p class="text-2xs text-[var(--color-on-surface-muted)]">
                            {{ t('adminVocab.collections.coverLimits') }}
                          </p>
                        </div>
                      </button>
                    }
                  } @else {
                    <div class="space-y-1.5">
                      <label
                        for="collection-cover-url"
                        class="block text-xs font-medium text-[var(--color-on-surface)]"
                      >
                        {{ t('adminVocab.thumbnailUrl') }}
                      </label>
                      <input
                        id="collection-cover-url"
                        type="url"
                        name="coverUrl"
                        class="field-control w-full text-xs"
                        placeholder="https://example.com/cover.png"
                        [(ngModel)]="coverUrl"
                        (ngModelChange)="coverError.set(null)"
                        maxlength="500"
                        [disabled]="locked()"
                        [attr.aria-invalid]="!!coverError()"
                        aria-describedby="collection-cover-help"
                      />
                      <p
                        id="collection-cover-help"
                        class="text-2xs text-[var(--color-on-surface-muted)]"
                      >
                        {{ t('adminVocab.collections.urlHint') }}
                      </p>
                    </div>
                  }
                  @if (coverError()) {
                    <p class="text-xs text-[var(--color-danger-600)]" role="alert">
                      {{ t(coverError()!) }}
                    </p>
                  }
                </div>
              }
            </section>
          </form>
        }
        <ng-template #footer>
          <div
            class="flex w-full items-center justify-end gap-3 border-t border-[var(--hairline)] pt-4"
          >
            <button
              pButton
              type="button"
              [outlined]="true"
              severity="secondary"
              class="shrink-0 whitespace-nowrap"
              [disabled]="saving()"
              (click)="close.emit()"
            >
              {{ t('adminVocab.cancel') }}
            </button>
            <button
              pButton
              type="submit"
              form="collection-create-form"
              class="shrink-0 whitespace-nowrap"
              data-admin-create-collection
              [loading]="saving()"
              [disabled]="locked() || checkingCover()"
              (click)="submit($event)"
            >
              {{ t('adminVocab.collections.initialize') }}
            </button>
          </div>
        </ng-template>
      </p-dialog>
    </ng-container>
  `,
})
export class CollectionCreateDialog {
  readonly visible = input(false);
  readonly saving = input(false);
  readonly uncertain = input(false);
  readonly error = input<string | null>(null);
  readonly create = output<CollectionCreationRequest>();
  readonly close = output<void>();
  readonly reset = output<void>();
  readonly restoreFocus = output<void>();
  readonly locked = computed(() => this.saving() || this.uncertain());
  readonly nameError = signal(false);
  readonly coverError = signal<string | null>(null);
  readonly coverOpen = signal(false);
  readonly coverMode = signal<'upload' | 'url'>('upload');
  readonly coverFile = signal<File | null>(null);
  readonly preview = signal<string | null>(null);
  readonly checkingCover = signal(false);
  readonly levelOptions = COLLECTION_LEVEL_OPTIONS;
  readonly contentLevelLabelKey = contentLevelLabelKey;
  readonly isCefrLevel = isCefrLevel;
  readonly plans = [
    { value: 'FREE', label: 'adminVocab.accessFree', hint: 'adminVocab.collections.freeHint' },
    {
      value: 'PREMIUM',
      label: 'adminVocab.accessPremium',
      hint: 'adminVocab.collections.premiumHint',
    },
  ];
  name = '';
  description = '';
  access: 'FREE' | 'PREMIUM' = 'FREE';
  level: string | null = 'UNKNOWN';
  published = false;
  coverUrl = '';
  private readonly document = inject(DOCUMENT);
  private readonly destroyRef = inject(DestroyRef);
  private coverRevision = 0;

  constructor() {
    effect((onCleanup) => {
      if (!this.visible()) return;
      untracked(() => this.resetForm());
      const previous = this.document.body.style.overflow;
      this.document.body.style.overflow = 'hidden';
      onCleanup(() => {
        this.document.body.style.overflow = previous;
        this.removeCover();
      });
    });
    this.destroyRef.onDestroy(() => this.removeCover());
  }
  resetForm() {
    this.name = '';
    this.description = '';
    this.access = 'FREE';
    this.level = 'UNKNOWN';
    this.published = false;
    this.coverUrl = '';
    this.nameError.set(false);
    this.coverOpen.set(false);
    this.coverMode.set('upload');
    this.removeCover();
  }
  resetScroll() {
    const input = this.document.getElementById('admin-create-collection-name');
    const content = input?.closest('.p-dialog-content');
    if (content) content.scrollTop = 0;
    input?.focus({ preventScroll: true });
  }
  switchCoverMode(mode: 'upload' | 'url') {
    this.coverMode.set(mode);
    this.coverError.set(null);
  }
  selectFile(event: Event) {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (file) void this.checkFile(file);
  }
  dropFile(event: DragEvent) {
    event.preventDefault();
    if (!this.locked() && !this.checkingCover() && event.dataTransfer?.files[0])
      void this.checkFile(event.dataTransfer.files[0]);
  }
  private async checkFile(file: File) {
    if (this.locked()) return;
    this.coverError.set(null);
    if (
      !['image/png', 'image/jpeg', 'image/webp'].includes(file.type) ||
      file.size > 2 * 1024 * 1024
    ) {
      this.coverError.set('adminVocab.collections.invalidCover');
      return;
    }
    const revision = ++this.coverRevision;
    this.checkingCover.set(true);
    let bitmap: ImageBitmap | undefined;
    try {
      bitmap = await createImageBitmap(file);
      if (revision !== this.coverRevision) return;
      if (Math.abs(bitmap.width / bitmap.height - 0.75) > 0.02) {
        this.coverError.set('adminVocab.collections.coverRatio');
        return;
      }
      const previous = this.preview();
      if (previous) URL.revokeObjectURL(previous);
      this.coverFile.set(file);
      this.preview.set(URL.createObjectURL(file));
    } catch {
      if (revision === this.coverRevision)
        this.coverError.set('adminVocab.collections.invalidCover');
    } finally {
      bitmap?.close();
      if (revision === this.coverRevision) this.checkingCover.set(false);
    }
  }
  removeCover() {
    this.coverRevision++;
    const preview = this.preview();
    if (preview) URL.revokeObjectURL(preview);
    this.preview.set(null);
    this.coverFile.set(null);
    this.coverError.set(null);
    this.checkingCover.set(false);
  }
  fileSize(size: number) {
    return `${Math.ceil(size / 1024)} KB`;
  }
  submit(event?: Event) {
    event?.preventDefault();
    if (this.locked() || this.checkingCover()) return;
    if (!this.name.trim()) {
      this.nameError.set(true);
      this.document.getElementById('admin-create-collection-name')?.focus();
      return;
    }
    const url = this.coverMode() === 'url' ? this.coverUrl.trim() : '';
    if (url && !/^https?:\/\/[^\s]+$/i.test(url)) {
      this.coverOpen.set(true);
      this.coverError.set('adminVocab.collections.invalidUrl');
      this.document.getElementById('collection-cover-url')?.focus();
      return;
    }
    this.create.emit({
      name: this.name.trim(),
      description: this.description.trim() || null,
      thumbnailUrl: url || null,
      accessLevel: this.access,
      level: this.level || null,
      coverFile: this.coverMode() === 'upload' ? this.coverFile() : null,
      published: this.published,
    });
  }
}
