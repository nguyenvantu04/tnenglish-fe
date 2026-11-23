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
import { ActivatedRoute, Router } from '@angular/router';
import { PageNavigation } from '../../../../shared/navigation/page-navigation';
import { HttpErrorResponse } from '@angular/common/http';
import { TranslocoDirective } from '@jsverse/transloco';
import { ButtonModule } from 'primeng/button';
import { BreadcrumbModule } from 'primeng/breadcrumb';
import { MenuItem } from 'primeng/api';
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
  AdminWordDraft,
  AdminWordRow,
  AdminWordImportDraft,
  AdminWordImportPreview,
  AdminWordSetContent,
  AdminWordSetGroup,
  AdminWordSetLevel,
  AdminWordSetRow,
} from '../../services/admin-vocabulary.api';
import { Subscription, catchError, forkJoin, of, switchMap, tap } from 'rxjs';
import { FileUploadService } from '../../../../core/services/file-upload.service';
import { safeMediaUrl } from '../../../vocab-next/audio/media-url';
import {
  NgSelectComponent,
  NgLabelTemplateDirective,
  NgOptionTemplateDirective,
} from '@ng-select/ng-select';
import { DropdownDefaultsDirective } from '../../../../shared/directives/dropdown-defaults';
import { CollectionLibrary } from './collection-library';
import { VocabularyRowActions } from './vocabulary-row-actions';
import { CollectionCreateDialog, CollectionCreationRequest } from './collection-create-dialog';
import { AdminConfirmDialogComponent } from '../../components/admin-confirm-dialog/admin-confirm-dialog';
import { AdminTopicAssignment } from '../../components/admin-topic-assignment/admin-topic-assignment';
import {
  AdminActiveFilterChip,
  AdminSearchFiltersComponent,
} from '../../components/admin-search-filters/admin-search-filters';

import { FileUploadComponent } from '../../../../shared/components/file-upload/file-upload.component';
import { groupWordSets, showGroupChrome } from '../../../vocab-next/catalog/group-word-sets';

