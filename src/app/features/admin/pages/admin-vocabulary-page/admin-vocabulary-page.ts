import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  Injector,
  afterNextRender,
  computed,
  effect,
  inject,
  signal,
  untracked,
} from '@angular/core';
import { StrokeIcon } from '../../../../shared/components/stroke-icon/stroke-icon';
import { AdminPaginationComponent } from '../../components/admin-pagination/admin-pagination';
import { AuthService } from '../../../../core/services/auth.service';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { DOCUMENT } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { TranslocoDirective } from '@jsverse/transloco';
import { ButtonModule } from 'primeng/button';
import { BreadcrumbModule } from 'primeng/breadcrumb';
import { MenuItem } from 'primeng/api';
import { MenuModule } from 'primeng/menu';
import { TranslocoService } from '@jsverse/transloco';
import { InputTextModule } from 'primeng/inputtext';
import { TextareaModule } from 'primeng/textarea';
import { DialogModule } from 'primeng/dialog';
import { TableModule } from 'primeng/table';
import { TabsModule } from 'primeng/tabs';
import { CardModule } from 'primeng/card';
import { TagModule } from 'primeng/tag';
import { MessageModule } from 'primeng/message';
import { RadioButtonModule } from 'primeng/radiobutton';
import { CheckboxModule } from 'primeng/checkbox';
import { FileSelectEvent, FileUploadModule } from 'primeng/fileupload';
import { parseWordImportCsv } from './parse-word-import';
import { CollectionCardDto, PageDto } from '../../../vocab-next/api/vocabulary-next.models';
import {
  AdminCollectionContent,
  AdminPublication,
  AdminVocabularyApi,
  AdminWordContent,
  AdminWordRow,
  AdminWordImportDraft,
  AdminWordImportPreview,
  AdminWordSetContent,
  AdminWordSetGroup,
  AdminWordSetLevel,
  AdminWordSetRow,
} from '../../services/admin-vocabulary.api';
import { Subscription, catchError, of, switchMap, tap } from 'rxjs';
import { FileUploadService } from '../../../../core/services/file-upload.service';
import { safeMediaUrl } from '../../../vocab-next/audio/media-url';
import { NgSelectComponent } from '@ng-select/ng-select';
import { DropdownDefaultsDirective } from '../../../../shared/directives/dropdown-defaults';
import { CollectionLibrary } from './collection-library';
import { CollectionCreateDialog, CollectionCreationRequest } from './collection-create-dialog';
import { AdminConfirmDialogComponent } from '../../components/admin-confirm-dialog/admin-confirm-dialog';
import { AdminTopicAssignment } from '../../components/admin-topic-assignment/admin-topic-assignment';
import {
  AdminActiveFilterChip,
  AdminSearchFiltersComponent,
} from '../../components/admin-search-filters/admin-search-filters';

@Component({
  selector: 'app-admin-vocabulary-page',
  standalone: true,
  imports: [
    MenuModule,
    BreadcrumbModule,
    AdminPaginationComponent,
    StrokeIcon,
    FormsModule,
    TranslocoDirective,
    ButtonModule,
    InputTextModule,
    TextareaModule,
    DialogModule,
    TableModule,
    TabsModule,
    CardModule,
    TagModule,
    MessageModule,
    RadioButtonModule,
    CheckboxModule,
    FileUploadModule,
    AdminConfirmDialogComponent,
    AdminTopicAssignment,
    AdminSearchFiltersComponent,
    NgSelectComponent,
    DropdownDefaultsDirective,
    CollectionLibrary,
    CollectionCreateDialog,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    class: 'vocab-admin w-full block',
    '(document:keydown.escape)': 'onEditorEscape($event)',
  },
  template: `
    <section class="w-full min-w-0 space-y-6 text-[var(--color-on-surface)]" *transloco="let t">
      <p-breadcrumb [model]="breadcrumbs()" [ariaLabel]="t('adminVocab.workspace.breadcrumb')" />
      <header class="rise flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 class="font-display text-2xl font-bold">
            {{ selectedUnit()?.name || workspaceCollection()?.name || t('adminVocab.title') }}
          </h1>
          <p class="mt-2 max-w-2xl text-sm leading-6 text-[var(--color-on-surface-muted)]">
            {{
              t(
                workspaceCollection()
                  ? 'adminVocab.workspace.collectionNote'
                  : 'adminVocab.workspace.libraryNote'
              )
            }}
          </p>
        </div>
        <div class="flex w-full flex-wrap items-start gap-3 sm:w-auto">
          <p-menu #workspaceMenu [model]="workspaceActions()" [popup]="true" appendTo="body" />
          <button
            pButton
            type="button"
            severity="secondary"
            [outlined]="true"
            size="small"
            [disabled]="saving()"
            (click)="workspaceMenu.toggle($event)"
          >
            {{ t('adminVocab.workspace.moreActions') }}
          </button>
          <p-dialog
            [header]="t('adminVocab.workspace.lookup')"
            [visible]="lookupOpen()"
            (visibleChange)="lookupOpen.set($event)"
            [modal]="true"
            [draggable]="false"
            [resizable]="false"
            [style]="{ width: '30rem', maxWidth: 'calc(100vw - 2rem)' }"
          >
            <p class="mt-3 max-w-md text-sm text-[var(--color-on-surface-muted)]">
              {{ t('adminVocab.workspace.lookupHint') }}
            </p>
            <form
              class="mt-4 flex flex-wrap items-end gap-3"
              (ngSubmit)="wordId && wordId > 0 && lookupOpen.set(false); openWord()"
            >
              <label class="grid gap-2" for="vocab-admin-word-id"
                >{{ t('adminVocab.wordId') }}
                <input
                  pInputText
                  id="vocab-admin-word-id"
                  name="wordId"
                  type="number"
                  min="1"
                  [(ngModel)]="wordId"
                />
              </label>
              <button pButton type="submit" [disabled]="saving()">
                {{ t('adminVocab.openWord') }}
              </button>
            </form>
            <form
              class="mt-4 flex flex-wrap items-end gap-3"
              (ngSubmit)="wordSetId && wordSetId > 0 && lookupOpen.set(false); openWordSet()"
            >
              <label class="grid gap-2" for="vocab-admin-word-set-id"
                >{{ t('adminVocab.wordSetId') }}
                <input
                  pInputText
                  id="vocab-admin-word-set-id"
                  name="wordSetId"
                  type="number"
                  min="1"
                  [(ngModel)]="wordSetId"
                />
              </label>
              <button pButton type="submit" [disabled]="saving()">
                {{ t('adminVocab.editWordSet') }}
              </button>
            </form>
          </p-dialog>
          @if (!workspaceCollection()) {
            <button
              pButton
              type="button"
              data-admin-new-collection
              [disabled]="saving()"
              (click)="openCollectionCreation()"
            >
              <app-stroke-icon name="plus" />{{ t('adminVocab.createCollection') }}
            </button>
          }
        </div>
      </header>
      @if (workspaceCollection(); as parent) {
        <p-tabs
          [value]="workspaceTab()"
          (valueChange)="changeWorkspaceTab($event)"
          [scrollable]="true"
        >
          <p-tablist>
            <p-tab value="content" [disabled]="saving()">{{
              t('adminVocab.workspace.content')
            }}</p-tab>
            <p-tab value="settings" [disabled]="saving()">{{
              t('adminVocab.workspace.settings')
            }}</p-tab>
            <p-tab value="topics" [disabled]="saving()">{{
              t('adminVocab.workspace.topics')
            }}</p-tab>
            <p-tab value="publication" [disabled]="saving()">{{
              t('adminVocab.publication')
            }}</p-tab>
          </p-tablist>
          <p-tabpanels>
            <p-tabpanel value="content">
              @if (!selectedUnit()) {
                <div class="flex flex-wrap items-center justify-between gap-3">
                  <p class="text-sm text-[var(--color-on-surface-muted)]">
                    {{ t('adminVocab.workspace.contentHint') }}
                  </p>
                  <button
                    pButton
                    type="button"
                    severity="secondary"
                    [outlined]="true"
                    size="small"
                    [disabled]="saving()"
                    (click)="
                      setCollectionId() !== null
                        ? browseWords(parent.id)
                        : browseWordSets(parent.id)
                    "
                  >
                    {{
                      t(
                        setCollectionId() !== null
                          ? 'adminVocab.browseWords'
                          : 'adminVocab.workspace.lessons'
                      )
                    }}
                  </button>
                </div>
              }
            </p-tabpanel>
            <p-tabpanel value="settings">
              <div class="space-y-4 py-2">
                <h2 class="text-lg font-semibold">{{ t('adminVocab.editCollection') }}</h2>
                <p class="max-w-xl text-sm text-[var(--color-on-surface-muted)]">
                  {{ t('adminVocab.workspace.settingsHint') }}
                </p>
                <button
                  pButton
                  type="button"
                  [outlined]="true"
                  [disabled]="saving() || opening() !== null"
                  [loading]="opening() === ('col-' + parent.id)"
                  (click)="openCollection(parent.id)"
                >
                  {{ t('adminVocab.editCollection') }}
                </button>
              </div>
            </p-tabpanel>
            <p-tabpanel value="topics">
              @if (workspaceTab() === 'topics') {
                <app-admin-topic-assignment [id]="parent.id" module="vocabulary" />
              }
            </p-tabpanel>
            <p-tabpanel value="publication">
              <div class="space-y-4 py-2">
                <h2 class="text-lg font-semibold">{{ t('adminVocab.publication') }}</h2>
                <p class="max-w-xl text-sm text-[var(--color-on-surface-muted)]">
                  {{ t('adminVocab.publicationWarning') }}
                </p>
                <button
                  pButton
                  type="button"
                  [outlined]="true"
                  [disabled]="saving()"
                  (click)="inspectPublication(parent.id)"
                >
                  {{ t('adminVocab.workspace.reviewPublication') }}
                </button>
              </div>
            </p-tabpanel>
          </p-tabpanels>
        </p-tabs>
      }
      @if (error()) {
        <p-message severity="error" role="alert">{{ t(error()!) }}</p-message>
      }
      @if (!workspaceCollection()) {
        <div data-admin-results class="flex flex-col">
          <app-admin-collection-library
            [page]="catalog()"
            [busy]="loading() || saving()"
            (workingChange)="saving.set($event)"
            (manage)="browseWordSets($event)"
            (edit)="openCollection($event)"
            (remove)="requestRowCollectionDeletion($event)"
            (refresh)="load(catalog()?.page ?? 0)"
          >
            <div toolbarSearch class="flex flex-wrap items-center gap-2">
              <div
                class="field isolate relative flex min-h-10 w-72 sm:w-80 items-center gap-2 rounded-xl border border-[var(--color-outline)] bg-[var(--color-surface-bright)] px-3 py-1.5 focus-within:border-[var(--color-brand-500)] focus-within:ring-2 focus-within:ring-[var(--color-brand-500)]/20 transition-all"
              >
                <app-stroke-icon
                  name="search"
                  iconClass="h-4 w-4 shrink-0 text-[var(--color-on-surface-muted)]"
                />
                <input
                  type="text"
                  [placeholder]="t('adminVocab.search')"
                  [attr.aria-label]="t('adminVocab.search')"
                  [(ngModel)]="keyword"
                  (keyup.enter)="load(0)"
                  [disabled]="loading() || saving()"
                  class="min-w-0 w-full border-none bg-transparent text-sm text-[var(--color-on-surface)] placeholder:text-[var(--color-on-surface-muted)] shadow-none outline-none"
                />
                @if (keyword) {
                  <button
                    type="button"
                    (click)="resetSearch('catalog')"
                    [disabled]="loading() || saving()"
                    class="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-[var(--color-on-surface-muted)] hover:text-[var(--color-on-surface)] transition-colors"
                    [attr.aria-label]="t('admin.common.reset')"
                  >
                    <app-stroke-icon name="x" iconClass="h-3.5 w-3.5" />
                  </button>
                }
              </div>
              <button
                type="button"
                (click)="load(0)"
                [disabled]="loading() || saving()"
                class="inline-flex min-h-10 items-center gap-2 rounded-xl bg-[var(--color-brand-500)] px-4 text-sm font-semibold text-white hover:bg-[var(--color-brand-600)] transition-colors disabled:cursor-not-allowed disabled:opacity-50"
              >
                <app-stroke-icon name="search" iconClass="h-4 w-4" />
                {{ t('adminVocab.search') }}
              </button>
              @if (keyword.trim()) {
                <span
                  class="inline-flex items-center gap-1.5 rounded-full border border-[var(--color-brand-200)] bg-[var(--color-brand-50)] px-3 py-1 text-xs font-medium text-[var(--color-brand-700)]"
                >
                  <span
                    >{{ t('admin.common.search') }}:
                    <strong class="font-semibold">{{ keyword.trim() }}</strong></span
                  >
                  <button
                    type="button"
                    (click)="resetSearch('catalog')"
                    class="inline-flex h-4 w-4 items-center justify-center rounded-full hover:bg-[var(--color-brand-200)]/60 text-[var(--color-brand-700)]"
                    [attr.aria-label]="t('admin.common.reset')"
                  >
                    <app-stroke-icon name="x" iconClass="h-3 w-3" />
                  </button>
                </span>
              }
            </div>
          </app-admin-collection-library>
          @if (catalog(); as result) {
            <footer class="bg-[var(--color-surface-bright)] px-4">
              <app-admin-pagination
                [currentPage]="result.page"
                [pageSize]="result.size"
                [totalElements]="result.totalElements"
                [totalPages]="result.totalPages"
                [showPageSize]="true"
                [busy]="loading() || saving()"
                (pageChange)="navigateTable('catalog', $event)"
                (pageSizeChange)="resizeTable('catalog', $event)"
              />
            </footer>
          }
        </div>
      }
      @if (topicTarget(); as target) {
        <section class="space-y-3" aria-live="polite">
          <div class="flex flex-wrap items-center justify-between gap-3">
            <h2 class="font-display text-lg font-semibold">{{ target.name }}</h2>
            <button
              pButton
              type="button"
              size="small"
              [text]="true"
              (click)="topicTarget.set(null)"
            >
              {{ t('adminTopics.close') }}
            </button>
          </div>
          <app-admin-topic-assignment [id]="target.id" module="vocabulary" />
        </section>
      }
      @if (setCollectionId() !== null && workspaceTab() === 'content') {
        <section
          data-admin-results
          data-admin-set-list
          class="flex flex-col"
          [attr.aria-label]="t('adminVocab.browseWordSets')"
        >
          <div class="mb-3 flex flex-wrap items-center justify-between gap-2">
            <h2 class="font-display text-lg font-semibold">
              {{ t('adminVocab.workspace.lessons') }}
            </h2>
            <button
              pButton
              type="button"
              size="small"
              [disabled]="saving()"
              (click)="openCollection(setCollectionId()!, true)"
            >
              {{ t('adminVocab.createWordSet') }}
            </button>
          </div>

          <app-admin-search-filters
            [title]="t('adminVocab.filters.lessonsTitle')"
            [description]="t('adminVocab.filters.lessonsDescription')"
            [searchLabel]="t('adminVocab.searchWordSets')"
            [searchPlaceholder]="t('adminVocab.searchWordSets')"
            [(keyword)]="setKeyword"
            [searchDisabled]="setsLoading() || saving()"
            [activeFilters]="keywordFilterChips(setKeyword)"
            [searchMaxLength]="255"
            (search)="browseWordSets(setCollectionId()!, 0)"
            (removeFilter)="resetSearch('lessons')"
            (resetAll)="resetSearch('lessons')"
          >
            <button
              type="button"
              (click)="browseWordSets(setCollectionId()!, 0)"
              [disabled]="setsLoading() || saving()"
              class="inline-flex min-h-10 items-center gap-2 rounded-xl bg-[var(--color-brand-500)] px-4 text-sm font-semibold text-[var(--color-surface-bright)] hover:bg-[var(--color-brand-600)] disabled:cursor-not-allowed disabled:opacity-50"
            >
              <app-stroke-icon name="search" iconClass="h-4 w-4" />
              {{ t('adminVocab.searchWordSets') }}
            </button>
          </app-admin-search-filters>
          <div class="divide-y divide-[var(--hairline)] sm:hidden" [attr.aria-busy]="setsLoading()">
            @if (setsLoading() && !setRows()) {
              <p class="py-4 text-sm" role="status">{{ t('adminTopics.loading') }}</p>
            } @else {
              @for (row of setRows()?.items ?? []; track row.id) {
                <p-card styleClass="my-3"
                  ><h3 class="break-words font-semibold">{{ row.name }}</h3>
                  <p class="break-words text-sm text-[var(--color-on-surface-muted)]">
                    {{ row.description }}
                  </p>
                  <div class="flex flex-wrap gap-2">
                    <button
                      pButton
                      type="button"
                      size="small"
                      [outlined]="true"
                      [disabled]="saving()"
                      (click)="browseUnitWords(setCollectionId()!, row)"
                    >
                      {{ t('adminVocab.workspace.manageWords') }}</button
                    ><button
                      pButton
                      type="button"
                      size="small"
                      severity="secondary"
                      [text]="true"
                      [disabled]="saving() || opening() !== null"
                      [loading]="opening() === ('set-' + row.id)"
                      (click)="openWordSet(row.id)"
                    >
                      {{ t('adminVocab.workspace.edit') }}
                    </button>
                  </div>
                </p-card>
              } @empty {
                <p class="py-4 text-sm">{{ t('adminVocab.noWordSets') }}</p>
              }
            }
          </div>
          <p-table
            class="hidden sm:block"
            [value]="setRows()?.items ?? []"
            [loading]="setsLoading()"
            [scrollable]="true"
          >
            <ng-template #header
              ><tr>
                <th>{{ t('adminVocab.wordSetName') }}</th>
                <th>{{ t('adminVocab.collectionDescription') }}</th>
                <th>{{ t('adminVocab.actions') }}</th>
              </tr></ng-template
            >
            <ng-template #body let-row
              ><tr>
                <td class="font-medium">{{ row.name }}</td>
                <td>
                  <p class="max-w-md text-sm text-[var(--color-on-surface-muted)]">
                    {{ row.description }}
                  </p>
                </td>
                <td>
                  <div class="flex flex-wrap gap-2">
                    <button
                      pButton
                      type="button"
                      size="small"
                      [outlined]="true"
                      [disabled]="saving()"
                      [attr.data-admin-unit-words]="row.id"
                      (click)="browseUnitWords(setCollectionId()!, row)"
                    >
                      {{ t('adminVocab.workspace.manageWords') }}</button
                    ><button
                      pButton
                      type="button"
                      size="small"
                      severity="secondary"
                      [text]="true"
                      [attr.data-admin-set-row]="row.id"
                      [disabled]="saving() || opening() !== null"
                      [loading]="opening() === ('set-' + row.id)"
                      (click)="openWordSet(row.id)"
                    >
                      {{ t('adminVocab.workspace.edit') }}
                    </button>
                  </div>
                </td>
              </tr></ng-template
            >
            <ng-template #emptymessage
              ><tr>
                <td colspan="3">{{ t('adminVocab.noWordSets') }}</td>
              </tr></ng-template
            >
          </p-table>
          @if (setRows(); as result) {
            <footer class="bg-[var(--color-surface-bright)]">
              <app-admin-pagination
                [currentPage]="result.page"
                [pageSize]="result.size"
                [totalElements]="result.totalElements"
                [totalPages]="result.totalPages"
                [showPageSize]="true"
                [busy]="setsLoading() || saving()"
                (pageChange)="navigateTable('lessons', $event)"
                (pageSizeChange)="resizeTable('lessons', $event)"
              />
            </footer>
          }
        </section>
      }
      @if (selectedCollectionId() !== null && workspaceTab() === 'content') {
        <section
          data-admin-results
          class="flex flex-col"
          [attr.aria-label]="t('adminVocab.browseWords')"
        >
          <div class="mb-3 flex flex-wrap items-center justify-between gap-2">
            <h2 class="font-display text-lg font-semibold">
              {{ t('adminVocab.workspace.wordContent') }}
            </h2>
            @if (selectedUnit(); as unit) {
              <div class="flex flex-wrap items-center gap-2">
                <button
                  pButton
                  type="button"
                  size="small"
                  severity="secondary"
                  [outlined]="true"
                  [disabled]="saving()"
                  (click)="openWordSet(unit.id, 'import')"
                >
                  {{ t('adminVocab.importWords') }}
                </button>
                <button
                  pButton
                  type="button"
                  size="small"
                  [disabled]="saving()"
                  (click)="openWordSet(unit.id, 'words')"
                >
                  <app-stroke-icon name="plus" />{{ t('adminVocab.createWord') }}
                </button>
              </div>
            }
          </div>
          <app-admin-search-filters
            [title]="t('adminVocab.filters.wordsTitle')"
            [description]="t('adminVocab.filters.wordsDescription')"
            [searchLabel]="t('adminVocab.searchWords')"
            [searchPlaceholder]="t('adminVocab.searchWords')"
            [(keyword)]="wordKeyword"
            [searchDisabled]="wordsLoading() || saving()"
            [activeFilters]="keywordFilterChips(wordKeyword)"
            (search)="reloadWords(0)"
            (removeFilter)="resetSearch('words')"
            (resetAll)="resetSearch('words')"
          >
            <button
              type="button"
              (click)="reloadWords(0)"
              [disabled]="wordsLoading() || saving()"
              class="inline-flex min-h-10 items-center gap-2 rounded-xl bg-[var(--color-brand-500)] px-4 text-sm font-semibold text-[var(--color-surface-bright)] hover:bg-[var(--color-brand-600)] disabled:cursor-not-allowed disabled:opacity-50"
            >
              <app-stroke-icon name="search" iconClass="h-4 w-4" />
              {{ t('adminVocab.searchWords') }}
            </button>
          </app-admin-search-filters>
          <div
            class="divide-y divide-[var(--hairline)] sm:hidden"
            [attr.aria-busy]="wordsLoading()"
          >
            @if (wordsLoading() && !wordRows()) {
              <p class="py-4 text-sm" role="status">{{ t('adminTopics.loading') }}</p>
            } @else {
              @for (row of wordRows()?.items ?? []; track row.id) {
                <p-card styleClass="my-3"
                  ><div>
                    <h3 class="break-words font-semibold">{{ row.word }}</h3>
                    <p class="mt-1 break-words text-sm">{{ row.meaning }}</p>
                    <p class="mt-1 text-xs text-[var(--color-on-surface-muted)]">
                      {{ row.wordSetName }}
                    </p>
                  </div>
                  <button
                    pButton
                    size="small"
                    [outlined]="true"
                    [disabled]="saving() || opening() !== null"
                    [loading]="opening() === ('word-' + row.id)"
                    (click)="openWord(row.id)"
                  >
                    {{ t('adminVocab.editWord') }}
                  </button>
                </p-card>
              } @empty {
                <p class="py-4 text-sm">{{ t('adminVocab.noWords') }}</p>
              }
            }
          </div>
          <p-table
            class="hidden sm:block"
            [value]="wordRows()?.items ?? []"
            [loading]="wordsLoading()"
            [scrollable]="true"
          >
            <ng-template #header
              ><tr>
                <th>{{ t('adminVocab.word') }}</th>
                <th>{{ t('adminVocab.meaning') }}</th>
                <th>{{ t('adminVocab.wordSet') }}</th>
                <th>{{ t('adminVocab.actions') }}</th>
              </tr></ng-template
            >
            <ng-template #body let-row
              ><tr>
                <td>{{ row.word }}</td>
                <td>{{ row.meaning }}</td>
                <td class="text-sm text-[var(--color-on-surface-muted)]">{{ row.wordSetName }}</td>
                <td>
                  <button
                    pButton
                    size="small"
                    [outlined]="true"
                    [attr.data-admin-edit-word]="row.id"
                    [disabled]="saving() || opening() !== null"
                    [loading]="opening() === ('word-' + row.id)"
                    (click)="openWord(row.id)"
                  >
                    {{ t('adminVocab.editWord') }}
                  </button>
                </td>
              </tr></ng-template
            >
            <ng-template #emptymessage
              ><tr>
                <td colspan="4">{{ t('adminVocab.noWords') }}</td>
              </tr></ng-template
            >
          </p-table>
          @if (wordRows(); as result) {
            <footer class="bg-[var(--color-surface-bright)]">
              <app-admin-pagination
                [currentPage]="result.page"
                [pageSize]="result.size"
                [totalElements]="result.totalElements"
                [totalPages]="result.totalPages"
                [showPageSize]="true"
                [busy]="wordsLoading() || saving()"
                (pageChange)="navigateTable('words', $event)"
                (pageSizeChange)="resizeTable('words', $event)"
              />
            </footer>
          }
        </section>
      }
      <app-admin-collection-create-dialog
        [visible]="creatingCollection()"
        [saving]="saving()"
        [uncertain]="collectionCreateUncertain()"
        [error]="error()"
        (create)="createCollection($event)"
        (close)="closeCollectionCreation(false)"
        (reset)="resetCollectionCreation()"
        (restoreFocus)="restoreEditorFocus()"
      />
      @if (deleteSetTarget(); as target) {
        <app-admin-confirm-dialog
          [title]="t('adminVocab.deleteEmptySet')"
          [message]="target.name"
          [warning]="t('adminVocab.deleteEmptySetWarning')"
          [confirmLabel]="t('adminVocab.deleteEmptySet')"
          [cancelLabel]="t('adminVocab.cancel')"
          [danger]="true"
          [busy]="saving()"
          (confirmed)="deleteEmptySet()"
          (cancelled)="cancelSetDeletion()"
        />
      }
      <p-dialog
        (onHide)="restoreEditorFocus()"
        [visible]="!!wordSet() && !deleteSetTarget()"
        (visibleChange)="closeWordSet($event)"
        [modal]="true"
        [blockScroll]="true"
        [header]="t('adminVocab.editWordSet')"
        [closable]="!saving()"
        [closeOnEscape]="false"
        [draggable]="false"
        [resizable]="false"
        [style]="{ width: '36rem', maxWidth: 'calc(100vw - 2rem)' }"
      >
        @if (wordSet(); as current) {
          <p-tabs
            [value]="editorPanel()"
            [scrollable]="true"
            (valueChange)="changeEditorPanel($event)"
          >
            <p-tablist [attr.aria-label]="t('adminVocab.editWordSet')">
              @for (panel of editorPanels; track panel.key) {
                <p-tab
                  [value]="panel.key"
                  [disabled]="saving()"
                  (keydown.escape)="onEditorEscape($event)"
                  >{{ t(panel.label) }}</p-tab
                >
              }
            </p-tablist>
            <p-tabpanels
              ><p-tabpanel value="details">
                <form class="grid gap-4" (ngSubmit)="saveWordSet()">
                  @if (error()) {
                    <p-message severity="error" role="alert">{{ t(error()!) }}</p-message>
                  }
                  <p class="text-sm text-[var(--color-on-surface-muted)]">
                    {{ t('adminVocab.wordSetNotice') }}
                  </p>
                  <label class="grid gap-2" for="admin-word-set-name"
                    >{{ t('adminVocab.wordSetName') }}
                    <input
                      pInputText
                      id="admin-word-set-name"
                      name="wordSetName"
                      [(ngModel)]="current.draft.name"
                      required
                      maxlength="200"
                      [disabled]="saving() || conflict()"
                    />
                  </label>
                  <label class="grid gap-2" for="admin-word-set-description"
                    >{{ t('adminVocab.collectionDescription') }}
                    <textarea
                      pTextarea
                      id="admin-word-set-description"
                      name="wordSetDescription"
                      [(ngModel)]="current.draft.description"
                      rows="4"
                      maxlength="500"
                      [disabled]="saving() || conflict()"
                    ></textarea>
                  </label>
                  <div class="flex flex-wrap gap-2">
                    <button
                      pButton
                      type="submit"
                      [disabled]="saving() || conflict() || !current.draft.name.trim()"
                    >
                      {{ t('adminVocab.save') }}
                    </button>
                    <button
                      pButton
                      type="button"
                      [outlined]="true"
                      [disabled]="saving()"
                      (click)="closeWordSet(false)"
                    >
                      {{ t('adminVocab.cancel') }}
                    </button>
                    @if (conflict()) {
                      <button pButton type="button" (click)="openWordSet(current.id)">
                        {{ t('adminVocab.reload') }}
                      </button>
                    }
                  </div>
                </form> </p-tabpanel
              ><p-tabpanel value="import">
                <section class="mt-4 space-y-3" [attr.aria-label]="t('adminVocab.importWords')">
                  <p id="admin-import-notice" class="text-sm text-[var(--color-on-surface-muted)]">
                    {{ t('adminVocab.importNotice') }}
                  </p>
                  <p
                    id="admin-import-file-notice"
                    class="text-sm text-[var(--color-on-surface-muted)]"
                  >
                    {{ t('adminVocab.importFileNotice') }}
                  </p>
                  <p-fileupload
                    #chooser
                    mode="basic"
                    accept=".csv"
                    [customUpload]="true"
                    [auto]="false"
                    data-admin-import-file
                    [chooseLabel]="t('adminVocab.chooseImportFile')"
                    [chooseButtonProps]="{ ariaLabel: t('adminVocab.chooseImportFile') }"
                    [disabled]="saving() || conflict()"
                    (onSelect)="readImportFile($event); chooser.clear()"
                  >
                    <ng-template #filelabel></ng-template>
                  </p-fileupload>
                  <label class="grid gap-2" for="admin-import-csv"
                    >{{ t('adminVocab.importCsv') }}
                    <textarea
                      pTextarea
                      id="admin-import-csv"
                      [ngModel]="importCsv()"
                      (ngModelChange)="changeImportCsv($event)"
                      rows="5"
                      maxlength="65536"
                      aria-describedby="admin-import-notice"
                      [disabled]="saving() || conflict()"
                    ></textarea>
                  </label>
                  @if (importError()) {
                    <p-message severity="error" role="alert" data-admin-import-error>{{
                      t(importError()!)
                    }}</p-message>
                  }
                  <button
                    pButton
                    type="button"
                    data-admin-preview-import
                    [disabled]="saving() || conflict()"
                    (click)="previewWordImport()"
                  >
                    {{ t('adminVocab.previewImport') }}
                  </button>
                  @if (importPreview(); as preview) {
                    <ol class="space-y-2" [attr.aria-label]="t('adminVocab.previewImport')">
                      @for (item of preview.rows; track $index) {
                        <li
                          data-admin-import-row
                          class="break-words rounded-xl border border-[var(--color-outline)] p-3"
                        >
                          <span class="tabular-nums">{{ $index + 1 }}.</span>
                          <strong>{{ item.row.word }}</strong> — {{ item.row.meaning }}
                          @if (item.existingSpelling || item.repeatedSpelling) {
                            <p-message severity="warn" data-admin-import-warning>{{
                              t('adminVocab.importDuplicate')
                            }}</p-message>
                          }
                        </li>
                      }
                    </ol>
                    @if (importHasDuplicates()) {
                      <label class="flex items-center gap-2" for="admin-import-ack">
                        <p-checkbox
                          inputId="admin-import-ack"
                          [binary]="true"
                          [ngModel]="importAcknowledged()"
                          (ngModelChange)="importAcknowledged.set($event)"
                          [disabled]="saving() || conflict()"
                        />{{ t('adminVocab.importAck') }}
                      </label>
                    }
                    <button
                      pButton
                      type="button"
                      data-admin-commit-import
                      [disabled]="
                        saving() || conflict() || (importHasDuplicates() && !importAcknowledged())
                      "
                      (click)="commitWordImport()"
                    >
                      {{ t('adminVocab.commitImport') }}
                    </button>
                  }
                </section> </p-tabpanel
              ><p-tabpanel value="organization">
                <section class="mt-4 space-y-3" [attr.aria-label]="t('adminVocab.setGroup')">
                  <p
                    id="admin-set-group-notice"
                    class="text-sm text-[var(--color-on-surface-muted)]"
                  >
                    {{ t('adminVocab.setGroupNotice') }}
                  </p>
                  <button
                    pButton
                    type="button"
                    [outlined]="true"
                    data-admin-load-set-group
                    [disabled]="saving() || conflict() || groupLoading()"
                    (click)="loadWordSetGroup()"
                  >
                    {{ t('adminVocab.loadSetGroup') }}
                  </button>
                  @if (groupEditor(); as group) {
                    <form
                      class="grid gap-3"
                      aria-describedby="admin-set-group-notice"
                      (ngSubmit)="saveWordSetGroup()"
                    >
                      <label class="grid gap-2" for="admin-set-group-key"
                        >{{ t('adminVocab.groupKey') }}
                        <input
                          pInputText
                          id="admin-set-group-key"
                          name="groupKey"
                          [(ngModel)]="group.draft.groupKey"
                          required
                          maxlength="80"
                          [disabled]="saving() || conflict() || groupLoading()"
                        />
                      </label>
                      <label class="grid gap-2" for="admin-set-group-label"
                        >{{ t('adminVocab.groupLabel') }}
                        <input
                          pInputText
                          id="admin-set-group-label"
                          name="groupLabel"
                          [(ngModel)]="group.draft.groupLabel"
                          required
                          maxlength="120"
                          [disabled]="saving() || conflict() || groupLoading()"
                        />
                      </label>
                      <label class="grid gap-2" for="admin-set-group-order"
                        >{{ t('adminVocab.groupOrder') }}
                        <input
                          pInputText
                          id="admin-set-group-order"
                          name="groupOrder"
                          type="number"
                          min="-2147483648"
                          max="2147483647"
                          step="1"
                          class="tabular-nums"
                          [(ngModel)]="group.draft.groupSortOrder"
                          [disabled]="saving() || conflict() || groupLoading()"
                        />
                      </label>
                      <div class="flex flex-wrap gap-2">
                        <button
                          pButton
                          type="submit"
                          data-admin-save-set-group
                          [disabled]="
                            saving() || conflict() || groupLoading() || !validExplicitGroup()
                          "
                        >
                          {{ t('adminVocab.saveSetGroup') }}
                        </button>
                        <button
                          pButton
                          type="button"
                          [outlined]="true"
                          data-admin-auto-set-group
                          [disabled]="saving() || conflict() || groupLoading()"
                          (click)="saveWordSetGroup(true)"
                        >
                          {{ t('adminVocab.autoSetGroup') }}
                        </button>
                      </div>
                    </form>
                  }
                </section>
                <section class="mt-4 space-y-3" [attr.aria-label]="t('adminVocab.setLevel')">
                  <p class="text-sm text-[var(--color-on-surface-muted)]">
                    {{ t('adminVocab.setLevelNotice') }}
                  </p>
                  <button
                    pButton
                    type="button"
                    [outlined]="true"
                    data-admin-load-set-level
                    [disabled]="saving() || conflict() || levelLoading()"
                    (click)="loadWordSetLevel()"
                  >
                    {{ t('adminVocab.loadSetLevel') }}
                  </button>
                  @if (levelEditor(); as level) {
                    <form class="grid gap-3" (ngSubmit)="saveWordSetLevel()">
                      <fieldset [disabled]="saving() || conflict() || levelLoading()">
                        <legend class="mb-2 font-semibold">{{ t('adminVocab.setLevel') }}</legend>
                        <div class="flex flex-wrap gap-4">
                          <label class="flex items-center gap-2" for="admin-set-level-none">
                            <p-radiobutton
                              inputId="admin-set-level-none"
                              name="setLevel"
                              [value]="null"
                              [(ngModel)]="level.draft.cefrLevel"
                              [disabled]="saving() || conflict() || levelLoading()"
                            />{{ t('adminVocab.noSetLevel') }}
                          </label>
                          @for (value of cefrLevels; track value) {
                            <label
                              class="flex items-center gap-2"
                              [for]="'admin-set-level-' + value"
                            >
                              <p-radiobutton
                                [inputId]="'admin-set-level-' + value"
                                name="setLevel"
                                [value]="value"
                                [(ngModel)]="level.draft.cefrLevel"
                                [disabled]="saving() || conflict() || levelLoading()"
                              />{{ value }}
                            </label>
                          }
                        </div>
                      </fieldset>
                      <button
                        pButton
                        type="submit"
                        data-admin-save-set-level
                        [disabled]="saving() || conflict() || levelLoading()"
                      >
                        {{ t('adminVocab.saveSetLevel') }}
                      </button>
                    </form>
                  }
                </section>
                <div
                  class="mt-4 space-y-2"
                  role="group"
                  [attr.aria-label]="t('adminVocab.moveSet')"
                >
                  <p class="text-sm text-[var(--color-on-surface-muted)]">
                    {{ t('adminVocab.moveSetNotice') }}
                  </p>
                  <div class="flex flex-wrap gap-2">
                    <button
                      pButton
                      type="button"
                      [outlined]="true"
                      data-admin-move-set="UP"
                      [disabled]="saving() || conflict()"
                      (click)="moveWordSet('UP')"
                    >
                      {{ t('adminVocab.moveSetUp') }}
                    </button>
                    <button
                      pButton
                      type="button"
                      [outlined]="true"
                      data-admin-move-set="DOWN"
                      [disabled]="saving() || conflict()"
                      (click)="moveWordSet('DOWN')"
                    >
                      {{ t('adminVocab.moveSetDown') }}
                    </button>
                  </div>
                </div>
                <div class="mt-4 space-y-2">
                  <p class="text-sm text-[var(--color-on-surface-muted)]">
                    {{ t('adminVocab.deleteEmptySetNotice') }}
                  </p>
                  <button
                    pButton
                    type="button"
                    [outlined]="true"
                    data-admin-delete-empty-set
                    [disabled]="saving() || conflict()"
                    (click)="requestSetDeletion()"
                  >
                    {{ t('adminVocab.deleteEmptySet') }}
                  </button>
                </div> </p-tabpanel
              ><p-tabpanel value="words">
                <form
                  class="grid gap-4"
                  (ngSubmit)="createWord()"
                  aria-labelledby="admin-create-title"
                >
                  <h2 id="admin-create-title" class="font-semibold">
                    {{ t('adminVocab.createWord') }}
                  </h2>
                  <p class="text-sm text-[var(--color-on-surface-muted)]">
                    {{ t('adminVocab.createWordNotice') }}
                  </p>
                  <label class="grid gap-2" for="admin-create-word"
                    >{{ t('adminVocab.word') }}
                    <input
                      pInputText
                      id="admin-create-word"
                      name="createWord"
                      [(ngModel)]="newWord"
                      required
                      maxlength="100"
                      [disabled]="saving() || conflict()"
                    />
                  </label>
                  <label class="grid gap-2" for="admin-create-meaning"
                    >{{ t('adminVocab.meaning') }}
                    <input
                      pInputText
                      id="admin-create-meaning"
                      name="createMeaning"
                      [(ngModel)]="newMeaning"
                      required
                      maxlength="255"
                      [disabled]="saving() || conflict()"
                    />
                  </label>
                  <button
                    pButton
                    type="submit"
                    data-admin-create-word
                    [disabled]="saving() || conflict() || !newWord.trim() || !newMeaning.trim()"
                  >
                    {{ t('adminVocab.createWord') }}
                  </button>
                </form>
              </p-tabpanel></p-tabpanels
            ></p-tabs
          >
        }
      </p-dialog>
      <p-dialog
        (onHide)="restoreEditorFocus()"
        [visible]="!!word()"
        (visibleChange)="closeWord($event)"
        [modal]="true"
        [blockScroll]="true"
        [header]="t('adminVocab.editWord')"
        [closable]="!saving()"
        [closeOnEscape]="false"
        [draggable]="false"
        [resizable]="false"
        [style]="{ width: '40rem', maxWidth: 'calc(100vw - 2rem)' }"
      >
        @if (word(); as current) {
          <form class="grid gap-6" (ngSubmit)="saveWord()">
            @if (error()) {
              <p-message severity="error" role="alert">{{ t(error()!) }}</p-message>
            }
            @for (group of fieldGroups; track group.title) {
              <fieldset class="grid gap-4 sm:grid-cols-2">
                <legend class="mb-3 font-display font-semibold">
                  {{ t('adminVocab.workspace.' + group.title) }}
                </legend>
                @for (field of group.fields; track field.key) {
                  <label
                    class="grid gap-2 text-sm"
                    [class.sm:col-span-2]="field.max >= 1000"
                    [for]="'admin-word-' + field.key"
                    >{{ t('adminVocab.' + field.key) }}
                    @if (field.max >= 1000) {
                      <textarea
                        pTextarea
                        rows="3"
                        [id]="'admin-word-' + field.key"
                        [name]="field.key"
                        [(ngModel)]="current.draft[field.key]"
                        [maxlength]="field.max"
                        [disabled]="saving() || conflict()"
                      ></textarea>
                    } @else {
                      <input
                        pInputText
                        [id]="'admin-word-' + field.key"
                        [name]="field.key"
                        [(ngModel)]="current.draft[field.key]"
                        [required]="field.required"
                        [maxlength]="field.max"
                        [disabled]="saving() || conflict()"
                      />
                    }
                  </label>
                }
              </fieldset>
            }
            <div class="flex flex-wrap gap-2">
              <button
                pButton
                type="submit"
                [disabled]="
                  saving() ||
                  conflict() ||
                  !current.draft.word.trim() ||
                  !current.draft.meaning.trim()
                "
              >
                {{ t('adminVocab.save') }}
              </button>
              <button
                pButton
                type="button"
                [outlined]="true"
                [disabled]="saving()"
                (click)="word.set(null)"
              >
                {{ t('adminVocab.cancel') }}
              </button>
              @if (conflict()) {
                <button pButton type="button" (click)="openWord(current.id)">
                  {{ t('adminVocab.reload') }}
                </button>
              }
            </div>
          </form>
        }
      </p-dialog>
      @if (deleteCollectionTarget(); as target) {
        <app-admin-confirm-dialog
          [title]="t('adminVocab.deleteEmptyCollection')"
          [message]="target.name"
          [warning]="t('adminVocab.deleteEmptyCollectionWarning')"
          [confirmLabel]="t('adminVocab.deleteEmptyCollection')"
          [cancelLabel]="t('adminVocab.cancel')"
          [danger]="true"
          [busy]="saving()"
          (confirmed)="deleteEmptyCollection()"
          (cancelled)="cancelCollectionDeletion()"
        />
      }
      <p-dialog
        (onHide)="restoreEditorFocus()"
        [visible]="!!collection() && !deleteCollectionTarget()"
        (visibleChange)="closeCollection($event)"
        [modal]="true"
        [blockScroll]="true"
        [header]="t('adminVocab.editCollection')"
        [closable]="!saving()"
        [closeOnEscape]="false"
        [draggable]="false"
        [resizable]="false"
        [style]="{ width: '36rem', maxWidth: 'calc(100vw - 2rem)' }"
      >
        @if (collection(); as current) {
          <p-tabs
            [value]="creatingSet() ? 'create' : 'details'"
            [scrollable]="true"
            (valueChange)="creatingSet.set($event === 'create')"
            ><p-tablist
              ><p-tab
                value="details"
                [disabled]="saving()"
                (keydown.escape)="onEditorEscape($event)"
                >{{ t('adminVocab.editCollection') }}</p-tab
              ><p-tab
                value="create"
                [disabled]="saving()"
                (keydown.escape)="onEditorEscape($event)"
                >{{ t('adminVocab.createWordSet') }}</p-tab
              ></p-tablist
            ><p-tabpanels
              ><p-tabpanel value="details">
                <form class="grid gap-4" (ngSubmit)="saveCollection()">
                  @if (error()) {
                    <p-message severity="error" role="alert">{{ t(error()!) }}</p-message>
                  }
                  <p class="text-sm text-[var(--color-on-surface-muted)]">
                    {{ t('adminVocab.metadataNotice') }}
                  </p>
                  <label class="grid gap-2" for="admin-collection-name"
                    >{{ t('adminVocab.collectionName') }}
                    <input
                      pInputText
                      id="admin-collection-name"
                      name="collectionName"
                      [(ngModel)]="current.draft.name"
                      required
                      maxlength="200"
                      [disabled]="saving() || conflict()"
                    />
                  </label>
                  <label class="grid gap-2" for="admin-collection-description"
                    >{{ t('adminVocab.collectionDescription') }}
                    <textarea
                      pTextarea
                      id="admin-collection-description"
                      name="collectionDescription"
                      [(ngModel)]="current.draft.description"
                      rows="4"
                      maxlength="1000"
                      [disabled]="saving() || conflict()"
                    ></textarea>
                  </label>
                  @if (current.draft.thumbnailUrl) {
                    <img
                      class="aspect-video w-full rounded-lg object-contain"
                      [src]="current.draft.thumbnailUrl"
                      [alt]="current.draft.name"
                    />
                  }
                  <label class="grid gap-2" for="admin-collection-level"
                    >{{ t('adminVocab.collections.level') }}
                    <ng-select
                      appDropdownDefaults
                      labelForId="admin-collection-level"
                      name="collectionLevel"
                      [items]="cefrLevels"
                      [(ngModel)]="current.draft.level"
                      [clearable]="true"
                      [searchable]="false"
                      [disabled]="saving() || conflict()"
                      [placeholder]="t('adminVocab.collections.unclassified')"
                    />
                  </label>
                  <label class="grid gap-2" for="admin-collection-thumbnail"
                    >{{ t('adminVocab.thumbnailUrl') }}
                    <input
                      pInputText
                      id="admin-collection-thumbnail"
                      name="thumbnailUrl"
                      type="url"
                      [(ngModel)]="current.draft.thumbnailUrl"
                      maxlength="500"
                      [disabled]="saving() || conflict()"
                    />
                  </label>
                  <div class="flex flex-wrap gap-2">
                    <button
                      pButton
                      type="submit"
                      [disabled]="saving() || conflict() || !current.draft.name.trim()"
                    >
                      {{ t('adminVocab.save') }}
                    </button>
                    <button
                      pButton
                      type="button"
                      [outlined]="true"
                      [disabled]="saving()"
                      (click)="closeCollection(false)"
                    >
                      {{ t('adminVocab.cancel') }}
                    </button>
                    @if (conflict()) {
                      <button pButton type="button" (click)="openCollection(current.id)">
                        {{ t('adminVocab.reload') }}
                      </button>
                    }
                  </div>
                </form>
                <div class="mt-4 space-y-2">
                  <p class="text-sm text-[var(--color-on-surface-muted)]">
                    {{ t('adminVocab.deleteEmptyCollectionNotice') }}
                  </p>
                  <button
                    pButton
                    type="button"
                    [outlined]="true"
                    data-admin-delete-empty-collection
                    [disabled]="saving() || conflict()"
                    (click)="requestCollectionDeletion()"
                  >
                    {{ t('adminVocab.deleteEmptyCollection') }}
                  </button>
                </div> </p-tabpanel
              ><p-tabpanel value="create">
                <form
                  class="grid gap-4"
                  (ngSubmit)="createWordSet()"
                  aria-labelledby="admin-create-set-title"
                >
                  <h2 id="admin-create-set-title" class="font-semibold">
                    {{ t('adminVocab.createWordSet') }}
                  </h2>
                  <p class="text-sm text-[var(--color-on-surface-muted)]">
                    {{ t('adminVocab.createWordSetNotice') }}
                  </p>
                  <label class="grid gap-2" for="admin-create-set-name"
                    >{{ t('adminVocab.wordSetName') }}
                    <input
                      pInputText
                      id="admin-create-set-name"
                      name="createSetName"
                      [(ngModel)]="newSetName"
                      required
                      maxlength="200"
                      [disabled]="saving() || conflict()"
                    />
                  </label>
                  <label class="grid gap-2" for="admin-create-set-description"
                    >{{ t('adminVocab.collectionDescription') }}
                    <textarea
                      pTextarea
                      id="admin-create-set-description"
                      name="createSetDescription"
                      [(ngModel)]="newSetDescription"
                      rows="3"
                      maxlength="500"
                      [disabled]="saving() || conflict()"
                    ></textarea>
                  </label>
                  <button
                    pButton
                    type="submit"
                    data-admin-create-set
                    [disabled]="saving() || conflict() || !newSetName.trim()"
                  >
                    {{ t('adminVocab.createWordSet') }}
                  </button>
                </form>
              </p-tabpanel></p-tabpanels
            ></p-tabs
          >
        }
      </p-dialog>
      <p-dialog
        (onHide)="restoreEditorFocus()"
        [visible]="!!publication()"
        (visibleChange)="closePublication($event)"
        [modal]="true"
        [header]="t('adminVocab.publication')"
        [closable]="!saving()"
        [closeOnEscape]="false"
        [draggable]="false"
        [resizable]="false"
        [style]="{ width: '28rem', maxWidth: 'calc(100vw - 2rem)' }"
      >
        @if (publication(); as current) {
          @if (error()) {
            <p-message severity="error" role="alert">{{ t(error()!) }}</p-message>
          }
          <p>{{ t('adminVocab.publicationWarning') }}</p>
          <p class="my-3">
            {{ t(current.published ? 'adminVocab.published' : 'adminVocab.draft') }} ·
            <span class="tabular-nums">{{ current.contentVersion }}</span>
          </p>
          <button pButton [disabled]="saving() || conflict()" (click)="changePublication()">
            {{ t(current.published ? 'adminVocab.unpublish' : 'adminVocab.publish') }}
          </button>
          @if (conflict()) {
            <button pButton [outlined]="true" (click)="inspectPublication(current.id)">
              {{ t('adminVocab.reload') }}
            </button>
          }
        }
      </p-dialog>
    </section>
  `,
})
export class AdminVocabularyPage {
  private readonly document = inject(DOCUMENT);
  private readonly injector = inject(Injector);
  private paginationTarget: HTMLElement | null = null;
  private paginationFocusPageSize = false;
  private readonly transloco = inject(TranslocoService);
  readonly workspaceTab = signal('content');
  readonly lookupOpen = signal(false);
  readonly breadcrumbs = computed<MenuItem[]>(() => {
    const parent = this.workspaceCollection();
    const unit = this.selectedUnit();
    return [
      {
        label: this.transloco.translate('adminVocab.title'),
        disabled: this.saving(),
        command: () => this.backToCatalog(),
      },
      ...(parent
        ? [
            {
              label: parent.name,
              disabled: this.saving(),
              command: () => this.browseWordSets(parent.id),
            },
          ]
        : []),
      ...(unit ? [{ label: unit.name, disabled: true }] : []),
    ];
  });
  readonly workspaceActions = computed<MenuItem[]>(() => {
    const parent = this.workspaceCollection();
    const unit = this.selectedUnit();
    return [
      ...(unit
        ? [
            {
              label: this.transloco.translate('adminVocab.editWordSet'),
              command: () => this.openWordSet(unit.id),
            },
          ]
        : []),
      ...(parent
        ? [
            {
              label: this.transloco.translate('adminVocab.editCollection'),
              command: () => this.openCollection(parent.id),
            },
          ]
        : []),
      {
        label: this.transloco.translate('adminVocab.workspace.lookup'),
        command: () => this.openLookup(),
      },
    ];
  });
  openLookup(): void {
    this.lookupOpen.set(true);
  }
  changeWorkspaceTab(value: string | number | undefined): void {
    if (!this.saving() && ['content', 'settings', 'topics', 'publication'].includes(String(value)))
      this.workspaceTab.set(String(value));
  }
  readonly catalogSize = signal(20);
  readonly lessonSize = signal(20);
  readonly wordSize = signal(20);
  readonly opening = signal<string | null>(null);
  private editorOpener: HTMLElement | null = null;
  private readonly api = inject(AdminVocabularyApi);
  private readonly files = inject(FileUploadService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly auth = inject(AuthService);
  private activeRevision = -1;
  private read?: Subscription;
  private detailRead?: Subscription;
  private wordListRead?: Subscription;
  private write?: Subscription;
  private importReadSequence = 0;
  readonly importCsv = signal('');
  readonly importError = signal<string | null>(null);
  readonly importAcknowledged = signal(false);
  private readonly importState = signal<{
    source: AdminWordSetContent;
    csv: string;
    value: AdminWordImportPreview;
  } | null>(null);
  readonly importPreview = computed(() => {
    const state = this.importState();
    return state && state.source === this.wordSet() && state.csv === this.importCsv()
      ? state.value
      : null;
  });
  readonly importHasDuplicates = computed(
    () =>
      this.importPreview()?.rows.some((row) => row.existingSpelling || row.repeatedSpelling) ??
      false,
  );
  private groupRead?: Subscription;
  private readonly groupState = signal<{
    source: AdminWordSetContent;
    value: AdminWordSetGroup;
  } | null>(null);
  private readonly groupReadSource = signal<AdminWordSetContent | null>(null);
  readonly groupEditor = computed(() => {
    const state = this.groupState();
    return state && state.source === this.wordSet() ? state.value : null;
  });
  readonly groupLoading = computed(
    () => Boolean(this.wordSet()) && this.groupReadSource() === this.wordSet(),
  );
  private levelRead?: Subscription;
  private readonly levelState = signal<{
    source: AdminWordSetContent;
    value: AdminWordSetLevel;
  } | null>(null);
  private readonly levelReadSource = signal<AdminWordSetContent | null>(null);
  readonly cefrLevels = ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'];
  readonly levelEditor = computed(() => {
    const state = this.levelState();
    return state && state.source === this.wordSet() ? state.value : null;
  });
  readonly levelLoading = computed(
    () => Boolean(this.wordSet()) && this.levelReadSource() === this.wordSet(),
  );
  readonly workspaceCollection = signal<{ id: number; name: string } | null>(null);
  readonly selectedUnit = signal<{ id: number; name: string } | null>(null);
  readonly topicTarget = signal<{ id: number; name: string } | null>(null);
  readonly deleteSetTarget = signal<{
    id: number;
    collectionId: number;
    version: number;
    name: string;
  } | null>(null);
  readonly deleteCollectionTarget = signal<{ id: number; version: number; name: string } | null>(
    null,
  );
  changeEditorPanel(value: string | number | undefined): void {
    if (value === 'details' || value === 'words' || value === 'import' || value === 'organization')
      this.editorPanel.set(value);
  }
  readonly editorPanel = signal<'details' | 'words' | 'import' | 'organization'>('details');
  readonly creatingSet = signal(false);
  readonly editorPanels = [
    { key: 'details' as const, label: 'vocabNext.redesign.editorDetails' },
    { key: 'words' as const, label: 'vocabNext.redesign.editorWords' },
    { key: 'import' as const, label: 'vocabNext.redesign.editorImport' },
    { key: 'organization' as const, label: 'adminVocab.workspace.organization' },
  ];
  readonly creatingCollection = signal(false);
  readonly collectionCreateUncertain = signal(false);
  readonly setCollectionId = signal<number | null>(null);
  readonly setRows = signal<PageDto<AdminWordSetRow> | null>(null);
  readonly setsLoading = signal(false);
  setKeyword = '';
  readonly selectedCollectionId = signal<number | null>(null);
  readonly wordRows = signal<PageDto<AdminWordRow> | null>(null);
  readonly wordsLoading = signal(false);
  wordKeyword = '';
  readonly catalog = signal<PageDto<CollectionCardDto> | null>(null);
  readonly word = signal<AdminWordContent | null>(null);
  readonly publication = signal<AdminPublication | null>(null);
  readonly collection = signal<AdminCollectionContent | null>(null);
  readonly wordSet = signal<AdminWordSetContent | null>(null);
  readonly loading = signal(false);
  readonly saving = signal(false);
  readonly error = signal<string | null>(null);
  readonly conflict = signal(false);
  keyword = '';
  wordId: number | null = null;
  wordSetId: number | null = null;
  newWord = '';
  newMeaning = '';
  newSetName = '';
  newSetDescription = '';
  readonly fields = [
    { key: 'word', required: true, max: 100 },
    { key: 'meaning', required: true, max: 255 },
    { key: 'pronunciation', required: false, max: 255 },
    { key: 'exampleSentence', required: false, max: 1000 },
    { key: 'audioUrl', required: false, max: 500 },
    { key: 'imageUrl', required: false, max: 500 },
    { key: 'partOfSpeech', required: false, max: 20 },
    { key: 'level', required: false, max: 20 },
    { key: 'pronunciationUs', required: false, max: 255 },
    { key: 'pronunciationUk', required: false, max: 255 },
    { key: 'audioUsUrl', required: false, max: 500 },
    { key: 'audioUkUrl', required: false, max: 500 },
    { key: 'exampleTranslation', required: false, max: 1000 },
    { key: 'exampleAudioUrl', required: false, max: 500 },
    { key: 'definitionEn', required: false, max: 1000 },
  ] as const;

  readonly fieldGroups = [
    {
      title: 'wordContent',
      fields: this.fields.filter((f) =>
        ['word', 'meaning', 'partOfSpeech', 'level', 'imageUrl', 'definitionEn'].includes(f.key),
      ),
    },
    {
      title: 'pronunciation',
      fields: this.fields.filter((f) =>
        [
          'pronunciation',
          'audioUrl',
          'pronunciationUs',
          'pronunciationUk',
          'audioUsUrl',
          'audioUkUrl',
        ].includes(f.key),
      ),
    },
    {
      title: 'examples',
      fields: this.fields.filter((f) =>
        ['exampleSentence', 'exampleTranslation', 'exampleAudioUrl'].includes(f.key),
      ),
    },
  ];

  constructor() {
    effect(() => {
      this.wordSet();
      untracked(() => {
        this.levelRead?.unsubscribe();
        this.levelState.set(null);
        this.levelReadSource.set(null);
        this.groupRead?.unsubscribe();
        this.groupState.set(null);
        this.groupReadSource.set(null);
        this.resetWordImport();
      });
    });
    effect(() => {
      const revision = this.auth.authRevision();
      const authenticated = this.auth.isAuthenticated();
      untracked(() => {
        this.read?.unsubscribe();
        this.detailRead?.unsubscribe();
        this.wordListRead?.unsubscribe();
        this.write?.unsubscribe();
        this.levelRead?.unsubscribe();
        this.levelState.set(null);
        this.levelReadSource.set(null);
        this.groupRead?.unsubscribe();
        this.groupState.set(null);
        this.groupReadSource.set(null);
        this.resetWordImport();
        this.activeRevision = revision;
        this.workspaceTab.set('content');
        this.lookupOpen.set(false);
        this.paginationTarget = null;
        this.workspaceCollection.set(null);
        this.selectedUnit.set(null);
        this.topicTarget.set(null);
        this.deleteSetTarget.set(null);
        this.deleteCollectionTarget.set(null);
        this.creatingCollection.set(false);
        this.collectionCreateUncertain.set(false);
        this.clearCollectionCreation();
        this.catalog.set(null);
        this.word.set(null);
        this.publication.set(null);
        this.collection.set(null);
        this.wordSet.set(null);
        this.wordRows.set(null);
        this.setCollectionId.set(null);
        this.setRows.set(null);
        this.setsLoading.set(false);
        this.setKeyword = '';
        this.selectedCollectionId.set(null);
        this.wordKeyword = '';
        this.keyword = '';
        this.wordId = null;
        this.wordSetId = null;
        this.loading.set(false);
        this.wordsLoading.set(false);
        this.saving.set(false);
        this.conflict.set(false);
        this.newWord = '';
        this.newMeaning = '';
        this.newSetName = '';
        this.newSetDescription = '';
        this.error.set(null);
        if (authenticated) this.load(0);
      });
    });
  }

  private currentSession(allowConfirmation = false) {
    return (
      this.auth.isAuthenticated() &&
      this.auth.authRevision() === this.activeRevision &&
      (allowConfirmation || (!this.deleteSetTarget() && !this.deleteCollectionTarget()))
    );
  }

  requestRowCollectionDeletion(id: number) {
    if (!this.currentSession() || this.saving() || this.loading()) return;
    this.rememberEditorFocus();
    this.detailRead?.unsubscribe();
    this.saving.set(true);
    this.error.set(null);
    this.conflict.set(false);
    this.detailRead = this.api
      .collectionContent(id)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (current) => {
          if (!this.currentSession()) return;
          this.saving.set(false);
          this.collection.set(current);
          this.requestCollectionDeletion();
        },
        error: (error) => {
          if (this.currentSession()) {
            this.saving.set(false);
            this.fail(error);
          }
        },
      });
  }

  requestCollectionDeletion() {
    const current = this.collection();
    if (!this.currentSession() || !current || this.saving() || this.conflict()) return;
    this.read?.unsubscribe();
    this.detailRead?.unsubscribe();
    this.wordListRead?.unsubscribe();
    this.loading.set(false);
    this.wordsLoading.set(false);
    this.setsLoading.set(false);
    this.deleteCollectionTarget.set({
      id: current.id,
      version: current.draft.expectedVersion,
      name: current.draft.name,
    });
  }
  cancelCollectionDeletion() {
    if (this.currentSession(true) && !this.saving()) this.deleteCollectionTarget.set(null);
  }
  deleteEmptyCollection() {
    const target = this.deleteCollectionTarget();
    const current = this.collection();
    if (
      !this.currentSession(true) ||
      !target ||
      !current ||
      this.saving() ||
      this.conflict() ||
      current.id !== target.id ||
      current.draft.expectedVersion !== target.version
    )
      return;
    this.saving.set(true);
    this.error.set(null);
    this.write = this.api
      .deleteEmptyCollection(target.id, target.version)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          if (!this.currentSession(true)) return;
          this.deleteCollectionTarget.set(null);
          this.collection.set(null);
          this.wordSet.set(null);
          this.word.set(null);
          this.publication.set(null);
          this.workspaceCollection.set(null);
          this.selectedUnit.set(null);
          this.topicTarget.set(null);
          this.wordRows.set(null);
          this.setRows.set(null);
          this.setCollectionId.set(null);
          this.selectedCollectionId.set(null);
          this.setKeyword = '';
          this.wordKeyword = '';
          this.newSetName = '';
          this.newSetDescription = '';
          this.newWord = '';
          this.newMeaning = '';
          this.saving.set(false);
          this.load(0);
        },
        error: (error: HttpErrorResponse) => {
          if (!this.currentSession(true)) return;
          this.deleteCollectionTarget.set(null);
          this.saving.set(false);
          this.fail(error);
          if (error.status === 422) this.error.set('adminVocab.deleteEmptyCollectionRejected');
        },
      });
  }

  private resetWordImport() {
    this.importReadSequence++;
    this.importCsv.set('');
    this.importState.set(null);
    this.importAcknowledged.set(false);
    this.importError.set(null);
  }

  changeImportCsv(csv: string) {
    if (!this.currentSession() || this.saving() || this.conflict()) return;
    this.importReadSequence++;
    this.importCsv.set(csv);
    this.importState.set(null);
    this.importAcknowledged.set(false);
    this.importError.set(null);
  }

  async readImportFile(event: FileSelectEvent) {
    const source = this.wordSet();
    if (!this.currentSession() || !source || this.saving() || this.conflict()) return;
    this.resetWordImport();
    const sequence = this.importReadSequence;
    const revision = this.auth.authRevision();
    const file = event.files?.[0];
    const ownsRead = () =>
      !this.destroyRef.destroyed &&
      this.currentSession() &&
      this.auth.authRevision() === revision &&
      this.wordSet() === source &&
      this.importReadSequence === sequence &&
      !this.saving() &&
      !this.conflict();
    if (event.files?.length !== 1 || !file || !/\.csv$/i.test(file.name) || file.size > 262144) {
      this.importError.set('adminVocab.importFileInvalid');
      return;
    }
    try {
      const csv = await file.text();
      if (!ownsRead()) return;
      // Reuse the exact pasted-CSV contract; never silently truncate or auto-upload.
      parseWordImportCsv(csv);
      this.importCsv.set(csv);
    } catch {
      if (ownsRead()) this.importError.set('adminVocab.importFileInvalid');
    }
  }

  previewWordImport() {
    const source = this.wordSet();
    const csv = this.importCsv();
    if (!this.currentSession() || !source || this.saving() || this.conflict()) return;
    this.importState.set(null);
    this.importAcknowledged.set(false);
    this.importError.set(null);
    let rows: AdminWordImportDraft['rows'];
    try {
      rows = parseWordImportCsv(csv);
    } catch {
      this.importError.set('adminVocab.importInvalid');
      return;
    }
    this.saving.set(true);
    this.error.set(null);
    this.write = this.api
      .previewWordImport(source.id, {
        expectedCollectionVersion: source.draft.expectedCollectionVersion,
        rows,
        acknowledgeDuplicates: false,
      })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (value) => {
          if (!this.currentSession() || this.wordSet() !== source || this.importCsv() !== csv)
            return;
          this.saving.set(false);
          if (
            value.wordSetId !== source.id ||
            value.collectionId !== source.collectionId ||
            value.collectionVersion !== source.draft.expectedCollectionVersion
          ) {
            this.conflict.set(true);
            this.error.set('adminVocab.conflict');
            return;
          }
          this.importState.set({ source, csv, value });
        },
        error: (error) => {
          if (!this.currentSession() || this.wordSet() !== source) return;
          this.saving.set(false);
          this.fail(error);
        },
      });
  }

  commitWordImport() {
    const source = this.wordSet();
    const preview = this.importPreview();
    if (
      !this.currentSession() ||
      !source ||
      !preview ||
      this.saving() ||
      this.conflict() ||
      preview.collectionVersion !== source.draft.expectedCollectionVersion ||
      (this.importHasDuplicates() && !this.importAcknowledged())
    )
      return;
    const draft: AdminWordImportDraft = {
      expectedCollectionVersion: preview.collectionVersion,
      rows: preview.rows.map((item) => ({ word: item.row.word, meaning: item.row.meaning })),
      acknowledgeDuplicates: this.importAcknowledged(),
    };
    this.read?.unsubscribe();
    this.detailRead?.unsubscribe();
    this.wordListRead?.unsubscribe();
    this.groupRead?.unsubscribe();
    this.levelRead?.unsubscribe();
    this.groupReadSource.set(null);
    this.levelReadSource.set(null);
    this.loading.set(false);
    this.wordsLoading.set(false);
    this.setsLoading.set(false);
    this.saving.set(true);
    this.error.set(null);
    this.write = this.api
      .importWords(source.id, draft)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (saved) => {
          if (!this.currentSession() || this.wordSet() !== source) return;
          this.resetWordImport();
          this.wordSet.set(null);
          this.collection.set(null);
          this.wordRows.set(null);
          this.setRows.set(null);
          this.newWord = '';
          this.newMeaning = '';
          this.saving.set(false);
          this.load(0);
          this.browseWordSets(saved.collectionId);
          this.openWordSet(saved.wordSetId);
        },
        error: (error) => {
          if (!this.currentSession() || this.wordSet() !== source) return;
          this.importState.set(null);
          this.importAcknowledged.set(false);
          this.saving.set(false);
          this.fail(error);
        },
      });
  }

  loadWordSetGroup() {
    const source = this.wordSet();
    if (
      !this.currentSession() ||
      !source ||
      this.saving() ||
      this.conflict() ||
      this.groupLoading()
    )
      return;
    this.groupRead?.unsubscribe();
    this.groupState.set(null);
    this.groupReadSource.set(source);
    this.error.set(null);
    this.groupRead = this.api
      .wordSetGroup(source.id)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (value) => {
          if (!this.currentSession() || this.wordSet() !== source) return;
          this.groupReadSource.set(null);
          if (
            value.id !== source.id ||
            value.collectionId !== source.collectionId ||
            value.draft.expectedCollectionVersion !== source.draft.expectedCollectionVersion
          ) {
            this.conflict.set(true);
            this.error.set('adminVocab.conflict');
            return;
          }
          this.groupState.set({ source, value });
        },
        error: (error) => {
          if (!this.currentSession() || this.wordSet() !== source) return;
          this.groupReadSource.set(null);
          this.fail(error);
        },
      });
  }

  validExplicitGroup() {
    const draft = this.groupEditor()?.draft;
    const key = draft?.groupKey?.trim();
    const label = draft?.groupLabel?.trim();
    return Boolean(
      key &&
      key.length <= 80 &&
      label &&
      label.length <= 120 &&
      key !== 'missing' &&
      !key.startsWith('cefr:') &&
      !key.startsWith('topic:') &&
      (draft?.groupSortOrder == null ||
        (Number.isInteger(draft.groupSortOrder) &&
          draft.groupSortOrder >= -2147483648 &&
          draft.groupSortOrder <= 2147483647)),
    );
  }

  saveWordSetGroup(automatic = false) {
    const source = this.wordSet();
    const group = this.groupEditor();
    if (
      !this.currentSession() ||
      !source ||
      !group ||
      this.saving() ||
      this.conflict() ||
      this.groupLoading() ||
      group.draft.expectedCollectionVersion !== source.draft.expectedCollectionVersion ||
      (!automatic && !this.validExplicitGroup())
    )
      return;
    const draft: AdminWordSetGroup['draft'] = {
      expectedCollectionVersion: source.draft.expectedCollectionVersion,
      groupKey: automatic ? null : group.draft.groupKey!.trim(),
      groupLabel: automatic ? null : group.draft.groupLabel!.trim(),
      groupSortOrder: automatic ? null : (group.draft.groupSortOrder ?? null),
    };
    this.read?.unsubscribe();
    this.detailRead?.unsubscribe();
    this.wordListRead?.unsubscribe();
    this.groupRead?.unsubscribe();
    this.levelRead?.unsubscribe();
    this.levelReadSource.set(null);
    this.loading.set(false);
    this.wordsLoading.set(false);
    this.setsLoading.set(false);
    this.saving.set(true);
    this.error.set(null);
    this.write = this.api
      .saveWordSetGroup(source.id, draft)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (saved) => {
          if (!this.currentSession() || this.wordSet() !== source) return;
          this.groupState.set(null);
          this.wordSet.set(null);
          this.collection.set(null);
          this.wordRows.set(null);
          this.setRows.set(null);
          this.newWord = '';
          this.newMeaning = '';
          this.saving.set(false);
          this.load(0);
          this.browseWordSets(saved.collectionId);
          this.openWordSet(saved.id);
        },
        error: (error: HttpErrorResponse) => {
          if (!this.currentSession() || this.wordSet() !== source) return;
          this.saving.set(false);
          this.fail(error);
          if (error.status === 422) this.error.set('adminVocab.setGroupRejected');
        },
      });
  }

  loadWordSetLevel() {
    const source = this.wordSet();
    if (
      !this.currentSession() ||
      !source ||
      this.saving() ||
      this.conflict() ||
      this.levelLoading()
    )
      return;
    this.levelRead?.unsubscribe();
    this.levelState.set(null);
    this.levelReadSource.set(source);
    this.error.set(null);
    this.levelRead = this.api
      .wordSetLevel(source.id)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (value) => {
          if (!this.currentSession() || this.wordSet() !== source) return;
          this.levelReadSource.set(null);
          if (
            value.id !== source.id ||
            value.collectionId !== source.collectionId ||
            value.draft.expectedCollectionVersion !== source.draft.expectedCollectionVersion
          ) {
            this.conflict.set(true);
            this.error.set('adminVocab.conflict');
            return;
          }
          this.levelState.set({ source, value });
        },
        error: (error) => {
          if (!this.currentSession() || this.wordSet() !== source) return;
          this.levelReadSource.set(null);
          this.fail(error);
        },
      });
  }

  saveWordSetLevel() {
    const source = this.wordSet();
    const level = this.levelEditor();
    if (
      !this.currentSession() ||
      !source ||
      !level ||
      this.saving() ||
      this.conflict() ||
      this.levelLoading() ||
      level.draft.expectedCollectionVersion !== source.draft.expectedCollectionVersion ||
      (level.draft.cefrLevel !== null && !this.cefrLevels.includes(level.draft.cefrLevel))
    )
      return;
    this.read?.unsubscribe();
    this.detailRead?.unsubscribe();
    this.wordListRead?.unsubscribe();
    this.levelRead?.unsubscribe();
    this.loading.set(false);
    this.wordsLoading.set(false);
    this.setsLoading.set(false);
    this.saving.set(true);
    this.error.set(null);
    this.write = this.api
      .saveWordSetLevel(source.id, { ...level.draft })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (saved) => {
          if (!this.currentSession() || this.wordSet() !== source) return;
          this.levelState.set(null);
          this.wordSet.set(null);
          this.collection.set(null);
          this.wordRows.set(null);
          this.setRows.set(null);
          this.newWord = '';
          this.newMeaning = '';
          this.saving.set(false);
          this.load(0);
          this.browseWordSets(saved.collectionId);
          this.openWordSet(saved.id);
        },
        error: (error) => {
          if (!this.currentSession() || this.wordSet() !== source) return;
          this.saving.set(false);
          this.fail(error);
        },
      });
  }

  moveWordSet(direction: 'UP' | 'DOWN') {
    const current = this.wordSet();
    if (
      !this.currentSession() ||
      !current ||
      this.saving() ||
      this.conflict() ||
      (direction !== 'UP' && direction !== 'DOWN')
    )
      return;
    this.read?.unsubscribe();
    this.detailRead?.unsubscribe();
    this.wordListRead?.unsubscribe();
    this.loading.set(false);
    this.wordsLoading.set(false);
    this.setsLoading.set(false);
    this.saving.set(true);
    this.error.set(null);
    this.write = this.api
      .moveWordSet(current.id, current.draft.expectedCollectionVersion, direction)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (moved) => {
          if (!this.currentSession()) return;
          // Both the parent revision and the ordering are now stale. Do not swap local rows or invent metadata.
          this.wordSet.set(null);
          this.collection.set(null);
          this.wordRows.set(null);
          this.setRows.set(null);
          this.newWord = '';
          this.newMeaning = '';
          this.saving.set(false);
          this.load(0);
          this.browseWordSets(moved.collectionId);
          this.openWordSet(moved.id);
        },
        error: (error: HttpErrorResponse) => {
          if (!this.currentSession()) return;
          this.saving.set(false);
          this.fail(error);
          if (error.status === 422) this.error.set('adminVocab.moveSetRejected');
        },
      });
  }

  requestSetDeletion() {
    const current = this.wordSet();
    if (!this.currentSession() || !current || this.saving() || this.conflict()) return;
    this.read?.unsubscribe();
    this.detailRead?.unsubscribe();
    this.wordListRead?.unsubscribe();
    this.loading.set(false);
    this.wordsLoading.set(false);
    this.setsLoading.set(false);
    this.deleteSetTarget.set({
      id: current.id,
      collectionId: current.collectionId,
      version: current.draft.expectedCollectionVersion,
      name: current.draft.name,
    });
  }
  cancelSetDeletion() {
    if (this.currentSession(true) && !this.saving()) this.deleteSetTarget.set(null);
  }
  deleteEmptySet() {
    const target = this.deleteSetTarget();
    const current = this.wordSet();
    if (
      !this.currentSession(true) ||
      !target ||
      !current ||
      this.saving() ||
      this.conflict() ||
      current.id !== target.id ||
      current.collectionId !== target.collectionId ||
      current.draft.expectedCollectionVersion !== target.version
    )
      return;
    this.saving.set(true);
    this.error.set(null);
    this.write = this.api
      .deleteEmptyWordSet(target.id, target.version)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (deleted) => {
          if (!this.currentSession(true)) return;
          this.deleteSetTarget.set(null);
          this.wordSet.set(null);
          this.wordRows.set(null);
          this.setRows.set(null);
          this.newWord = '';
          this.newMeaning = '';
          this.saving.set(false);
          this.load(0);
          this.browseWordSets(deleted.collectionId);
        },
        error: (error: HttpErrorResponse) => {
          if (!this.currentSession(true)) return;
          this.deleteSetTarget.set(null);
          this.saving.set(false);
          this.fail(error);
          if (error.status === 422) this.error.set('adminVocab.deleteEmptySetRejected');
        },
      });
  }

  private clearCollectionCreation() {
    // Form state and object URLs are owned and reset by CollectionCreateDialog.
  }
  restoreEditorFocus() {
    const opener = this.editorOpener;
    if (opener?.isConnected) opener.focus({ preventScroll: true });
  }
  private rememberEditorFocus() {
    const active = this.document.activeElement;
    if (
      active instanceof HTMLElement &&
      active !== this.document.body &&
      !active.closest('[role="dialog"]')
    )
      this.editorOpener = active;
  }
  openCollectionCreation() {
    if (!this.currentSession() || this.saving()) return;
    this.rememberEditorFocus();
    this.detailRead?.unsubscribe();
    this.word.set(null);
    this.wordSet.set(null);
    this.collection.set(null);
    this.publication.set(null);
    this.clearCollectionCreation();
    this.creatingCollection.set(true);
    this.error.set(null);
    this.conflict.set(false);
  }
  closeCollectionCreation(visible: boolean) {
    if (!visible && !this.saving()) {
      this.creatingCollection.set(false);
      this.clearCollectionCreation();
    }
    // Closing/reopening must not remove the uncertain-create barrier.
  }
  resetCollectionCreation() {
    if (!this.currentSession() || this.saving() || !this.creatingCollection()) return;
    this.clearCollectionCreation();
    this.collectionCreateUncertain.set(false);
    this.error.set(null);
    this.conflict.set(false);
  }
  createCollection(request: CollectionCreationRequest) {
    if (
      !this.currentSession() ||
      !this.creatingCollection() ||
      this.saving() ||
      this.collectionCreateUncertain()
    )
      return;
    const { coverFile, published, ...draft } = request;
    if (
      !draft.name.trim() ||
      draft.name.length > 200 ||
      (draft.description?.length ?? 0) > 1000 ||
      (draft.thumbnailUrl?.length ?? 0) > 500
    )
      return;
    this.saving.set(true);
    this.error.set(null);
    let createStarted = false;
    let publishFailed = false;
    const cover = coverFile
      ? this.files.upload(coverFile, 'vocabulary/covers').pipe(
          switchMap((response) => {
            const url = safeMediaUrl(response.data?.url);
            if (!url || url.length > 500) throw new Error('Invalid uploaded cover URL');
            return of(url);
          }),
        )
      : of(draft.thumbnailUrl);
    this.write = cover
      .pipe(
        tap(() => {
          createStarted = true;
        }),
        switchMap((thumbnailUrl) => this.api.createCollection({ ...draft, thumbnailUrl })),
        switchMap((saved) =>
          published
            ? this.api.publication(saved.id).pipe(
                switchMap((current) => this.api.publish(current, true)),
                switchMap(() => of(saved)),
                catchError(() => {
                  publishFailed = true;
                  return of(saved);
                }),
              )
            : of(saved),
        ),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({
        next: () => {
          if (!this.currentSession()) return;
          this.saving.set(false);
          this.creatingCollection.set(false);
          this.collectionCreateUncertain.set(false);
          this.collection.set(null);
          this.load(0);
          if (publishFailed) this.error.set('adminVocab.collections.createdNotPublished');
        },
        error: (error: HttpErrorResponse) => {
          if (!this.currentSession()) return;
          this.saving.set(false);
          this.fail(error);
          if (!createStarted) this.error.set('adminVocab.collections.uploadFailed');
          this.collectionCreateUncertain.set(createStarted && this.conflict());
        },
      });
  }

  backToCatalog() {
    if (!this.currentSession() || this.saving()) return;
    this.wordListRead?.unsubscribe();
    this.detailRead?.unsubscribe();
    this.workspaceTab.set('content');
    this.workspaceCollection.set(null);
    this.selectedUnit.set(null);
    this.topicTarget.set(null);
    this.setCollectionId.set(null);
    this.selectedCollectionId.set(null);
    this.setRows.set(null);
    this.wordRows.set(null);
    this.setsLoading.set(false);
    this.wordsLoading.set(false);
    this.error.set(null);
    this.word.set(null);
    this.wordSet.set(null);
    this.collection.set(null);
    this.publication.set(null);
  }
  navigateTable(kind: 'catalog' | 'lessons' | 'words', page: number, focusPageSize = false): void {
    if (this.loading() || this.setsLoading() || this.wordsLoading() || this.saving()) return;
    this.paginationFocusPageSize = focusPageSize;
    this.paginationTarget = this.document.querySelector<HTMLElement>('[data-admin-results]');
    if (kind === 'catalog') this.load(page);
    else if (kind === 'lessons' && this.setCollectionId() !== null)
      this.browseWordSets(this.setCollectionId()!, page);
    else if (kind === 'words') this.reloadWords(page);
  }

  resizeTable(kind: 'catalog' | 'lessons' | 'words', size: number): void {
    if (
      ![10, 20, 50].includes(size) ||
      this.loading() ||
      this.setsLoading() ||
      this.wordsLoading() ||
      this.saving()
    )
      return;
    if (kind === 'catalog') this.catalogSize.set(size);
    else if (kind === 'lessons') this.lessonSize.set(size);
    else this.wordSize.set(size);
    this.navigateTable(kind, 0, true);
  }

  private finishPagination(): void {
    const previousTarget = this.paginationTarget;
    const focusPageSize = this.paginationFocusPageSize;
    this.paginationTarget = null;
    if (!previousTarget) return;
    afterNextRender(
      () => {
        if (!this.currentSession()) return;
        // Loading can recreate the results view; resolve its current element.
        const target = previousTarget.isConnected
          ? previousTarget
          : this.document.querySelector<HTMLElement>('[data-admin-results]');
        if (!target) return;
        const viewport = target.closest<HTMLElement>('.admin-shell-content');
        if (!viewport) return;
        if (!focusPageSize) {
          const top =
            viewport.scrollTop +
            target.getBoundingClientRect().top -
            viewport.getBoundingClientRect().top -
            16;
          viewport.scrollTo({ top: Math.max(0, top), behavior: 'instant' });
        }
        // Restore focus to a real pagination control, not the whole results
        // container (which otherwise receives the browser's black outline).
        target
          .querySelector<HTMLElement>(
            focusPageSize
              ? 'app-admin-pagination [role="combobox"]'
              : 'app-admin-pagination [aria-current="page"]',
          )
          ?.focus({ preventScroll: true });
      },
      { injector: this.injector },
    );
  }

  private selectWorkspace(collectionId: number) {
    if (this.workspaceCollection()?.id === collectionId) return;
    const row = this.catalog()?.items.find((row) => row.id === collectionId);
    this.workspaceCollection.set({
      id: collectionId,
      name: row?.name ?? this.collection()?.draft.name ?? String(collectionId),
    });
    this.topicTarget.set(null);
  }
  browseUnitWords(collectionId: number, unit: { id: number; name: string }, page = 0) {
    if (!this.currentSession() || this.saving() || !Number.isSafeInteger(unit.id) || unit.id < 1)
      return;
    if (this.selectedUnit()?.id !== unit.id) {
      this.wordKeyword = '';
      this.wordRows.set(null);
    }
    this.workspaceTab.set('content');
    this.selectWorkspace(collectionId);
    this.selectedUnit.set(unit);
    this.wordListRead?.unsubscribe();
    this.detailRead?.unsubscribe();
    this.setCollectionId.set(null);
    this.setRows.set(null);
    this.setsLoading.set(false);
    this.selectedCollectionId.set(collectionId);
    this.wordsLoading.set(true);
    this.word.set(null);
    this.wordSet.set(null);
    this.collection.set(null);
    this.publication.set(null);
    this.error.set(null);
    this.conflict.set(false);
    const safePage = Number.isSafeInteger(page) && page >= 0 ? page : 0;
    this.wordListRead = this.api
      .wordSetWords(unit.id, this.wordKeyword, safePage, this.wordSize())
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (data) => {
          if (!this.currentSession()) return;
          this.wordRows.set(data);
          this.wordsLoading.set(false);
          this.finishPagination();
        },
        error: (error) => {
          if (!this.currentSession()) return;
          this.wordsLoading.set(false);
          this.paginationTarget = null;
          this.fail(error);
        },
      });
  }
  reloadWords(page: number) {
    const parent = this.selectedCollectionId();
    const unit = this.selectedUnit();
    if (parent === null) return;
    if (unit) this.browseUnitWords(parent, unit, page);
    else this.browseWords(parent, page);
  }
  browseWordSets(collectionId: number, page = 0) {
    this.workspaceTab.set('content');
    if (
      !this.currentSession() ||
      this.saving() ||
      !Number.isSafeInteger(collectionId) ||
      collectionId < 1
    )
      return;
    this.selectWorkspace(collectionId);
    this.selectedUnit.set(null);
    if (this.setCollectionId() !== collectionId) {
      this.setKeyword = '';
      this.setRows.set(null);
    }
    this.wordListRead?.unsubscribe();
    this.detailRead?.unsubscribe();
    this.selectedCollectionId.set(null);
    this.wordRows.set(null);
    this.wordsLoading.set(false);
    this.wordKeyword = '';
    this.setCollectionId.set(collectionId);
    this.setsLoading.set(true);
    this.word.set(null);
    this.publication.set(null);
    this.collection.set(null);
    this.wordSet.set(null);
    this.newWord = '';
    this.newMeaning = '';
    this.newSetName = '';
    this.newSetDescription = '';
    this.error.set(null);
    this.conflict.set(false);
    const safePage = Number.isSafeInteger(page) && page >= 0 ? page : 0;
    this.wordListRead = this.api
      .wordSets(collectionId, this.setKeyword, safePage, this.lessonSize())
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (data) => {
          if (!this.currentSession()) return;
          this.setRows.set(data);
          this.setsLoading.set(false);
          this.finishPagination();
        },
        error: (error) => {
          if (!this.currentSession()) return;
          this.setsLoading.set(false);
          this.paginationTarget = null;
          this.fail(error);
        },
      });
  }

  browseWords(collectionId: number, page = 0) {
    this.workspaceTab.set('content');
    if (
      !this.currentSession() ||
      this.saving() ||
      !Number.isSafeInteger(collectionId) ||
      collectionId < 1
    )
      return;
    if (this.selectedCollectionId() !== collectionId || this.selectedUnit()) {
      this.wordKeyword = '';
      this.wordRows.set(null);
    }
    this.selectWorkspace(collectionId);
    this.selectedUnit.set(null);
    this.setCollectionId.set(null);
    this.setRows.set(null);
    this.setsLoading.set(false);
    this.setKeyword = '';
    this.wordListRead?.unsubscribe();
    this.detailRead?.unsubscribe();
    this.selectedCollectionId.set(collectionId);
    this.word.set(null);
    this.publication.set(null);
    this.collection.set(null);
    this.wordSet.set(null);
    this.wordsLoading.set(true);
    this.error.set(null);
    this.conflict.set(false);
    const safePage = Number.isSafeInteger(page) && page >= 0 ? page : 0;
    this.wordListRead = this.api
      .words(collectionId, this.wordKeyword, safePage, this.wordSize())
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (data) => {
          if (!this.currentSession()) return;
          this.wordRows.set(data);
          this.wordsLoading.set(false);
          this.finishPagination();
        },
        error: (error) => {
          if (!this.currentSession()) return;
          this.wordsLoading.set(false);
          this.paginationTarget = null;
          this.fail(error);
        },
      });
  }

  keywordFilterChips(keyword: string): AdminActiveFilterChip[] {
    return keyword.trim()
      ? [
          {
            id: 'keyword',
            label: this.transloco.translate('admin.common.search'),
            valueLabel: keyword.trim(),
          },
        ]
      : [];
  }

  resetSearch(scope: 'catalog' | 'lessons' | 'words'): void {
    if (this.saving()) return;
    if (scope === 'catalog') {
      if (this.loading()) return;
      this.keyword = '';
      this.load(0);
    } else if (scope === 'lessons') {
      if (this.setsLoading() || this.setCollectionId() === null) return;
      this.setKeyword = '';
      this.browseWordSets(this.setCollectionId()!, 0);
    } else {
      if (this.wordsLoading()) return;
      this.wordKeyword = '';
      this.reloadWords(0);
    }
  }

  load(page: number) {
    if (!this.currentSession() || this.saving()) return;
    this.read?.unsubscribe();
    this.loading.set(true);
    this.error.set(null);
    const safePage = Number.isSafeInteger(page) && page >= 0 ? page : 0;
    this.read = this.api
      .collections(this.keyword, safePage, this.catalogSize())
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (data) => {
          if (!this.currentSession()) return;
          this.catalog.set(data);
          this.loading.set(false);
          this.finishPagination();
        },
        error: (error) => {
          if (!this.currentSession()) return;
          this.loading.set(false);
          this.paginationTarget = null;
          this.fail(error);
        },
      });
  }
  openWord(id = this.wordId) {
    if (!this.currentSession() || this.saving() || this.opening() || !id || !Number.isSafeInteger(id) || id < 1)
      return;
    this.rememberEditorFocus();
    this.detailRead?.unsubscribe();
    this.error.set(null);
    this.conflict.set(false);
    this.word.set(null);
    this.publication.set(null);
    this.collection.set(null);
    this.wordSet.set(null);
    this.opening.set(`word-${id}`);
    this.detailRead = this.api
      .word(id)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (value) => {
          this.opening.set(null);
          if (this.currentSession()) this.word.set(value);
        },
        error: (error) => {
          this.opening.set(null);
          if (this.currentSession()) this.fail(error);
        },
      });
  }
  inspectPublication(id: number) {
    if (!this.currentSession() || this.saving()) return;
    this.rememberEditorFocus();
    this.detailRead?.unsubscribe();
    this.error.set(null);
    this.conflict.set(false);
    this.publication.set(null);
    this.word.set(null);
    this.collection.set(null);
    this.wordSet.set(null);
    this.detailRead = this.api
      .publication(id)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (value) => {
          if (this.currentSession()) this.publication.set(value);
        },
        error: (error) => {
          if (this.currentSession()) this.fail(error);
        },
      });
  }
  openCollection(id: number, createSet = false) {
    if (!this.currentSession() || this.saving() || this.opening() || !Number.isSafeInteger(id) || id < 1) return;
    this.creatingSet.set(createSet);
    this.rememberEditorFocus();
    this.detailRead?.unsubscribe();
    this.error.set(null);
    this.conflict.set(false);
    this.word.set(null);
    this.publication.set(null);
    this.collection.set(null);
    this.wordSet.set(null);
    this.newSetName = '';
    this.newSetDescription = '';
    this.opening.set(`col-${id}`);
    this.detailRead = this.api
      .collectionContent(id)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (value) => {
          this.opening.set(null);
          if (this.currentSession()) this.collection.set(value);
        },
        error: (error) => {
          this.opening.set(null);
          if (this.currentSession()) this.fail(error);
        },
      });
  }
  openWordSet(
    id = this.wordSetId,
    panel: 'details' | 'words' | 'import' | 'organization' = 'details',
  ) {
    if (!this.currentSession() || this.saving() || this.opening() || !id || !Number.isSafeInteger(id) || id < 1)
      return;
    this.editorPanel.set(panel);
    this.rememberEditorFocus();
    this.detailRead?.unsubscribe();
    this.error.set(null);
    this.conflict.set(false);
    this.word.set(null);
    this.publication.set(null);
    this.collection.set(null);
    this.wordSet.set(null);
    this.newWord = '';
    this.newMeaning = '';
    this.opening.set(`set-${id}`);
    this.detailRead = this.api
      .wordSetContent(id)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (value) => {
          this.opening.set(null);
          if (this.currentSession()) this.wordSet.set(value);
        },
        error: (error) => {
          this.opening.set(null);
          if (this.currentSession()) this.fail(error);
        },
      });
  }
  saveWordSet() {
    const current = this.wordSet();
    if (
      !this.currentSession() ||
      !current ||
      this.saving() ||
      this.conflict() ||
      !current.draft.name.trim()
    )
      return;
    this.saving.set(true);
    this.error.set(null);
    this.write = this.api
      .saveWordSet(current)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (saved) => {
          if (!this.currentSession()) return;
          this.wordSet.set(saved);
          this.saving.set(false);
          if (this.selectedUnit()?.id === saved.id)
            this.selectedUnit.set({ id: saved.id, name: saved.draft.name });
          this.setRows.update((page) =>
            page && this.setCollectionId() === saved.collectionId
              ? {
                  ...page,
                  items: page.items.map((row) =>
                    row.id === saved.id
                      ? { ...row, name: saved.draft.name, description: saved.draft.description }
                      : row,
                  ),
                }
              : page,
          );
          this.wordRows.update((page) =>
            page && this.selectedCollectionId() === saved.collectionId
              ? {
                  ...page,
                  items: page.items.map((row) =>
                    row.wordSetId === saved.id ? { ...row, wordSetName: saved.draft.name } : row,
                  ),
                }
              : page,
          );
        },
        error: (error) => {
          if (!this.currentSession()) return;
          this.saving.set(false);
          this.fail(error);
        },
      });
  }
  createWord() {
    const current = this.wordSet();
    if (!this.currentSession() || !current || this.saving() || this.conflict()) return;
    const word = this.newWord.trim();
    const meaning = this.newMeaning.trim();
    if (!word || !meaning || word.length > 100 || meaning.length > 255) return;
    this.saving.set(true);
    this.error.set(null);
    this.write = this.api
      .createWord(current.id, {
        expectedCollectionVersion: current.draft.expectedCollectionVersion,
        word,
        meaning,
      })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (saved) => {
          if (!this.currentSession()) return;
          // The parent revision is now stale. Use the returned word, not a locally invented row/count.
          this.wordSet.set(null);
          this.wordRows.set(null);
          this.word.set(saved);
          this.newWord = '';
          this.newMeaning = '';
          this.saving.set(false);
          this.load(0);
        },
        error: (error) => {
          if (!this.currentSession()) return;
          this.saving.set(false);
          this.fail(error);
        },
      });
  }
  closeWordSet(visible: boolean) {
    if (!visible && !this.saving() && !this.deleteSetTarget()) {
      this.wordSet.set(null);
      this.newWord = '';
      this.newMeaning = '';
    }
  }
  saveCollection() {
    const current = this.collection();
    if (
      !this.currentSession() ||
      !current ||
      this.saving() ||
      this.conflict() ||
      !current.draft.name.trim()
    )
      return;
    this.saving.set(true);
    this.error.set(null);
    this.write = this.api
      .saveCollection(current)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (saved) => {
          if (!this.currentSession()) return;
          this.collection.set(saved);
          this.saving.set(false);
          if (this.workspaceCollection()?.id === saved.id)
            this.workspaceCollection.set({ id: saved.id, name: saved.draft.name });
          this.catalog.update((page) =>
            page
              ? {
                  ...page,
                  items: page.items.map((row) =>
                    row.id === saved.id
                      ? {
                          ...row,
                          name: saved.draft.name,
                          description: saved.draft.description,
                          thumbnailUrl: saved.draft.thumbnailUrl,
                          level: saved.draft.level,
                        }
                      : row,
                  ),
                }
              : null,
          );
        },
        error: (error) => {
          if (!this.currentSession()) return;
          this.saving.set(false);
          this.fail(error);
        },
      });
  }
  createWordSet() {
    const current = this.collection();
    if (!this.currentSession() || !current || this.saving() || this.conflict()) return;
    const name = this.newSetName.trim();
    const description = this.newSetDescription.trim();
    if (!name || name.length > 200 || description.length > 500) return;
    this.saving.set(true);
    this.error.set(null);
    this.write = this.api
      .createWordSet(current.id, {
        expectedCollectionVersion: current.draft.expectedVersion,
        name,
        description: description || null,
      })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (saved) => {
          if (!this.currentSession()) return;
          // The returned set includes the new parent version; never reuse the stale collection draft.
          this.collection.set(null);
          this.wordSet.set(saved);
          this.wordRows.set(null);
          this.setRows.set(null);
          this.newSetName = '';
          this.newSetDescription = '';
          this.newWord = '';
          this.newMeaning = '';
          this.saving.set(false);
          this.load(0);
        },
        error: (error) => {
          if (!this.currentSession()) return;
          this.saving.set(false);
          this.fail(error);
        },
      });
  }
  closeCollection(visible: boolean) {
    if (!visible && !this.saving() && !this.deleteCollectionTarget()) {
      this.collection.set(null);
      this.newSetName = '';
      this.newSetDescription = '';
    }
  }
  saveWord() {
    const current = this.word();
    if (!this.currentSession() || !current || this.saving() || this.conflict()) return;
    this.saving.set(true);
    this.error.set(null);
    this.write = this.api
      .saveWord(current)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (saved) => {
          if (!this.currentSession()) return;
          this.word.set(saved);
          this.saving.set(false);
          this.wordRows.update((page) =>
            page
              ? {
                  ...page,
                  items: page.items.map((row) =>
                    row.id === saved.id
                      ? {
                          ...row,
                          word: saved.draft.word,
                          meaning: saved.draft.meaning,
                          contentVersion: saved.draft.expectedVersion,
                        }
                      : row,
                  ),
                }
              : null,
          );
        },
        error: (error) => {
          if (!this.currentSession()) return;
          this.saving.set(false);
          this.fail(error);
        },
      });
  }
  changePublication() {
    const current = this.publication();
    if (!this.currentSession() || !current || this.saving() || this.conflict()) return;
    this.saving.set(true);
    this.error.set(null);
    this.write = this.api
      .publish(current, !current.published)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (saved) => {
          if (!this.currentSession()) return;
          this.publication.set(saved);
          this.saving.set(false);
          this.catalog.update((page) =>
            page
              ? {
                  ...page,
                  items: page.items.map((row) =>
                    row.id === saved.id ? { ...row, isPublished: saved.published } : row,
                  ),
                }
              : null,
          );
        },
        error: (error) => {
          if (!this.currentSession()) return;
          this.saving.set(false);
          this.fail(error);
        },
      });
  }
  onEditorEscape(event: Event): void {
    if (event.defaultPrevented || this.saving() || !this.currentSession()) return;
    if (
      !this.word() &&
      !this.collection() &&
      !this.wordSet() &&
      !this.publication() &&
      !this.creatingCollection()
    )
      return;
    this.closeCollectionCreation(false);
    this.closeWord(false);
    this.closeCollection(false);
    this.closeWordSet(false);
    this.closePublication(false);
    event.preventDefault();
  }
  closeWord(visible: boolean) {
    if (!visible && !this.saving()) this.word.set(null);
  }
  closePublication(visible: boolean) {
    if (!visible && !this.saving()) this.publication.set(null);
  }
  private fail(error: HttpErrorResponse) {
    // A lost/5xx write response may have committed. Reload the authoritative version; never retry blindly.
    this.conflict.set(
      error.status === 409 ||
        error.status === 408 ||
        error.status === 0 ||
        (error.status >= 500 && error.headers?.get('X-Domain-Code') !== 'WRITES_DISABLED'),
    );
    this.error.set(
      error.status === 409
        ? 'adminVocab.conflict'
        : error.status === 403 || error.status === 401
          ? 'adminVocab.forbidden'
          : error.headers?.get('X-Domain-Code') === 'WRITES_DISABLED'
            ? 'adminVocab.disabled'
            : 'adminVocab.error',
    );
  }
}