@Component({
  selector: 'app-admin-vocabulary-page',
  providers: [PageNavigation],
  standalone: true,
  imports: [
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
    NgLabelTemplateDirective,
    NgOptionTemplateDirective,
    DropdownDefaultsDirective,
    CollectionLibrary,
    VocabularyRowActions,
    CollectionCreateDialog,
    FileUploadComponent,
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
                selectedUnit()
                  ? 'adminVocab.workspace.lessonNote'
                  : workspaceCollection()
                    ? 'adminVocab.workspace.collectionNote'
                    : 'adminVocab.workspace.libraryNote'
              )
            }}
          </p>
        </div>
        <div class="flex w-full flex-wrap items-start gap-3 sm:w-auto">
          @if (selectedUnit(); as unit) {
            <button
              pButton
              type="button"
              severity="secondary"
              [outlined]="true"
              size="small"
              [disabled]="saving() || opening() !== null"
              (click)="openWordSet(unit.id)"
            >
              <app-stroke-icon name="pen" iconClass="h-4 w-4" />{{ t('adminVocab.editWordSet') }}
            </button>
          } @else if (workspaceCollection(); as parent) {
            <button
              pButton
              type="button"
              severity="secondary"
              [outlined]="true"
              size="small"
              [disabled]="saving() || mediaBusy()"
              (click)="topicTarget.set(topicTarget()?.id === parent.id ? null : parent)"
            >
              <app-stroke-icon name="bookmark" iconClass="h-4 w-4" />{{
                t('adminVocab.workspace.topics')
              }}
            </button>
            <button
              pButton
              type="button"
              severity="secondary"
              [outlined]="true"
              size="small"
              [disabled]="saving() || opening() !== null"
              [loading]="opening() === 'col-' + parent.id"
              (click)="openCollection(parent.id)"
            >
              <app-stroke-icon name="pen" iconClass="h-4 w-4" />{{ t('adminVocab.editCollection') }}
            </button>
          } @else {
            <button
              pButton
              type="button"
              data-admin-new-collection
              [disabled]="saving() || mediaBusy()"
              (click)="openCollectionCreation()"
            >
              <app-stroke-icon name="plus" />{{ t('adminVocab.createCollection') }}
            </button>
          }
        </div>
      </header>
      @if (success() && !word() && !wordSet() && !collection() && !publication()) {
        <p class="banner-success" role="status">{{ t(success()!) }}</p>
      }
      @if (
        error() && !word() && !wordSet() && !collection() && !publication() && !creatingCollection()
      ) {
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
            <app-admin-search-filters
              toolbarSearch
              class="w-full"
              [compact]="true"
              [searchLabel]="t('adminVocab.search')"
              [searchPlaceholder]="t('adminVocab.search')"
              [(keyword)]="keyword"
              [searchDisabled]="loading() || saving()"
              [searchMaxLength]="255"
              (search)="load(0)"
            >
              <button
                type="button"
                (click)="load(0)"
                [disabled]="loading() || saving()"
                class="inline-flex min-h-10 items-center gap-2 rounded-xl bg-[var(--color-brand-500)] px-4 text-sm font-semibold text-white hover:bg-[var(--color-brand-600)] transition-colors disabled:cursor-not-allowed disabled:opacity-50"
              >
                <app-stroke-icon name="search" iconClass="h-4 w-4" />
                {{ t('admin.common.search') }}
              </button>
            </app-admin-search-filters>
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
      @if (setCollectionId() !== null && !selectedUnit()) {
        <section
          data-admin-results
          data-admin-set-list
          class="flex flex-col space-y-4"
          [attr.aria-label]="t('adminVocab.browseWordSets')"
        >
          <div class="flex flex-wrap items-center justify-between gap-2">
            <h2 class="font-display text-lg font-semibold">
              {{ t('adminVocab.workspace.lessons') }}
            </h2>
            <button
              pButton
              type="button"
              size="small"
              [disabled]="saving() || mediaBusy()"
              (click)="openCollection(setCollectionId()!, true)"
            >
              {{ t('adminVocab.createWordSet') }}
            </button>
          </div>

          <app-admin-search-filters
            [compact]="true"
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
              class="inline-flex min-h-10 items-center gap-2 rounded-xl bg-[var(--color-brand-500)] px-4 text-sm font-semibold text-white hover:bg-[var(--color-brand-600)] transition-colors disabled:cursor-not-allowed disabled:opacity-50"
            >
              <app-stroke-icon name="search" iconClass="h-4 w-4" />
              {{ t('admin.common.search') }}
            </button>
          </app-admin-search-filters>
          <div class="divide-y divide-[var(--hairline)] sm:hidden" [attr.aria-busy]="setsLoading()">
            @if (setsLoading() && !setRows()) {
              <p class="py-4 text-sm" role="status">{{ t('adminTopics.loading') }}</p>
            } @else {
              @if (hasLessonGroups()) {
                @for (group of lessonGroups(); track group.key) {
                  <div class="py-3">
                    <div class="mb-2 flex items-center justify-between">
                      <p class="font-display text-sm font-semibold text-[var(--color-brand-600)]">
                        {{ group.label }}
                      </p>
                      <span class="rounded-full bg-[var(--color-surface-muted)] px-2 py-0.5 text-xs font-semibold tabular-nums text-[var(--color-on-surface-muted)]">
                        {{ group.items.length }} {{ t('adminVocab.workspace.lessons') }}
                      </span>
                    </div>
                    @for (row of group.items; track row.id) {
                      <p-card styleClass="my-2"
                        ><h3 class="break-words font-semibold">{{ row.name }}</h3>
                        <p class="break-words text-sm text-[var(--color-on-surface-muted)]">
                          {{ row.description }}
                        </p>
                        <div class="mt-3 flex justify-end">
                          <app-vocabulary-row-actions
                            [actions]="lessonActions(row)"
                            [label]="t('adminVocab.workspace.rowActions', { name: row.name })"
                            [disabled]="saving() || opening() !== null"
                          />
                        </div>
                      </p-card>
                    }
                  </div>
                }
              } @else {
                @for (row of setRows()?.items ?? []; track row.id) {
                  <p-card styleClass="my-3"
                    ><h3 class="break-words font-semibold">{{ row.name }}</h3>
                    <p class="break-words text-sm text-[var(--color-on-surface-muted)]">
                      {{ row.description }}
                    </p>
                    <div class="mt-3 flex justify-end">
                      <app-vocabulary-row-actions
                        [actions]="lessonActions(row)"
                        [label]="t('adminVocab.workspace.rowActions', { name: row.name })"
                        [disabled]="saving() || opening() !== null"
                      />
                    </div>
                  </p-card>
                } @empty {
                  <p class="py-4 text-sm">{{ t('adminVocab.noWordSets') }}</p>
                }
              }
            }
          </div>
          @if (hasLessonGroups()) {
            <div class="hidden space-y-6 sm:block">
              @for (group of lessonGroups(); track group.key) {
                <div class="space-y-3">
                  <div class="flex items-center justify-between border-b border-[var(--hairline)] pb-2 pt-1">
                    <div class="flex items-center gap-2">
                      <span class="inline-flex h-6 w-6 items-center justify-center rounded-lg bg-[var(--color-brand-50)] text-[var(--color-brand-600)]">
                        <app-stroke-icon name="book" iconClass="h-3.5 w-3.5" />
                      </span>
                      <h3 class="font-display text-base font-semibold text-[var(--color-on-surface)]">
                        {{ group.label }}
                      </h3>
                    </div>
                    <span class="rounded-full bg-[var(--color-surface-muted)] px-2.5 py-0.5 text-xs font-semibold tabular-nums text-[var(--color-on-surface-muted)]">
                      {{ group.items.length }} {{ t('adminVocab.workspace.lessons') }}
                    </span>
                  </div>
                  <p-table
                    class="block overflow-hidden rounded-2xl border border-[var(--hairline)] bg-[var(--color-surface-bright)]"
                    [value]="group.items"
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
                        <td class="font-medium">
                          <button
                            type="button"
                            class="text-left font-semibold hover:text-[var(--color-brand-600)]"
                            [disabled]="saving() || mediaBusy()"
                            (click)="browseUnitWords(setCollectionId()!, row)"
                          >
                            {{ row.name }}
                          </button>
                        </td>
                        <td>
                          <p class="max-w-md text-sm text-[var(--color-on-surface-muted)]">
                            {{ row.description }}
                          </p>
                        </td>
                        <td>
                          <app-vocabulary-row-actions
                            [actions]="lessonActions(row)"
                            [label]="t('adminVocab.workspace.rowActions', { name: row.name })"
                            [disabled]="saving() || opening() !== null"
                          />
                        </td></tr
                    ></ng-template>
                  </p-table>
                </div>
              }
            </div>
          } @else {
            <p-table
              class="hidden overflow-hidden rounded-2xl border border-[var(--hairline)] bg-[var(--color-surface-bright)] sm:block"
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
                  <td class="font-medium">
                    <button
                      type="button"
                      class="text-left font-semibold hover:text-[var(--color-brand-600)]"
                      [disabled]="saving() || mediaBusy()"
                      (click)="browseUnitWords(setCollectionId()!, row)"
                    >
                      {{ row.name }}
                    </button>
                  </td>
                  <td>
                    <p class="max-w-md text-sm text-[var(--color-on-surface-muted)]">
                      {{ row.description }}
                    </p>
                  </td>
                  <td>
                    <app-vocabulary-row-actions
                      [actions]="lessonActions(row)"
                      [label]="t('adminVocab.workspace.rowActions', { name: row.name })"
                      [disabled]="saving() || opening() !== null"
                    />
                  </td></tr
              ></ng-template>
              <ng-template #emptymessage
                ><tr>
                  <td colspan="3">{{ t('adminVocab.noWordSets') }}</td>
                </tr></ng-template
              >
            </p-table>
          }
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
      @if (selectedCollectionId() !== null && selectedUnit()) {
        <section
          data-admin-results
          class="flex flex-col space-y-4"
          [attr.aria-label]="t('adminVocab.browseWords')"
        >
          <div class="flex flex-wrap items-center justify-between gap-2">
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
                  [disabled]="saving() || mediaBusy()"
                  (click)="openWordSet(unit.id, 'import')"
                >
                  {{ t('adminVocab.importWords') }}
                </button>
                <button
                  pButton
                  type="button"
                  size="small"
                  [disabled]="saving() || mediaBusy()"
                  (click)="openWordSet(unit.id, 'words')"
                >
                  <app-stroke-icon name="plus" />{{ t('adminVocab.createWord') }}
                </button>
              </div>
            }
          </div>
          <app-admin-search-filters
            [compact]="true"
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
              class="inline-flex min-h-10 items-center gap-2 rounded-xl bg-[var(--color-brand-500)] px-4 text-sm font-semibold text-white hover:bg-[var(--color-brand-600)] transition-colors disabled:cursor-not-allowed disabled:opacity-50"
            >
              <app-stroke-icon name="search" iconClass="h-4 w-4" />
              {{ t('admin.common.search') }}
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
                  <div class="mt-3 flex justify-end">
                    <app-vocabulary-row-actions
                      [actions]="wordActions(row)"
                      [label]="t('adminVocab.workspace.rowActions', { name: row.word })"
                      [disabled]="saving() || opening() !== null"
                    />
                  </div>
                </p-card>
              } @empty {
                <p class="py-4 text-sm">{{ t('adminVocab.noWords') }}</p>
              }
            }
          </div>
          <p-table
            class="hidden overflow-hidden rounded-2xl border border-[var(--hairline)] bg-[var(--color-surface-bright)] sm:block"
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
                <td>
                  <button
                    type="button"
                    class="text-left font-semibold hover:text-[var(--color-brand-600)]"
                    [disabled]="saving() || opening() !== null"
                    (click)="openWord(row.id)"
                  >
                    {{ row.word }}
                  </button>
                </td>
                <td>{{ row.meaning }}</td>
                <td class="text-sm text-[var(--color-on-surface-muted)]">{{ row.wordSetName }}</td>
                <td>
                  <app-vocabulary-row-actions
                    [actions]="wordActions(row)"
                    [label]="t('adminVocab.workspace.rowActions', { name: row.word })"
                    [disabled]="saving() || opening() !== null"
                  />
                </td></tr
            ></ng-template>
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
        [header]="
          t(
            editorPanel() === 'words'
              ? 'adminVocab.createWord'
              : editorPanel() === 'import'
                ? 'adminVocab.importWords'
                : 'adminVocab.editWordSet'
          )
        "
        [closable]="!saving() && !mediaBusy()"
        [closeOnEscape]="false"
        [draggable]="false"
        [resizable]="false"
        [style]="{ width: '36rem', maxWidth: 'calc(100vw - 2rem)' }"
      >
        @if (wordSet(); as current) {
          @if (success()) {
            <p class="banner-success mb-4" role="status">{{ t(success()!) }}</p>
          }
          @if (error() && editorPanel() !== 'details') {
            <p class="banner-error mb-4" role="alert">{{ t(error()!) }}</p>
          }
          <p-tabs
            [value]="editorPanel()"
            [scrollable]="true"
            (valueChange)="changeEditorPanel($event)"
          >
            <p class="mb-4 text-sm font-medium text-[var(--color-on-surface-muted)]">
              {{ current.draft.name }}
            </p>
            <p-tablist
              [hidden]="editorPanel() === 'words' || editorPanel() === 'import'"
              [attr.aria-label]="t('adminVocab.editWordSet')"
            >
              @for (panel of editorPanels; track panel.key) {
                <p-tab
                  [value]="panel.key"
                  [disabled]="saving() || mediaBusy()"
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
                    {{ t('adminVocab.wordSetNotice') }} {{ t('admin.common.requiredHint') }}
                  </p>
                  <label class="grid gap-2" for="admin-word-set-name"
                    ><span
                      >{{ t('adminVocab.wordSetName') }}
                      <span class="text-[var(--color-danger-600)]" aria-hidden="true">*</span></span
                    >
                    <input
                      pInputText
                      id="admin-word-set-name"
                      name="wordSetName"
                      [(ngModel)]="current.draft.name"
                      required
                      maxlength="200"
                      [disabled]="saving() || conflict() || mediaBusy()"
                    />
                  </label>
                  <label class="grid gap-2" for="admin-word-set-description"
                    >{{ t('adminVocab.collectionDescription') }}
                    <textarea
                      pTextarea
                      id="admin-word-set-description"
                      name="wordSetDescription"
                      [(ngModel)]="current.draft.description"
                      rows="2"
                      maxlength="500"
                      [disabled]="saving() || conflict() || mediaBusy()"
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
                      [disabled]="saving() || mediaBusy()"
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
                    [disabled]="saving() || conflict() || mediaBusy()"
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
                      [disabled]="saving() || conflict() || mediaBusy()"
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
                    [disabled]="saving() || conflict() || mediaBusy()"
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
                          [disabled]="saving() || conflict() || mediaBusy()"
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
                    [hidden]="!!groupEditor()"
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
                        ><span
                          >{{ t('adminVocab.groupKey') }}
                          <span class="text-[var(--color-danger-600)]" aria-hidden="true"
                            >*</span
                          ></span
                        >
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
                        ><span
                          >{{ t('adminVocab.groupLabel') }}
                          <span class="text-[var(--color-danger-600)]" aria-hidden="true"
                            >*</span
                          ></span
                        >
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
                    {{ t('levelPolicy.hint') }}
                    @if (current.collectionLevel && current.collectionLevel !== 'MULTI') {
                      {{ current.collectionLevel }} · {{ t('levelPolicy.inherited') }}
                    }
                  </p>
                  <button
                    [hidden]="
                      !!levelEditor() ||
                      (!!current.collectionLevel && current.collectionLevel !== 'MULTI')
                    "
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
                      [disabled]="saving() || conflict() || mediaBusy()"
                      (click)="moveWordSet('UP')"
                    >
                      {{ t('adminVocab.moveSetUp') }}
                    </button>
                    <button
                      pButton
                      type="button"
                      [outlined]="true"
                      data-admin-move-set="DOWN"
                      [disabled]="saving() || conflict() || mediaBusy()"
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
                    severity="danger"
                    data-admin-delete-empty-set
                    [disabled]="saving() || conflict() || mediaBusy()"
                    (click)="requestSetDeletion()"
                  >
                    {{ t('adminVocab.deleteEmptySet') }}
                  </button>
                </div> </p-tabpanel
              ><p-tabpanel value="words">
                <form
                  class="grid gap-4"
                  #createWordForm="ngForm"
                  (ngSubmit)="
                    createWordForm.valid && newWord.trim() && newMeaning.trim() && createWord()
                  "
                  aria-labelledby="admin-create-title"
                >
                  <h2 id="admin-create-title" class="sr-only">
                    {{ t('adminVocab.createWord') }}
                  </h2>
                  <p class="text-sm text-[var(--color-on-surface-muted)]">
                    {{ t('adminVocab.createWordNotice') }} {{ t('admin.common.requiredHint') }}
                  </p>
                  <label class="grid gap-2" for="admin-create-word"
                    ><span
                      >{{ t('adminVocab.word') }}
                      <span class="text-[var(--color-danger-600)]" aria-hidden="true">*</span></span
                    >
                    <input
                      pInputText
                      id="admin-create-word"
                      [placeholder]="t('formExamples.word')"
                      #newWordControl="ngModel"
                      [attr.aria-invalid]="
                        (newWordControl.touched || createWordForm.submitted) && !newWord.trim()
                      "
                      aria-describedby="new-word-error"
                      name="createWord"
                      [(ngModel)]="newWord"
                      required
                      maxlength="100"
                      [disabled]="saving() || conflict() || mediaBusy()"
                    />
                  </label>
                  @if ((newWordControl.touched || createWordForm.submitted) && !newWord.trim()) {
                    <p
                      id="new-word-error"
                      class="text-xs text-[var(--color-danger-600)]"
                      role="alert"
                    >
                      {{ t('admin.common.requiredError') }}
                    </p>
                  }
                  <label class="grid gap-2" for="admin-create-meaning"
                    ><span
                      >{{ t('adminVocab.meaning') }}
                      <span class="text-[var(--color-danger-600)]" aria-hidden="true">*</span></span
                    >
                    <input
                      pInputText
                      id="admin-create-meaning"
                      [placeholder]="t('formExamples.meaning')"
                      #newMeaningControl="ngModel"
                      [attr.aria-invalid]="
                        (newMeaningControl.touched || createWordForm.submitted) &&
                        !newMeaning.trim()
                      "
                      aria-describedby="new-meaning-error"
                      name="createMeaning"
                      [(ngModel)]="newMeaning"
                      required
                      maxlength="255"
                      [disabled]="saving() || conflict() || mediaBusy()"
                    />
                  </label>
                  @if (
                    (newMeaningControl.touched || createWordForm.submitted) && !newMeaning.trim()
                  ) {
                    <p
                      id="new-meaning-error"
                      class="text-xs text-[var(--color-danger-600)]"
                      role="alert"
                    >
                      {{ t('admin.common.requiredError') }}
                    </p>
                  }
                  @for (group of fieldGroups; track group.title) {
                    <fieldset
                      class="grid gap-4 border-t border-[var(--hairline)] pt-4 sm:grid-cols-2"
                    >
                      <legend class="px-1 font-display text-sm font-semibold">
                        {{ t('adminVocab.workspace.' + group.title) }}
                      </legend>
                      @for (field of group.fields; track field.key) {
                        @if (field.key !== 'word' && field.key !== 'meaning') {
                          <div
                            class="grid min-w-0 content-start gap-2 text-sm"
                            [class.sm:col-span-2]="
                              field.max >= 1000 || field.key.toLowerCase().endsWith('url')
                            "
                          >
                            <label [for]="'admin-create-' + field.key">{{
                              t('adminVocab.' + field.key)
                            }}</label>
                            @if (field.max >= 1000) {
                              <textarea
                                pTextarea
                                [id]="'admin-create-' + field.key"
                                [name]="field.key"
                                [(ngModel)]="newWordDetails[field.key]"
                                rows="3"
                                [maxlength]="field.max"
                                [disabled]="saving() || conflict() || mediaBusy()"
                              ></textarea>
                            } @else if (field.key.toLowerCase().endsWith('url')) {
                              <app-file-upload
                                [label]="t('adminVocab.' + field.key)"
                                [accept]="
                                  field.key === 'imageUrl'
                                    ? 'image/jpeg,image/png,image/gif,image/webp'
                                    : 'audio/mpeg,audio/wav,audio/ogg'
                                "
                                [showLabel]="false"
                                folder="vocabulary"
                                [currentUrl]="newWordDetails[field.key] || null"
                                (urlChange)="newWordDetails[field.key] = $event || ''"
                                (busyChange)="mediaBusy.set($event)"
                                [disabled]="saving() || conflict() || mediaBusy()"
                              />
                            } @else {
                              <input
                                pInputText
                                [id]="'admin-create-' + field.key"
                                [name]="field.key"
                                [type]="field.key.toLowerCase().endsWith('url') ? 'url' : 'text'"
                                [(ngModel)]="newWordDetails[field.key]"
                                [maxlength]="field.max"
                                [disabled]="saving() || conflict() || mediaBusy()"
                              />
                            }
                          </div>
                        }
                      }
                    </fieldset>
                  }
                  <button
                    pButton
                    type="submit"
                    data-admin-create-word
                    [disabled]="saving() || conflict() || mediaBusy()"
                  >
                    {{ t('adminVocab.createWord') }}
                  </button>
                  <button
                    pButton
                    type="button"
                    severity="secondary"
                    [outlined]="true"
                    [disabled]="saving() || mediaBusy()"
                    (click)="closeWordSet(false)"
                  >
                    {{ t('adminVocab.cancel') }}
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
        [closable]="!saving() && !mediaBusy()"
        [closeOnEscape]="false"
        [draggable]="false"
        [resizable]="false"
        [style]="{ width: '40rem', maxWidth: 'calc(100vw - 2rem)' }"
      >
        @if (word(); as current) {
          @if (success()) {
            <p class="banner-success mb-4" role="status">{{ t(success()!) }}</p>
          }
          <form
            #editWordForm="ngForm"
            class="grid gap-6"
            (ngSubmit)="editWordForm.valid && saveWord()"
          >
            @if (error()) {
              <p-message severity="error" role="alert">{{ t(error()!) }}</p-message>
            }
            <p class="text-xs text-[var(--color-on-surface-muted)]">
              {{ t('admin.common.requiredHint') }}
            </p>
            @for (group of fieldGroups; track group.title) {
              <fieldset class="grid gap-4 sm:grid-cols-2">
                <legend class="mb-3 font-display font-semibold">
                  {{ t('adminVocab.workspace.' + group.title) }}
                </legend>
                @for (field of group.fields; track field.key) {
                  <div
                    class="grid min-w-0 content-start gap-2 text-sm"
                    [class.sm:col-span-2]="
                      field.max >= 1000 || field.key.toLowerCase().endsWith('url')
                    "
                  >
                    <label [for]="'admin-word-' + field.key"
                      >{{ t('adminVocab.' + field.key) }}
                      @if (field.required) {
                        <span class="text-[var(--color-danger-600)]" aria-hidden="true">*</span>
                      }
                    </label>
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
                    } @else if (field.key.toLowerCase().endsWith('url')) {
                      <app-file-upload
                        [showLabel]="false"
                        [label]="t('adminVocab.' + field.key)"
                        [accept]="
                          field.key === 'imageUrl'
                            ? 'image/jpeg,image/png,image/gif,image/webp'
                            : 'audio/mpeg,audio/wav,audio/ogg'
                        "
                        folder="vocabulary"
                        [currentUrl]="current.draft[field.key] || null"
                        (urlChange)="current.draft[field.key] = $event || ''"
                        (busyChange)="mediaBusy.set($event)"
                        [disabled]="saving() || conflict() || mediaBusy()"
                      />
                    } @else {
                      <input
                        pInputText
                        [id]="'admin-word-' + field.key"
                        [name]="field.key"
                        [type]="field.key.toLowerCase().endsWith('url') ? 'url' : 'text'"
                        [(ngModel)]="current.draft[field.key]"
                        [required]="field.required"
                        [maxlength]="field.max"
                        [disabled]="saving() || conflict()"
                      />
                    }
                  </div>
                }
              </fieldset>
            }
            <div class="flex flex-wrap gap-2">
              <button
                pButton
                type="submit"
                [disabled]="
                  saving() ||
                  mediaBusy() ||
                  conflict() ||
                  editWordForm.invalid ||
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
        [header]="t(creatingSet() ? 'adminVocab.createWordSet' : 'adminVocab.editCollection')"
        [closable]="!saving()"
        [closeOnEscape]="false"
        [draggable]="false"
        [resizable]="false"
        [style]="{ width: '36rem', maxWidth: 'calc(100vw - 2rem)' }"
      >
        @if (collection(); as current) {
          @if (success()) {
            <p class="banner-success mb-4" role="status">{{ t(success()!) }}</p>
          }
          @if (error() && creatingSet()) {
            <p class="banner-error mb-4" role="alert">{{ t(error()!) }}</p>
          }
          <p class="mb-4 text-sm font-medium text-[var(--color-on-surface-muted)]">
            {{ current.draft.name }}
          </p>
          <p-tabs
            [value]="creatingSet() ? 'create' : 'details'"
            [scrollable]="true"
            (valueChange)="creatingSet.set($event === 'create')"
            ><p-tablist [hidden]="true"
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
                    {{ t('adminVocab.metadataNotice') }} {{ t('admin.common.requiredHint') }}
                    {{ t('levelPolicy.change') }}
                  </p>
                  <label class="grid gap-2" for="admin-collection-name"
                    ><span
                      >{{ t('adminVocab.collectionName') }}
                      <span class="text-[var(--color-danger-600)]" aria-hidden="true">*</span></span
                    >
                    <input
                      pInputText
                      id="admin-collection-name"
                      [placeholder]="t('adminVocab.collections.namePlaceholder')"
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
                      rows="2"
                      [placeholder]="t('adminVocab.collections.descriptionPlaceholder')"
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
                      [items]="collectionLevels"
                      [(ngModel)]="current.draft.level"
                      [clearable]="false"
                      [searchable]="false"
                      [disabled]="saving() || conflict()"
                      [placeholder]="t('levelPolicy.multi')"
                    >
                      <ng-template ng-label-tmp let-item="item">{{
                        item === 'MULTI' ? t('levelPolicy.multi') : item
                      }}</ng-template>
                      <ng-template ng-option-tmp let-item="item">{{
                        item === 'MULTI' ? t('levelPolicy.multi') : item
                      }}</ng-template>
                    </ng-select>
                  </label>
                  <app-file-upload
                    [label]="t('adminVocab.collections.cover')"
                    folder="vocabulary"
                    [maxMb]="2"
                    [currentUrl]="current.draft.thumbnailUrl || null"
                    (urlChange)="current.draft.thumbnailUrl = $event || ''"
                    (busyChange)="mediaBusy.set($event)"
                    [disabled]="saving() || conflict() || mediaBusy()"
                  />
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
                    severity="danger"
                    data-admin-delete-empty-collection
                    [disabled]="saving() || conflict()"
                    (click)="requestCollectionDeletion()"
                  >
                    {{ t('adminVocab.deleteEmptyCollection') }}
                  </button>
                </div> </p-tabpanel
              ><p-tabpanel value="create">
                <form
                  #createSetForm="ngForm"
                  class="grid gap-4"
                  (ngSubmit)="createSetForm.valid && newSetName.trim() && createWordSet()"
                  aria-labelledby="admin-create-set-title"
                >
                  <h2 id="admin-create-set-title" class="sr-only">
                    {{ t('adminVocab.createWordSet') }}
                  </h2>
                  <p class="text-sm text-[var(--color-on-surface-muted)]">
                    {{ t('adminVocab.createWordSetNotice') }} {{ t('admin.common.requiredHint') }}
                  </p>
                  <label class="grid gap-2" for="admin-create-set-name"
                    ><span
                      >{{ t('adminVocab.wordSetName') }}
                      <span class="text-[var(--color-danger-600)]" aria-hidden="true">*</span></span
                    >
                    <input
                      pInputText
                      id="admin-create-set-name"
                      [placeholder]="t('formExamples.unit')"
                      #newSetNameControl="ngModel"
                      [attr.aria-invalid]="
                        (newSetNameControl.touched || createSetForm.submitted) && !newSetName.trim()
                      "
                      aria-describedby="new-set-name-error"
                      name="createSetName"
                      [(ngModel)]="newSetName"
                      required
                      maxlength="200"
                      [disabled]="saving() || conflict()"
                    />
                  </label>
                  @if (
                    (newSetNameControl.touched || createSetForm.submitted) && !newSetName.trim()
                  ) {
                    <p
                      id="new-set-name-error"
                      class="text-xs text-[var(--color-danger-600)]"
                      role="alert"
                    >
                      {{ t('admin.common.requiredError') }}
                    </p>
                  }
                  @if (
                    createSetForm.submitted &&
                    newSetExplicitGroup &&
                    (!newSetGroupKey.trim() || !newSetGroupLabel.trim())
                  ) {
                    <p class="text-xs text-[var(--color-danger-600)]" role="alert">
                      {{ t('admin.common.requiredHint') }}
                    </p>
                  }
                  <label class="grid gap-2" for="admin-create-set-description"
                    >{{ t('adminVocab.collectionDescription') }}
                    <textarea
                      pTextarea
                      id="admin-create-set-description"
                      name="createSetDescription"
                      [(ngModel)]="newSetDescription"
                      [placeholder]="t('formExamples.description')"
                      rows="2"
                      maxlength="500"
                      [disabled]="saving() || conflict()"
                    ></textarea>
                  </label>
                  @if (!current.draft.level || current.draft.level === 'MULTI') {
                    <label class="grid gap-2" for="admin-create-set-level"
                      >{{ t('adminVocab.setLevel') }}
                      <ng-select
                        appDropdownDefaults
                        labelForId="admin-create-set-level"
                        name="createSetLevel"
                        required
                        [items]="cefrLevels"
                        [(ngModel)]="newSetLevel"
                        [searchable]="false"
                        [clearable]="true"
                        [placeholder]="t('adminVocab.noSetLevel')"
                        [disabled]="saving() || conflict()"
                      />
                    </label>
                  } @else {
                    <p class="text-sm">
                      {{ current.draft.level }} · {{ t('levelPolicy.inherited') }}
                    </p>
                  }
                  <fieldset class="grid gap-4 rounded-xl border border-[var(--hairline)] p-4">
                    <legend class="px-1 font-semibold">{{ t('adminVocab.setGroup') }}</legend>
                    <label class="flex items-center gap-2" for="admin-create-set-explicit">
                      <input
                        id="admin-create-set-explicit"
                        type="checkbox"
                        name="explicitGroup"
                        [(ngModel)]="newSetExplicitGroup"
                        [disabled]="saving() || conflict()"
                      />
                      {{ t('adminVocab.workspace.explicitGroup') }}
                    </label>
                    @if (newSetExplicitGroup) {
                      <p class="text-xs text-[var(--color-on-surface-muted)]">
                        {{ t('adminVocab.setGroupNotice') }}
                      </p>
                      <label class="grid gap-2" for="admin-create-group-key"
                        ><span
                          >{{ t('adminVocab.groupKey') }}
                          <span class="text-[var(--color-danger-600)]" aria-hidden="true"
                            >*</span
                          ></span
                        >
                        <input
                          pInputText
                          id="admin-create-group-key"
                          name="createGroupKey"
                          [(ngModel)]="newSetGroupKey"
                          required
                          maxlength="80"
                          [disabled]="saving() || conflict()"
                        />
                      </label>
                      <label class="grid gap-2" for="admin-create-group-label"
                        ><span
                          >{{ t('adminVocab.groupLabel') }}
                          <span class="text-[var(--color-danger-600)]" aria-hidden="true"
                            >*</span
                          ></span
                        >
                        <input
                          pInputText
                          id="admin-create-group-label"
                          name="createGroupLabel"
                          [(ngModel)]="newSetGroupLabel"
                          required
                          maxlength="120"
                          [disabled]="saving() || conflict()"
                        />
                      </label>
                      <label class="grid gap-2" for="admin-create-group-order"
                        >{{ t('adminVocab.groupOrder') }}
                        <input
                          pInputText
                          id="admin-create-group-order"
                          name="createGroupOrder"
                          type="number"
                          step="1"
                          min="-2147483648"
                          max="2147483647"
                          [(ngModel)]="newSetGroupOrder"
                          [disabled]="saving() || conflict()"
                        />
                      </label>
                    } @else {
                      <p class="text-xs text-[var(--color-on-surface-muted)]">
                        {{ t('adminVocab.autoSetGroup') }}
                      </p>
                    }
                  </fieldset>
                  <button
                    pButton
                    type="submit"
                    data-admin-create-set
                    [disabled]="saving() || conflict()"
                  >
                    {{ t('adminVocab.createWordSet') }}
                  </button>
                  <button
                    pButton
                    type="button"
                    severity="secondary"
                    [outlined]="true"
                    [disabled]="saving()"
                    (click)="closeCollection(false)"
                  >
                    {{ t('adminVocab.cancel') }}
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
          @if (success()) {
            <p class="banner-success mb-4" role="status">{{ t(success()!) }}</p>
          }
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
  private readonly router = inject(Router);
  private readonly navigation = inject(PageNavigation);
  private navigationKey = '';
  private readonly route = inject(ActivatedRoute);
  private navigationRead?: Subscription;
  private applyingNavigation = false;
  private paginationTarget: HTMLElement | null = null;
  private paginationFocusPageSize = false;
  private readonly transloco = inject(TranslocoService);
  readonly workspaceTab = signal('content');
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
  lessonActions(row: { id: number; name: string }): MenuItem[] {
    return [
      {
        label: this.transloco.translate('adminVocab.workspace.manageWords'),
        command: () => this.browseUnitWords(this.workspaceCollection()!.id, row),
      },
      {
        label: this.transloco.translate('adminVocab.workspace.edit'),
        command: () => this.openWordSet(row.id),
      },
      {
        label: this.transloco.translate('adminVocab.createWord'),
        command: () => this.openWordSet(row.id, 'words'),
      },
      {
        label: this.transloco.translate('adminVocab.importWords'),
        command: () => this.openWordSet(row.id, 'import'),
      },
      { separator: true },
      {
        label: this.transloco.translate('adminVocab.workspace.organization'),
        command: () => this.openWordSet(row.id, 'organization'),
      },
    ];
  }
  wordActions(row: AdminWordRow): MenuItem[] {
    return [
      {
        label: this.transloco.translate('adminVocab.editWord'),
        command: () => this.openWord(row.id),
      },
    ];
  }
  changeWorkspaceTab(value: string | number | undefined): void {
    if (!this.saving() && ['content', 'settings', 'topics', 'publication'].includes(String(value)))
      void this.router.navigate([], {
        relativeTo: this.route,
        queryParams: { tab: value === 'content' ? null : value },
        queryParamsHandling: 'merge',
      });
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
  readonly collectionLevels = ['A1', 'A2', 'B1', 'B2', 'C1', 'C2', 'MULTI'];
  readonly lessonGroups = computed(() => {
    const items = (this.setRows()?.items ?? []) as any[];
    return groupWordSets(
      items,
      this.transloco.translate('vocabNext.collection.missingGroup') || 'Chưa nhóm',
    );
  });
  readonly hasLessonGroups = computed(() => showGroupChrome(this.lessonGroups()));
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
    if (this.mediaBusy()) return;
    if (
      value === 'details' ||
      value === 'words' ||
      value === 'import' ||
      value === 'organization'
    ) {
      this.editorPanel.set(value);
      this.navigation.update({ editorTab: value === 'details' ? null : value });
    }
  }
  readonly editorPanel = signal<'details' | 'words' | 'import' | 'organization'>('details');
  readonly creatingSet = signal(false);
  readonly editorPanels = [
    { key: 'details' as const, label: 'vocabNext.redesign.editorDetails' },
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
  readonly mediaBusy = signal(false);
  readonly saving = signal(false);
  readonly success = signal<string | null>(null);
  readonly error = signal<string | null>(null);
  readonly conflict = signal(false);
  keyword = '';
  newWord = '';
  newMeaning = '';
  newWordDetails: Partial<AdminWordDraft> = {};
  newSetName = '';
  newSetDescription = '';
  newSetLevel: string | null = null;
  newSetExplicitGroup = false;
  newSetGroupKey = '';
  newSetGroupLabel = '';
  newSetGroupOrder: number | null = null;
  readonly fields = [
    { key: 'word', required: true, max: 100 },
    { key: 'meaning', required: true, max: 255 },
    { key: 'pronunciation', required: false, max: 255 },
    { key: 'exampleSentence', required: false, max: 1000 },
    { key: 'audioUrl', required: false, max: 500 },
    { key: 'imageUrl', required: false, max: 500 },
    { key: 'partOfSpeech', required: false, max: 20 },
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
    this.navigation.panel('word', this.word, null);
    this.navigation.panel('collection', this.collection, null);
    this.navigation.panel('unit', this.wordSet, null);
    this.navigation.panel('publication', this.publication, null);
    this.navigation.panel('create_collection', this.creatingCollection, false);
    this.navigation.panel('delete_unit', this.deleteSetTarget, null);
    this.navigation.panel('delete_collection', this.deleteCollectionTarget, null);
    this.route.queryParamMap.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => {
      const params = this.route.snapshot.queryParamMap;
      const panel = params.get('editorTab');
      this.editorPanel.set(
        panel === 'words' || panel === 'import' || panel === 'organization' ? panel : 'details',
      );
      const key = JSON.stringify(
        ['collection', 'view', 'unit', 'page', 'size', 'keyword', 'tab'].map((key) =>
          params.get(key),
        ),
      );
      if (this.currentSession() && key !== this.navigationKey) {
        this.navigationKey = key;
        this.restoreNavigation();
      }
    });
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
      const panel = this.editorPanel();
      const source = this.wordSet();
      if (panel === 'organization' && source) {
        untracked(() => {
          this.loadWordSetGroup();
          this.loadWordSetLevel();
        });
      }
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
        this.navigationKey = '';
        this.workspaceTab.set('content');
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
        this.loading.set(false);
        this.wordsLoading.set(false);
        this.saving.set(false);
        this.conflict.set(false);
        this.newWord = '';
        this.newMeaning = '';
        this.newSetName = '';
        this.newSetDescription = '';
        this.error.set(null);
        if (authenticated) {
          this.restoreNavigation();
        } else {
          this.navigationRead?.unsubscribe();
        }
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
          this.load(this.catalog()?.page ?? 0);
          this.browseUnitWords(saved.collectionId, {
            id: saved.wordSetId,
            name: source.draft.name,
          });
          this.success.set('adminVocab.feedback.imported');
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
    if (this.wordSet()?.collectionLevel && this.wordSet()?.collectionLevel !== 'MULTI') return;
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
    this.success.set(null);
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

  private navigateWorkspace(
    collectionId: number | null,
    view = 'lessons',
    unitId: number | null = null,
    page = 0,
  ): boolean {
    if (this.applyingNavigation) return false;
    const words = view === 'words';
    const size =
      collectionId === null ? this.catalogSize() : words ? this.wordSize() : this.lessonSize();
    let keyword = '';
    if (collectionId === null && !this.workspaceCollection()) keyword = this.keyword;
    else if (!words && this.setCollectionId() === collectionId) keyword = this.setKeyword;
    else if (
      words &&
      this.selectedCollectionId() === collectionId &&
      (this.selectedUnit()?.id ?? null) === unitId
    )
      keyword = this.wordKeyword;
    const tree = this.router.createUrlTree([], {
      relativeTo: this.route,
      queryParams: {
        collection: collectionId,
        view: collectionId !== null && words ? 'words' : null,
        unit: unitId,
        page: page > 0 ? page : null,
        keyword: keyword.trim() || null,
        size: size === 20 ? null : size,
        tab: null,
      },
    });
    if (this.router.serializeUrl(tree) === this.router.url) return false;
    void this.router.navigateByUrl(tree);
    return true;
  }

  private restoreNavigation(): void {
    const currentParams = this.route.snapshot.queryParamMap;
    this.navigationKey = JSON.stringify(
      ['collection', 'view', 'unit', 'page', 'size', 'keyword', 'tab'].map((key) =>
        currentParams.get(key),
      ),
    );
    this.navigationRead?.unsubscribe();
    this.read?.unsubscribe();
    this.loading.set(false);
    this.wordListRead?.unsubscribe();
    this.detailRead?.unsubscribe();
    this.opening.set(null);
    this.deleteSetTarget.set(null);
    this.deleteCollectionTarget.set(null);
    const params = this.route.snapshot.queryParamMap;
    const positiveId = (value: string | null) => {
      const id = Number(value);
      return Number.isSafeInteger(id) && id > 0 ? id : null;
    };
    const collectionId = positiveId(params.get('collection'));
    const unitId = positiveId(params.get('unit'));
    const rawPage = Number(params.get('page'));
    const page = Number.isSafeInteger(rawPage) && rawPage >= 0 ? rawPage : 0;
    const rawSize = Number(params.get('size'));
    const size = [10, 20, 50].includes(rawSize) ? rawSize : 20;
    const keyword = params.get('keyword') ?? '';
    const apply = (action: () => void) => {
      this.applyingNavigation = true;
      try {
        action();
      } finally {
        this.applyingNavigation = false;
      }
    };
    if (collectionId === null) {
      apply(() => this.backToCatalog());
      this.keyword = keyword;
      this.catalogSize.set(size);
      this.load(page);
      return;
    }
    this.navigationRead = forkJoin({
      collection: this.api.collectionContent(collectionId),
      unit: unitId ? this.api.wordSetContent(unitId) : of(null),
    })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: ({ collection, unit }) => {
          if (!this.currentSession()) return;
          if (unit && unit.collectionId !== collectionId) {
            this.fail(new HttpErrorResponse({ status: 404 }));
            return;
          }
          this.workspaceCollection.set({ id: collection.id, name: collection.draft.name });
          if (!this.catalog()) this.load(0);
          this.wordKeyword = '';
          this.setKeyword = '';
          apply(() => {
            if (unit) {
              this.wordSize.set(size);
              this.browseUnitWords(collectionId, { id: unit.id, name: unit.draft.name }, page);
              this.wordKeyword = keyword;
            } else if (params.get('view') === 'words') {
              this.wordSize.set(size);
              this.browseWords(collectionId, page);
              this.wordKeyword = keyword;
            } else {
              this.lessonSize.set(size);
              this.browseWordSets(collectionId, page);
              this.setKeyword = keyword;
            }
            // Selection changes clear search; reload with the URL's authoritative keyword.
            if (keyword) {
              if (unit || params.get('view') === 'words') this.reloadWords(page);
              else this.browseWordSets(collectionId, page);
            }
          });
          const tab = params.get('tab');
          this.workspaceTab.set(
            !unit && tab && ['settings', 'topics', 'publication'].includes(tab) ? tab : 'content',
          );
        },
        error: (error) => this.fail(error),
      });
  }

  backToCatalog() {
    if (!this.currentSession() || this.saving()) return;
    if (this.navigateWorkspace(null)) return;
    this.wordListRead?.unsubscribe();
    this.detailRead?.unsubscribe();
    this.success.set(null);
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
    if (this.navigateWorkspace(collectionId, 'words', unit.id, page)) return;
    this.workspaceTab.set('content');
    this.success.set(null);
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
    if (this.navigateWorkspace(collectionId, 'lessons', null, page)) return;
    this.success.set(null);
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
    if (this.navigateWorkspace(collectionId, 'words', null, page)) return;
    if (this.selectedCollectionId() !== collectionId || this.selectedUnit()) {
      this.wordKeyword = '';
      this.wordRows.set(null);
    }
    this.success.set(null);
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
    if (!this.workspaceCollection() && this.navigateWorkspace(null, 'lessons', null, page)) return;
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
  openWord(id: number) {
    if (
      !this.currentSession() ||
      this.saving() ||
      this.opening() ||
      !id ||
      !Number.isSafeInteger(id) ||
      id < 1
    )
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
    if (
      !this.currentSession() ||
      this.saving() ||
      this.opening() ||
      !Number.isSafeInteger(id) ||
      id < 1
    )
      return;
    this.newSetLevel = null;
    this.newSetExplicitGroup = false;
    this.newSetGroupKey = '';
    this.newSetGroupLabel = '';
    this.newSetGroupOrder = null;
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
  openWordSet(id: number, panel: 'details' | 'words' | 'import' | 'organization' = 'details') {
    if (
      !this.currentSession() ||
      this.saving() ||
      this.opening() ||
      !id ||
      !Number.isSafeInteger(id) ||
      id < 1
    )
      return;
    this.editorPanel.set(panel);
    this.navigation.update({ editorTab: panel === 'details' ? null : panel });
    this.newWordDetails = {};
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
          this.success.set('adminVocab.feedback.saved');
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
    if (this.mediaBusy()) return;
    const current = this.wordSet();
    if (!this.currentSession() || !current || this.saving() || this.conflict()) return;
    const word = this.newWord.trim();
    const meaning = this.newMeaning.trim();
    if (!word || !meaning || word.length > 100 || meaning.length > 255) return;
    this.saving.set(true);
    this.error.set(null);
    this.write = this.api
      .createWord(current.id, {
        ...(Object.fromEntries(
          this.fields.map((field) => [
            field.key,
            this.newWordDetails[field.key]?.toString().trim() || null,
          ]),
        ) as Omit<AdminWordDraft, 'expectedVersion'>),
        expectedCollectionVersion: current.draft.expectedCollectionVersion,
        word,
        meaning,
      })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          if (!this.currentSession()) return;
          // Creation is atomic; refresh the list rather than requiring a second edit.
          this.wordSet.set(null);
          this.wordRows.set(null);
          this.word.set(null);
          this.newWordDetails = {};
          this.newWord = '';
          this.newMeaning = '';
          this.saving.set(false);
          this.load(this.catalog()?.page ?? 0);
          this.browseUnitWords(current.collectionId, { id: current.id, name: current.draft.name });
          this.success.set('adminVocab.feedback.wordCreated');
        },
        error: (error) => {
          if (!this.currentSession()) return;
          this.saving.set(false);
          this.fail(error);
        },
      });
  }
  closeWordSet(visible: boolean) {
    if (this.mediaBusy()) return;
    if (!visible && !this.saving() && !this.deleteSetTarget()) {
      this.wordSet.set(null);
      this.newWordDetails = {};
      this.newWord = '';
      this.newMeaning = '';
    }
  }
  saveCollection() {
    if (this.mediaBusy()) return;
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
          this.success.set('adminVocab.feedback.saved');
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
    if (this.mediaBusy()) return;
    const current = this.collection();
    if (!this.currentSession() || !current || this.saving() || this.conflict()) return;
    const name = this.newSetName.trim();
    const description = this.newSetDescription.trim();
    if (!name || name.length > 200 || description.length > 500) return;
    if (
      this.newSetExplicitGroup &&
      (!this.newSetGroupKey.trim() ||
        !this.newSetGroupLabel.trim() ||
        this.newSetGroupKey.trim() === 'missing' ||
        /^(cefr:|topic:)/.test(this.newSetGroupKey.trim()) ||
        (this.newSetGroupOrder !== null && !Number.isInteger(this.newSetGroupOrder)))
    ) {
      this.error.set('adminVocab.setGroupRejected');
      return;
    }
    this.saving.set(true);
    this.error.set(null);
    this.write = this.api
      .createWordSet(current.id, {
        expectedCollectionVersion: current.draft.expectedVersion,
        name,
        description: description || null,
        cefrLevel: this.newSetLevel,
        groupKey: this.newSetExplicitGroup ? this.newSetGroupKey.trim() : null,
        groupLabel: this.newSetExplicitGroup ? this.newSetGroupLabel.trim() : null,
        groupSortOrder: this.newSetExplicitGroup ? this.newSetGroupOrder : null,
      })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (saved) => {
          if (!this.currentSession()) return;
          // The returned set includes the new parent version; never reuse the stale collection draft.
          this.collection.set(null);
          this.wordSet.set(null);
          this.wordRows.set(null);
          this.setRows.set(null);
          this.newSetName = '';
          this.newSetDescription = '';
          this.newWord = '';
          this.newMeaning = '';
          this.saving.set(false);
          this.load(this.catalog()?.page ?? 0);
          this.browseUnitWords(current.id, { id: saved.id, name: saved.draft.name });
          this.success.set('adminVocab.feedback.lessonCreated');
        },
        error: (error) => {
          if (!this.currentSession()) return;
          this.saving.set(false);
          this.fail(error);
        },
      });
  }
  closeCollection(visible: boolean) {
    if (this.mediaBusy()) return;
    if (!visible && !this.saving() && !this.deleteCollectionTarget()) {
      this.collection.set(null);
      this.newSetName = '';
      this.newSetDescription = '';
    }
  }
  saveWord() {
    const current = this.word();
    if (!this.currentSession() || !current || this.saving() || this.mediaBusy() || this.conflict())
      return;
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
          this.success.set('adminVocab.feedback.saved');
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
          this.success.set('adminVocab.feedback.publicationUpdated');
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
    if (this.mediaBusy()) return;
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
    if (this.mediaBusy()) return;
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
