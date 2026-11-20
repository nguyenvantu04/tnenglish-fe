import { ChangeDetectionStrategy, Component, DestroyRef, computed, effect, inject, signal, untracked } from '@angular/core';
import { StrokeIcon } from '../../../../shared/components/stroke-icon/stroke-icon';
import { AuthService } from '../../../../core/services/auth.service';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { DOCUMENT } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { TranslocoDirective } from '@jsverse/transloco';
import { ButtonModule } from 'primeng/button';
import { InputTextModule } from 'primeng/inputtext';
import { TextareaModule } from 'primeng/textarea';
import { DialogModule } from 'primeng/dialog';
import { TableModule } from 'primeng/table';
import { TabsModule } from 'primeng/tabs';
import { ToolbarModule } from 'primeng/toolbar';
import { CardModule } from 'primeng/card';
import { TagModule } from 'primeng/tag';
import { MessageModule } from 'primeng/message';
import { RadioButtonModule } from 'primeng/radiobutton';
import { CheckboxModule } from 'primeng/checkbox';
import { FileSelectEvent, FileUploadModule } from 'primeng/fileupload';
import { parseWordImportCsv } from './parse-word-import';
import { CollectionCardDto, PageDto } from '../../../vocab-next/api/vocabulary-next.models';
import { AdminCollectionContent, AdminPublication, AdminVocabularyApi, AdminWordContent, AdminWordRow, AdminWordImportDraft, AdminWordImportPreview, AdminWordSetContent, AdminWordSetGroup, AdminWordSetLevel, AdminWordSetRow } from '../../services/admin-vocabulary.api';
import { Subscription } from 'rxjs';
import { AdminConfirmDialogComponent } from '../../components/admin-confirm-dialog/admin-confirm-dialog';
import { AdminTopicAssignment } from '../../components/admin-topic-assignment/admin-topic-assignment';

@Component({
  selector: 'app-admin-vocabulary-page',
  standalone: true,
  imports: [StrokeIcon, FormsModule, TranslocoDirective, ButtonModule, InputTextModule, TextareaModule, DialogModule, TableModule, TabsModule, ToolbarModule, CardModule, TagModule, MessageModule, RadioButtonModule, CheckboxModule, FileUploadModule, AdminConfirmDialogComponent, AdminTopicAssignment],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'vocab-workspace vocab-admin', '(document:keydown.escape)': 'onEditorEscape($event)' },
  template: `
    <section class="vocab-page min-w-0 space-y-6 text-[var(--color-on-surface)]" *transloco="let t">
      <nav class="flex flex-wrap items-center gap-2 text-sm" [attr.aria-label]="t('adminVocab.workspace.breadcrumb')">
        <button type="button" class="font-semibold text-[var(--color-brand-600)]" [disabled]="saving()" (click)="backToCatalog()">{{ t('adminVocab.title') }}</button>
        @if (workspaceCollection(); as parent) { <span aria-hidden="true">/</span><button type="button" [disabled]="saving()" (click)="browseWordSets(parent.id)">{{ parent.name }}</button> }
        @if (selectedUnit(); as unit) { <span aria-hidden="true">/</span><span aria-current="page">{{ unit.name }}</span> }
      </nav>
      <header class="flex flex-wrap items-start justify-between gap-4">
        <div><h1 class="font-display text-2xl font-bold">{{ selectedUnit()?.name || workspaceCollection()?.name || t('adminVocab.title') }}</h1>
        <p class="mt-2 max-w-2xl text-sm leading-6 text-[var(--color-on-surface-muted)]">{{ t('vocabNext.redesign.adminNote') }}</p></div>
        @if (!workspaceCollection()) { <button pButton type="button" data-admin-new-collection [disabled]="saving()" (click)="openCollectionCreation()"><app-stroke-icon name="plus" />{{ t('adminVocab.createCollection') }}</button> }
      </header>
      @if (workspaceCollection(); as parent) {
        <p-toolbar><ng-template #start><div class="flex flex-wrap gap-2">
          <button pButton size="small" [outlined]="true" [disabled]="saving()" (click)="browseWordSets(parent.id)">{{ t('adminVocab.workspace.lessons') }}</button>
          <button pButton size="small" [outlined]="true" [disabled]="saving()" (click)="browseWords(parent.id)">{{ t('adminVocab.browseWords') }}</button>
          <button pButton size="small" [text]="true" [disabled]="saving()" (click)="openCollection(parent.id)">{{ t('adminVocab.editCollection') }}</button>
          <button pButton size="small" [text]="true" [disabled]="saving()" (click)="topicTarget.set(parent)">{{ t('adminTopics.assignTitle') }}</button>
          <button pButton size="small" [text]="true" [disabled]="saving()" (click)="inspectPublication(parent.id)">{{ t('adminVocab.publication') }}</button>
        </div></ng-template></p-toolbar>
      }
      @if (error()) { <p-message severity="error" role="alert">{{ t(error()!) }}</p-message> }
      @if (!workspaceCollection()) {
      <div class="overflow-hidden rounded-xl border border-[var(--hairline)] bg-[var(--color-surface-bright)]">
      <form class="flex flex-wrap items-end justify-between gap-3 border-b border-[var(--hairline)] p-4" (ngSubmit)="load(0)">
        <label class="grid gap-2" for="vocab-admin-search">{{ t('adminVocab.search') }}
          <input pInputText id="vocab-admin-search" name="keyword" [(ngModel)]="keyword" />
        </label>
        <button pButton type="submit" [disabled]="loading() || saving()">{{ t('adminVocab.search') }}</button>
      </form>
      <div class="divide-y divide-[var(--hairline)] sm:hidden" [attr.aria-busy]="loading()">
        @if (loading()) { <p class="p-4 text-sm" role="status">{{ t('adminTopics.loading') }}</p> }
        @else {
          @for (row of catalog()?.items ?? []; track row.id) {
            <p-card styleClass="my-3">
              <div class="flex items-start gap-3">
                @if (row.thumbnailUrl) { <img [src]="row.thumbnailUrl" [alt]="row.name" class="h-12 w-16 shrink-0 rounded-lg object-cover" loading="lazy" /> }
                @else { <span class="grid h-12 w-16 shrink-0 place-items-center rounded-lg bg-[var(--color-surface-muted)] text-[var(--color-brand-600)]"><app-stroke-icon name="book" /></span> }
                <div class="min-w-0"><h2 class="break-words font-semibold">{{ row.name }}</h2><p class="mt-1 text-xs text-[var(--color-on-surface-muted)] tabular-nums">{{ t('vocabNext.hub.unitCount', {count: row.wordSetCount}) }} · {{ t('vocabNext.hub.wordCount', {count: row.totalWords}) }}</p></div>
              </div>
              <p class="text-xs text-[var(--color-on-surface-muted)]">{{ t(row.isPublished ? 'adminVocab.published' : 'adminVocab.draft') }} @if (row.level) { · {{ row.level }} }</p>
              <div class="flex flex-wrap gap-2"><button pButton size="small" [disabled]="saving()" (click)="browseWordSets(row.id)">{{ t('adminVocab.workspace.manage') }}</button><button pButton size="small" [outlined]="true" [disabled]="saving()" (click)="openCollection(row.id)">{{ t('adminVocab.workspace.edit') }}</button></div>
            </p-card>
          } @empty { <p class="p-4 text-sm">{{ t('adminVocab.empty') }}</p> }
        }
      </div>
      <p-table class="hidden sm:block" [value]="catalog()?.items ?? []" [loading]="loading()" [scrollable]="true">
        <ng-template #header><tr>
          <th>{{ t('adminVocab.collection') }}</th><th>{{ t('adminVocab.workspace.content') }}</th><th>{{ t('adminVocab.status') }}</th><th>{{ t('adminVocab.actions') }}</th>
        </tr></ng-template>
        <ng-template #body let-row><tr>
          <td><div class="flex min-w-48 items-center gap-3">
            @if (row.thumbnailUrl) { <img [src]="row.thumbnailUrl" [alt]="row.name" class="h-12 w-16 shrink-0 rounded-lg object-cover" loading="lazy" /> }
            @else { <span class="grid h-12 w-16 shrink-0 place-items-center rounded-lg bg-[var(--color-surface-muted)] text-[var(--color-brand-600)]"><app-stroke-icon name="book" /></span> }
            <div><p class="font-semibold">{{ row.name }}</p><p class="mt-1 line-clamp-2 max-w-sm text-xs text-[var(--color-on-surface-muted)]">{{ row.description }}</p></div>
          </div></td>
          <td class="tabular-nums"><p>{{ t('vocabNext.hub.unitCount', {count: row.wordSetCount}) }}</p><p class="mt-1 text-xs text-[var(--color-on-surface-muted)]">{{ t('vocabNext.hub.wordCount', {count: row.totalWords}) }} · {{ row.level }}</p></td>
          <td><p-tag [severity]="row.isPublished ? 'success' : 'secondary'" [value]="t(row.isPublished ? 'adminVocab.published' : 'adminVocab.draft')" /></td>
          <td><div class="flex gap-2">
            <button pButton size="small" [attr.data-admin-browse-sets]="row.id" [disabled]="saving()" (click)="browseWordSets(row.id)">{{ t('adminVocab.workspace.manage') }}</button>
            <button pButton [outlined]="true" size="small" [attr.data-admin-edit-collection]="row.id" [disabled]="saving()" (click)="openCollection(row.id)">{{ t('adminVocab.workspace.edit') }}</button>
          </div></td>
        </tr></ng-template>
        <ng-template #emptymessage><tr><td colspan="4">{{ t('adminVocab.empty') }}</td></tr></ng-template>
      </p-table>
      <div class="flex gap-2">
        <button pButton [outlined]="true" size="small" [disabled]="loading() || saving() || !catalog()?.hasPrevious" (click)="load((catalog()?.page ?? 0) - 1)">{{ t('adminVocab.previous') }}</button>
        <button pButton [outlined]="true" size="small" [disabled]="loading() || saving() || !catalog()?.hasNext" (click)="load((catalog()?.page ?? 0) + 1)">{{ t('adminVocab.next') }}</button>
      </div>
      </div>
      }
      @if (topicTarget(); as target) {
        <section class="space-y-3" aria-live="polite">
          <div class="flex flex-wrap items-center justify-between gap-3"><h2 class="font-display text-lg font-semibold">{{ target.name }}</h2><button pButton type="button" size="small" [text]="true" (click)="topicTarget.set(null)">{{ t('adminTopics.close') }}</button></div>
          <app-admin-topic-assignment [id]="target.id" module="vocabulary" />
        </section>
      }
      @if (setCollectionId() !== null) {
        <section data-admin-set-list class="space-y-4 rounded-xl border border-[var(--hairline)] bg-[var(--color-surface-bright)] p-4" [attr.aria-label]="t('adminVocab.browseWordSets')">
          <div class="flex flex-wrap items-center justify-between gap-3"><h2 class="font-display text-lg font-semibold">{{ t('adminVocab.workspace.lessons') }}</h2><button pButton type="button" size="small" [disabled]="saving()" (click)="openCollection(setCollectionId()!, true)">{{ t('adminVocab.createWordSet') }}</button></div>
          <p class="text-sm text-[var(--color-on-surface-muted)]">{{ t('adminVocab.browseWordSetsNotice') }}</p>
          <form class="flex flex-wrap items-end gap-3" (ngSubmit)="browseWordSets(setCollectionId()!, 0)">
            <label class="grid gap-2" for="vocab-admin-set-search">{{ t('adminVocab.searchWordSets') }}
              <input pInputText id="vocab-admin-set-search" name="setKeyword" maxlength="255" [(ngModel)]="setKeyword" />
            </label>
            <button pButton type="submit" [disabled]="setsLoading() || saving()">{{ t('adminVocab.searchWordSets') }}</button>
          </form>
          <div class="divide-y divide-[var(--hairline)] sm:hidden" [attr.aria-busy]="setsLoading()">
            @if (setsLoading()) { <p class="py-4 text-sm" role="status">{{ t('adminTopics.loading') }}</p> }
            @else {
              @for (row of setRows()?.items ?? []; track row.id) {
                <p-card styleClass="my-3"><h3 class="break-words font-semibold">{{ row.name }}</h3><p class="break-words text-sm text-[var(--color-on-surface-muted)]">{{ row.description }}</p>
                  <div class="flex flex-wrap gap-2"><button pButton size="small" [disabled]="saving()" (click)="browseUnitWords(setCollectionId()!, row)">{{ t('adminVocab.workspace.manageWords') }}</button><button pButton size="small" [outlined]="true" [disabled]="saving()" (click)="openWordSet(row.id)">{{ t('adminVocab.workspace.edit') }}</button></div>
                </p-card>
              } @empty { <p class="py-4 text-sm">{{ t('adminVocab.noWordSets') }}</p> }
            }
          </div>
          <p-table class="hidden sm:block" [value]="setRows()?.items ?? []" [loading]="setsLoading()" [scrollable]="true">
            <ng-template #header><tr><th>{{ t('adminVocab.wordSetName') }}</th><th>{{ t('adminVocab.collectionDescription') }}</th><th>{{ t('adminVocab.actions') }}</th></tr></ng-template>
            <ng-template #body let-row><tr><td>{{ row.name }}</td><td>{{ row.description }}</td>
              <td><div class="flex flex-wrap gap-2"><button pButton type="button" size="small" [disabled]="saving()" [attr.data-admin-unit-words]="row.id" (click)="browseUnitWords(setCollectionId()!, row)">{{ t('adminVocab.workspace.manageWords') }}</button><button pButton type="button" size="small" [outlined]="true" [attr.data-admin-set-row]="row.id" [disabled]="saving()" (click)="openWordSet(row.id)">{{ t('adminVocab.workspace.edit') }}</button></div></td>
            </tr></ng-template>
            <ng-template #emptymessage><tr><td colspan="3">{{ t('adminVocab.noWordSets') }}</td></tr></ng-template>
          </p-table>
          <div class="flex gap-2">
            <button pButton size="small" [outlined]="true" [disabled]="setsLoading() || saving() || !setRows()?.hasPrevious" (click)="browseWordSets(setCollectionId()!, (setRows()?.page ?? 0) - 1)">{{ t('adminVocab.previous') }}</button>
            <button pButton size="small" [outlined]="true" [disabled]="setsLoading() || saving() || !setRows()?.hasNext" (click)="browseWordSets(setCollectionId()!, (setRows()?.page ?? 0) + 1)">{{ t('adminVocab.next') }}</button>
          </div>
        </section>
      }
      @if (selectedCollectionId() !== null) {
        <section class="space-y-4 rounded-xl border border-[var(--hairline)] bg-[var(--color-surface-bright)] p-4" [attr.aria-label]="t('adminVocab.browseWords')">
          <div class="flex flex-wrap items-center justify-between gap-3"><h2 class="font-display text-lg font-semibold">{{ selectedUnit()?.name || t('adminVocab.browseWords') }}</h2>@if (selectedUnit(); as unit) { <button pButton type="button" size="small" [disabled]="saving()" (click)="openWordSet(unit.id, 'words')">{{ t('adminVocab.createWord') }}</button><button pButton type="button" size="small" [outlined]="true" [disabled]="saving()" (click)="openWordSet(unit.id, 'import')">{{ t('adminVocab.importWords') }}</button> }</div>
          <form class="flex flex-wrap items-end gap-3" (ngSubmit)="reloadWords(0)">
            <label class="grid gap-2" for="vocab-admin-word-search">{{ t('adminVocab.searchWords') }}
              <input pInputText id="vocab-admin-word-search" name="wordKeyword" [(ngModel)]="wordKeyword" />
            </label>
            <button pButton type="submit" [disabled]="wordsLoading() || saving()">{{ t('adminVocab.searchWords') }}</button>
          </form>
          <div class="divide-y divide-[var(--hairline)] sm:hidden" [attr.aria-busy]="wordsLoading()">
            @if (wordsLoading()) { <p class="py-4 text-sm" role="status">{{ t('adminTopics.loading') }}</p> }
            @else {
              @for (row of wordRows()?.items ?? []; track row.id) {
                <p-card styleClass="my-3"><div><h3 class="break-words font-semibold">{{ row.word }}</h3><p class="mt-1 break-words text-sm">{{ row.meaning }}</p><p class="mt-1 text-xs text-[var(--color-on-surface-muted)]">{{ row.wordSetName }}</p></div>
                  <button pButton size="small" [outlined]="true" [disabled]="saving()" (click)="openWord(row.id)">{{ t('adminVocab.editWord') }}</button>
                </p-card>
              } @empty { <p class="py-4 text-sm">{{ t('adminVocab.noWords') }}</p> }
            }
          </div>
          <p-table class="hidden sm:block" [value]="wordRows()?.items ?? []" [loading]="wordsLoading()" [scrollable]="true">
            <ng-template #header><tr><th>{{ t('adminVocab.word') }}</th><th>{{ t('adminVocab.meaning') }}</th><th>{{ t('adminVocab.wordSet') }}</th><th>{{ t('adminVocab.actions') }}</th></tr></ng-template>
            <ng-template #body let-row><tr><td>{{ row.word }}</td><td>{{ row.meaning }}</td><td><button pButton type="button" [text]="true" size="small" [attr.data-admin-edit-word-set]="row.wordSetId" [disabled]="saving()" (click)="openWordSet(row.wordSetId)">{{ row.wordSetName }} · {{ t('adminVocab.editWordSet') }}</button></td>
              <td><button pButton size="small" [outlined]="true" [attr.data-admin-edit-word]="row.id" [disabled]="saving()" (click)="openWord(row.id)">{{ t('adminVocab.editWord') }}</button></td>
            </tr></ng-template>
            <ng-template #emptymessage><tr><td colspan="4">{{ t('adminVocab.noWords') }}</td></tr></ng-template>
          </p-table>
          <div class="flex gap-2">
            <button pButton size="small" [outlined]="true" [disabled]="wordsLoading() || saving() || !wordRows()?.hasPrevious" (click)="reloadWords((wordRows()?.page ?? 0) - 1)">{{ t('adminVocab.previous') }}</button>
            <button pButton size="small" [outlined]="true" [disabled]="wordsLoading() || saving() || !wordRows()?.hasNext" (click)="reloadWords((wordRows()?.page ?? 0) + 1)">{{ t('adminVocab.next') }}</button>
          </div>
        </section>
      }
      <details class="rounded-xl border border-[var(--hairline)] p-4"><summary class="cursor-pointer text-sm text-[var(--color-on-surface-muted)]">{{ t('adminVocab.workspace.lookup') }}</summary>
      <form class="mt-4 flex flex-wrap items-end gap-3" (ngSubmit)="openWord()">
        <label class="grid gap-2" for="vocab-admin-word-id">{{ t('adminVocab.wordId') }}
          <input pInputText id="vocab-admin-word-id" name="wordId" type="number" min="1" [(ngModel)]="wordId" />
        </label>
        <button pButton type="submit" [disabled]="saving()">{{ t('adminVocab.openWord') }}</button>
      </form>
      <form class="flex flex-wrap items-end gap-3" (ngSubmit)="openWordSet()">
        <label class="grid gap-2" for="vocab-admin-word-set-id">{{ t('adminVocab.wordSetId') }}
          <input pInputText id="vocab-admin-word-set-id" name="wordSetId" type="number" min="1" [(ngModel)]="wordSetId" />
        </label>
        <button pButton type="submit" [disabled]="saving()">{{ t('adminVocab.editWordSet') }}</button>
      </form>
      </details>
      <p-dialog (onHide)="restoreEditorFocus()" [visible]="creatingCollection()" (visibleChange)="closeCollectionCreation($event)" [modal]="true" [blockScroll]="true"
        [header]="t('adminVocab.createCollection')" [closable]="!saving()" [closeOnEscape]="false" [draggable]="false" [resizable]="false"
        [style]="{ width: '36rem', maxWidth: 'calc(100vw - 2rem)' }">
        @if (creatingCollection()) {
          <form class="grid gap-4" (ngSubmit)="createCollection()">
            <p class="text-sm text-[var(--color-on-surface-muted)]">{{ t('adminVocab.createCollectionNotice') }}</p>
            @if (error()) { <p-message severity="error" role="alert">{{ t(error()!) }}</p-message> }
            @if (collectionCreateUncertain()) {
              <p-message severity="warn" role="alert">{{ t('adminVocab.createCollectionUncertain') }}</p-message>
              <button pButton type="button" data-admin-reset-create-collection [disabled]="saving()" (click)="resetCollectionCreation()">{{ t('adminVocab.discardCreateCollection') }}</button>
            }
            <label class="grid gap-2" for="admin-create-collection-name">{{ t('adminVocab.collectionName') }}
              <input pInputText id="admin-create-collection-name" name="createCollectionName" [(ngModel)]="newCollectionName" required maxlength="200" [disabled]="saving() || collectionCreateUncertain()" />
            </label>
            <label class="grid gap-2" for="admin-create-collection-description">{{ t('adminVocab.collectionDescription') }}
              <textarea pTextarea id="admin-create-collection-description" name="createCollectionDescription" [(ngModel)]="newCollectionDescription" rows="3" maxlength="1000" [disabled]="saving() || collectionCreateUncertain()"></textarea>
            </label>
            <label class="grid gap-2" for="admin-create-collection-thumbnail">{{ t('adminVocab.thumbnailUrl') }}
              <input pInputText id="admin-create-collection-thumbnail" name="createCollectionThumbnail" type="url" [(ngModel)]="newCollectionThumbnail" maxlength="500" [disabled]="saving() || collectionCreateUncertain()" />
            </label>
            <fieldset class="grid gap-3" [disabled]="saving() || collectionCreateUncertain()">
              <legend class="mb-2 font-semibold">{{ t('adminVocab.accessRequired') }}</legend>
              <div class="flex flex-wrap gap-5">
                <label class="flex items-center gap-2" for="admin-create-access-free">
                  <p-radiobutton inputId="admin-create-access-free" name="createAccess" value="FREE" [(ngModel)]="newCollectionAccess" [disabled]="saving() || collectionCreateUncertain()" />{{ t('adminVocab.accessFree') }}
                </label>
                <label class="flex items-center gap-2" for="admin-create-access-premium">
                  <p-radiobutton inputId="admin-create-access-premium" name="createAccess" value="PREMIUM" [(ngModel)]="newCollectionAccess" [disabled]="saving() || collectionCreateUncertain()" />{{ t('adminVocab.accessPremium') }}
                </label>
              </div>
            </fieldset>
            <div class="flex flex-wrap gap-2">
              <button pButton type="submit" data-admin-create-collection [disabled]="saving() || collectionCreateUncertain() || !newCollectionName.trim() || !newCollectionAccess">{{ t('adminVocab.createCollection') }}</button>
              <button pButton type="button" [outlined]="true" [disabled]="saving()" (click)="closeCollectionCreation(false)">{{ t('adminVocab.cancel') }}</button>
            </div>
          </form>
        }
      </p-dialog>
      @if (deleteSetTarget(); as target) {
        <app-admin-confirm-dialog [title]="t('adminVocab.deleteEmptySet')" [message]="target.name"
          [warning]="t('adminVocab.deleteEmptySetWarning')" [confirmLabel]="t('adminVocab.deleteEmptySet')"
          [cancelLabel]="t('adminVocab.cancel')" [danger]="true" [busy]="saving()"
          (confirmed)="deleteEmptySet()" (cancelled)="cancelSetDeletion()" />
      }
      <p-dialog (onHide)="restoreEditorFocus()" [visible]="!!wordSet() && !deleteSetTarget()" (visibleChange)="closeWordSet($event)" [modal]="true" [blockScroll]="true"
        [header]="t('adminVocab.editWordSet')" [closable]="!saving()" [closeOnEscape]="false" [draggable]="false" [resizable]="false"
        [style]="{ width: '36rem', maxWidth: 'calc(100vw - 2rem)' }">
        @if (wordSet(); as current) {
          <p-tabs [value]="editorPanel()" [scrollable]="true" (valueChange)="changeEditorPanel($event)">
          <p-tablist [attr.aria-label]="t('adminVocab.editWordSet')">@for (panel of editorPanels; track panel.key) { <p-tab [value]="panel.key" [disabled]="saving()" (keydown.escape)="onEditorEscape($event)">{{ t(panel.label) }}</p-tab> }</p-tablist>
          <p-tabpanels><p-tabpanel value="details">
          <form class="grid gap-4" (ngSubmit)="saveWordSet()">
            @if (error()) { <p-message severity="error" role="alert">{{ t(error()!) }}</p-message> }
            <p class="text-sm text-[var(--color-on-surface-muted)]">{{ t('adminVocab.wordSetNotice') }}</p>
            <label class="grid gap-2" for="admin-word-set-name">{{ t('adminVocab.wordSetName') }}
              <input pInputText id="admin-word-set-name" name="wordSetName" [(ngModel)]="current.draft.name"
                required maxlength="200" [disabled]="saving() || conflict()" />
            </label>
            <label class="grid gap-2" for="admin-word-set-description">{{ t('adminVocab.collectionDescription') }}
              <textarea pTextarea id="admin-word-set-description" name="wordSetDescription" [(ngModel)]="current.draft.description"
                rows="4" maxlength="500" [disabled]="saving() || conflict()"></textarea>
            </label>
            <div class="flex flex-wrap gap-2">
              <button pButton type="submit" [disabled]="saving() || conflict() || !current.draft.name.trim()">{{ t('adminVocab.save') }}</button>
              <button pButton type="button" [outlined]="true" [disabled]="saving()" (click)="closeWordSet(false)">{{ t('adminVocab.cancel') }}</button>
              @if (conflict()) { <button pButton type="button" (click)="openWordSet(current.id)">{{ t('adminVocab.reload') }}</button> }
            </div>
          </form>
          </p-tabpanel><p-tabpanel value="import">
          <section class="mt-4 space-y-3" [attr.aria-label]="t('adminVocab.importWords')">
            <p id="admin-import-notice" class="text-sm text-[var(--color-on-surface-muted)]">{{ t('adminVocab.importNotice') }}</p>
            <p id="admin-import-file-notice" class="text-sm text-[var(--color-on-surface-muted)]">{{ t('adminVocab.importFileNotice') }}</p>
            <p-fileupload #chooser mode="basic" accept=".csv" [customUpload]="true" [auto]="false"
              data-admin-import-file [chooseLabel]="t('adminVocab.chooseImportFile')"
              [chooseButtonProps]="{ ariaLabel: t('adminVocab.chooseImportFile') }"
              [disabled]="saving() || conflict()" (onSelect)="readImportFile($event); chooser.clear()">
              <ng-template #filelabel></ng-template>
            </p-fileupload>
            <label class="grid gap-2" for="admin-import-csv">{{ t('adminVocab.importCsv') }}
              <textarea pTextarea id="admin-import-csv" [ngModel]="importCsv()" (ngModelChange)="changeImportCsv($event)" rows="5" maxlength="65536" aria-describedby="admin-import-notice" [disabled]="saving() || conflict()"></textarea>
            </label>
            @if (importError()) { <p-message severity="error" role="alert" data-admin-import-error>{{ t(importError()!) }}</p-message> }
            <button pButton type="button" data-admin-preview-import [disabled]="saving() || conflict()" (click)="previewWordImport()">{{ t('adminVocab.previewImport') }}</button>
            @if (importPreview(); as preview) {
              <ol class="space-y-2" [attr.aria-label]="t('adminVocab.previewImport')">
                @for (item of preview.rows; track $index) {
                  <li data-admin-import-row class="break-words rounded-xl border border-[var(--color-outline)] p-3">
                    <span class="tabular-nums">{{ $index + 1 }}.</span> <strong>{{ item.row.word }}</strong> — {{ item.row.meaning }}
                    @if (item.existingSpelling || item.repeatedSpelling) {
                      <p-message severity="warn" data-admin-import-warning>{{ t('adminVocab.importDuplicate') }}</p-message>
                    }
                  </li>
                }
              </ol>
              @if (importHasDuplicates()) {
                <label class="flex items-center gap-2" for="admin-import-ack">
                  <p-checkbox inputId="admin-import-ack" [binary]="true" [ngModel]="importAcknowledged()" (ngModelChange)="importAcknowledged.set($event)" [disabled]="saving() || conflict()" />{{ t('adminVocab.importAck') }}
                </label>
              }
              <button pButton type="button" data-admin-commit-import [disabled]="saving() || conflict() || (importHasDuplicates() && !importAcknowledged())" (click)="commitWordImport()">{{ t('adminVocab.commitImport') }}</button>
            }
          </section>
          </p-tabpanel><p-tabpanel value="organization">
          <section class="mt-4 space-y-3" [attr.aria-label]="t('adminVocab.setGroup')">
            <p id="admin-set-group-notice" class="text-sm text-[var(--color-on-surface-muted)]">{{ t('adminVocab.setGroupNotice') }}</p>
            <button pButton type="button" [outlined]="true" data-admin-load-set-group [disabled]="saving() || conflict() || groupLoading()" (click)="loadWordSetGroup()">{{ t('adminVocab.loadSetGroup') }}</button>
            @if (groupEditor(); as group) {
              <form class="grid gap-3" aria-describedby="admin-set-group-notice" (ngSubmit)="saveWordSetGroup()">
                <label class="grid gap-2" for="admin-set-group-key">{{ t('adminVocab.groupKey') }}
                  <input pInputText id="admin-set-group-key" name="groupKey" [(ngModel)]="group.draft.groupKey" required maxlength="80" [disabled]="saving() || conflict() || groupLoading()" />
                </label>
                <label class="grid gap-2" for="admin-set-group-label">{{ t('adminVocab.groupLabel') }}
                  <input pInputText id="admin-set-group-label" name="groupLabel" [(ngModel)]="group.draft.groupLabel" required maxlength="120" [disabled]="saving() || conflict() || groupLoading()" />
                </label>
                <label class="grid gap-2" for="admin-set-group-order">{{ t('adminVocab.groupOrder') }}
                  <input pInputText id="admin-set-group-order" name="groupOrder" type="number" min="-2147483648" max="2147483647" step="1" class="tabular-nums" [(ngModel)]="group.draft.groupSortOrder" [disabled]="saving() || conflict() || groupLoading()" />
                </label>
                <div class="flex flex-wrap gap-2">
                  <button pButton type="submit" data-admin-save-set-group [disabled]="saving() || conflict() || groupLoading() || !validExplicitGroup()">{{ t('adminVocab.saveSetGroup') }}</button>
                  <button pButton type="button" [outlined]="true" data-admin-auto-set-group [disabled]="saving() || conflict() || groupLoading()" (click)="saveWordSetGroup(true)">{{ t('adminVocab.autoSetGroup') }}</button>
                </div>
              </form>
            }
          </section>
          <section class="mt-4 space-y-3" [attr.aria-label]="t('adminVocab.setLevel')">
            <p class="text-sm text-[var(--color-on-surface-muted)]">{{ t('adminVocab.setLevelNotice') }}</p>
            <button pButton type="button" [outlined]="true" data-admin-load-set-level [disabled]="saving() || conflict() || levelLoading()" (click)="loadWordSetLevel()">{{ t('adminVocab.loadSetLevel') }}</button>
            @if (levelEditor(); as level) {
              <form class="grid gap-3" (ngSubmit)="saveWordSetLevel()">
                <fieldset [disabled]="saving() || conflict() || levelLoading()">
                  <legend class="mb-2 font-semibold">{{ t('adminVocab.setLevel') }}</legend>
                  <div class="flex flex-wrap gap-4">
                    <label class="flex items-center gap-2" for="admin-set-level-none">
                      <p-radiobutton inputId="admin-set-level-none" name="setLevel" [value]="null" [(ngModel)]="level.draft.cefrLevel" [disabled]="saving() || conflict() || levelLoading()" />{{ t('adminVocab.noSetLevel') }}
                    </label>
                    @for (value of cefrLevels; track value) {
                      <label class="flex items-center gap-2" [for]="'admin-set-level-' + value">
                        <p-radiobutton [inputId]="'admin-set-level-' + value" name="setLevel" [value]="value" [(ngModel)]="level.draft.cefrLevel" [disabled]="saving() || conflict() || levelLoading()" />{{ value }}
                      </label>
                    }
                  </div>
                </fieldset>
                <button pButton type="submit" data-admin-save-set-level [disabled]="saving() || conflict() || levelLoading()">{{ t('adminVocab.saveSetLevel') }}</button>
              </form>
            }
          </section>
          <div class="mt-4 space-y-2" role="group" [attr.aria-label]="t('adminVocab.moveSet')">
            <p class="text-sm text-[var(--color-on-surface-muted)]">{{ t('adminVocab.moveSetNotice') }}</p>
            <div class="flex flex-wrap gap-2">
              <button pButton type="button" [outlined]="true" data-admin-move-set="UP" [disabled]="saving() || conflict()" (click)="moveWordSet('UP')">{{ t('adminVocab.moveSetUp') }}</button>
              <button pButton type="button" [outlined]="true" data-admin-move-set="DOWN" [disabled]="saving() || conflict()" (click)="moveWordSet('DOWN')">{{ t('adminVocab.moveSetDown') }}</button>
            </div>
          </div>
          <div class="mt-4 space-y-2">
            <p class="text-sm text-[var(--color-on-surface-muted)]">{{ t('adminVocab.deleteEmptySetNotice') }}</p>
            <button pButton type="button" [outlined]="true" data-admin-delete-empty-set [disabled]="saving() || conflict()" (click)="requestSetDeletion()">{{ t('adminVocab.deleteEmptySet') }}</button>
          </div>
          </p-tabpanel><p-tabpanel value="words">
          <form class="grid gap-4" (ngSubmit)="createWord()" aria-labelledby="admin-create-title">
            <h2 id="admin-create-title" class="font-semibold">{{ t('adminVocab.createWord') }}</h2>
            <p class="text-sm text-[var(--color-on-surface-muted)]">{{ t('adminVocab.createWordNotice') }}</p>
            <label class="grid gap-2" for="admin-create-word">{{ t('adminVocab.word') }}
              <input pInputText id="admin-create-word" name="createWord" [(ngModel)]="newWord" required maxlength="100"
                [disabled]="saving() || conflict()" />
            </label>
            <label class="grid gap-2" for="admin-create-meaning">{{ t('adminVocab.meaning') }}
              <input pInputText id="admin-create-meaning" name="createMeaning" [(ngModel)]="newMeaning" required maxlength="255"
                [disabled]="saving() || conflict()" />
            </label>
            <button pButton type="submit" data-admin-create-word [disabled]="saving() || conflict() || !newWord.trim() || !newMeaning.trim()">
              {{ t('adminVocab.createWord') }}
            </button>
          </form>
          </p-tabpanel></p-tabpanels></p-tabs>
        }
      </p-dialog>
      <p-dialog (onHide)="restoreEditorFocus()" [visible]="!!word()" (visibleChange)="closeWord($event)" [modal]="true" [blockScroll]="true"
        [header]="t('adminVocab.editWord')" [closable]="!saving()" [closeOnEscape]="false" [draggable]="false" [resizable]="false"
        [style]="{ width: '40rem', maxWidth: 'calc(100vw - 2rem)' }">
        @if (word(); as current) {
          <form class="grid gap-6" (ngSubmit)="saveWord()">
            @if (error()) { <p-message severity="error" role="alert">{{ t(error()!) }}</p-message> }
            @for (group of fieldGroups; track group.title) {
              <fieldset class="grid gap-4 sm:grid-cols-2"><legend class="mb-3 font-display font-semibold">{{ t('adminVocab.workspace.' + group.title) }}</legend>
                @for (field of group.fields; track field.key) {
                  <label class="grid gap-2 text-sm" [class.sm:col-span-2]="field.max >= 1000" [for]="'admin-word-' + field.key">{{ t('adminVocab.' + field.key) }}
                    @if (field.max >= 1000) {
                      <textarea pTextarea rows="3" [id]="'admin-word-' + field.key" [name]="field.key" [(ngModel)]="current.draft[field.key]" [maxlength]="field.max" [disabled]="saving() || conflict()"></textarea>
                    } @else {
                      <input pInputText [id]="'admin-word-' + field.key" [name]="field.key" [(ngModel)]="current.draft[field.key]" [required]="field.required" [maxlength]="field.max" [disabled]="saving() || conflict()" />
                    }
                  </label>
                }
              </fieldset>
            }
            <div class="flex flex-wrap gap-2">
              <button pButton type="submit" [disabled]="saving() || conflict() || !current.draft.word.trim() || !current.draft.meaning.trim()">{{ t('adminVocab.save') }}</button>
              <button pButton type="button" [outlined]="true" [disabled]="saving()" (click)="word.set(null)">{{ t('adminVocab.cancel') }}</button>
              @if (conflict()) { <button pButton type="button" (click)="openWord(current.id)">{{ t('adminVocab.reload') }}</button> }
            </div>
          </form>
        }
      </p-dialog>
      @if (deleteCollectionTarget(); as target) {
        <app-admin-confirm-dialog [title]="t('adminVocab.deleteEmptyCollection')" [message]="target.name"
          [warning]="t('adminVocab.deleteEmptyCollectionWarning')" [confirmLabel]="t('adminVocab.deleteEmptyCollection')"
          [cancelLabel]="t('adminVocab.cancel')" [danger]="true" [busy]="saving()"
          (confirmed)="deleteEmptyCollection()" (cancelled)="cancelCollectionDeletion()" />
      }
      <p-dialog (onHide)="restoreEditorFocus()" [visible]="!!collection() && !deleteCollectionTarget()" (visibleChange)="closeCollection($event)" [modal]="true" [blockScroll]="true"
        [header]="t('adminVocab.editCollection')" [closable]="!saving()" [closeOnEscape]="false" [draggable]="false" [resizable]="false"
        [style]="{ width: '36rem', maxWidth: 'calc(100vw - 2rem)' }">
        @if (collection(); as current) {
          <p-tabs [value]="creatingSet() ? 'create' : 'details'" [scrollable]="true" (valueChange)="creatingSet.set($event === 'create')"><p-tablist><p-tab value="details" [disabled]="saving()" (keydown.escape)="onEditorEscape($event)">{{ t('adminVocab.editCollection') }}</p-tab><p-tab value="create" [disabled]="saving()" (keydown.escape)="onEditorEscape($event)">{{ t('adminVocab.createWordSet') }}</p-tab></p-tablist><p-tabpanels><p-tabpanel value="details">
          <form class="grid gap-4" (ngSubmit)="saveCollection()">
            @if (error()) { <p-message severity="error" role="alert">{{ t(error()!) }}</p-message> }
            <p class="text-sm text-[var(--color-on-surface-muted)]">{{ t('adminVocab.metadataNotice') }}</p>
            <label class="grid gap-2" for="admin-collection-name">{{ t('adminVocab.collectionName') }}
              <input pInputText id="admin-collection-name" name="collectionName" [(ngModel)]="current.draft.name"
                required maxlength="200" [disabled]="saving() || conflict()" />
            </label>
            <label class="grid gap-2" for="admin-collection-description">{{ t('adminVocab.collectionDescription') }}
              <textarea pTextarea id="admin-collection-description" name="collectionDescription" [(ngModel)]="current.draft.description"
                rows="4" maxlength="1000" [disabled]="saving() || conflict()"></textarea>
            </label>
            @if (current.draft.thumbnailUrl) { <img class="aspect-video w-full rounded-lg object-contain" [src]="current.draft.thumbnailUrl" [alt]="current.draft.name" /> }
            <label class="grid gap-2" for="admin-collection-thumbnail">{{ t('adminVocab.thumbnailUrl') }}
              <input pInputText id="admin-collection-thumbnail" name="thumbnailUrl" type="url" [(ngModel)]="current.draft.thumbnailUrl"
                maxlength="500" [disabled]="saving() || conflict()" />
            </label>
            <div class="flex flex-wrap gap-2">
              <button pButton type="submit" [disabled]="saving() || conflict() || !current.draft.name.trim()">{{ t('adminVocab.save') }}</button>
              <button pButton type="button" [outlined]="true" [disabled]="saving()" (click)="closeCollection(false)">{{ t('adminVocab.cancel') }}</button>
              @if (conflict()) { <button pButton type="button" (click)="openCollection(current.id)">{{ t('adminVocab.reload') }}</button> }
            </div>
          </form>
          <div class="mt-4 space-y-2">
            <p class="text-sm text-[var(--color-on-surface-muted)]">{{ t('adminVocab.deleteEmptyCollectionNotice') }}</p>
            <button pButton type="button" [outlined]="true" data-admin-delete-empty-collection [disabled]="saving() || conflict()" (click)="requestCollectionDeletion()">{{ t('adminVocab.deleteEmptyCollection') }}</button>
          </div>
          </p-tabpanel><p-tabpanel value="create">
          <form class="grid gap-4" (ngSubmit)="createWordSet()" aria-labelledby="admin-create-set-title">
            <h2 id="admin-create-set-title" class="font-semibold">{{ t('adminVocab.createWordSet') }}</h2>
            <p class="text-sm text-[var(--color-on-surface-muted)]">{{ t('adminVocab.createWordSetNotice') }}</p>
            <label class="grid gap-2" for="admin-create-set-name">{{ t('adminVocab.wordSetName') }}
              <input pInputText id="admin-create-set-name" name="createSetName" [(ngModel)]="newSetName" required maxlength="200"
                [disabled]="saving() || conflict()" />
            </label>
            <label class="grid gap-2" for="admin-create-set-description">{{ t('adminVocab.collectionDescription') }}
              <textarea pTextarea id="admin-create-set-description" name="createSetDescription" [(ngModel)]="newSetDescription"
                rows="3" maxlength="500" [disabled]="saving() || conflict()"></textarea>
            </label>
            <button pButton type="submit" data-admin-create-set [disabled]="saving() || conflict() || !newSetName.trim()">
              {{ t('adminVocab.createWordSet') }}
            </button>
          </form>
          </p-tabpanel></p-tabpanels></p-tabs>
        }
      </p-dialog>
      <p-dialog (onHide)="restoreEditorFocus()" [visible]="!!publication()" (visibleChange)="closePublication($event)" [modal]="true" [header]="t('adminVocab.publication')"
        [closable]="!saving()" [closeOnEscape]="false" [draggable]="false" [resizable]="false" [style]="{ width: '28rem', maxWidth: 'calc(100vw - 2rem)' }">
        @if (publication(); as current) {
          @if (error()) { <p-message severity="error" role="alert">{{ t(error()!) }}</p-message> }
          <p>{{ t('adminVocab.publicationWarning') }}</p>
          <p class="my-3">{{ t(current.published ? 'adminVocab.published' : 'adminVocab.draft') }} · <span class="tabular-nums">{{ current.contentVersion }}</span></p>
          <button pButton [disabled]="saving() || conflict()" (click)="changePublication()">{{ t(current.published ? 'adminVocab.unpublish' : 'adminVocab.publish') }}</button>
          @if (conflict()) { <button pButton [outlined]="true" (click)="inspectPublication(current.id)">{{ t('adminVocab.reload') }}</button> }
        }
      </p-dialog>
    </section>
  `,
})
export class AdminVocabularyPage {
  private readonly document = inject(DOCUMENT);
  private editorOpener: HTMLElement | null = null;
  private readonly api = inject(AdminVocabularyApi);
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
  private readonly importState = signal<{ source: AdminWordSetContent; csv: string; value: AdminWordImportPreview } | null>(null);
  readonly importPreview = computed(() => {
    const state = this.importState();
    return state && state.source === this.wordSet() && state.csv === this.importCsv() ? state.value : null;
  });
  readonly importHasDuplicates = computed(() => this.importPreview()?.rows.some((row) => row.existingSpelling || row.repeatedSpelling) ?? false);
  private groupRead?: Subscription;
  private readonly groupState = signal<{ source: AdminWordSetContent; value: AdminWordSetGroup } | null>(null);
  private readonly groupReadSource = signal<AdminWordSetContent | null>(null);
  readonly groupEditor = computed(() => {
    const state = this.groupState();
    return state && state.source === this.wordSet() ? state.value : null;
  });
  readonly groupLoading = computed(() => Boolean(this.wordSet()) && this.groupReadSource() === this.wordSet());
  private levelRead?: Subscription;
  private readonly levelState = signal<{ source: AdminWordSetContent; value: AdminWordSetLevel } | null>(null);
  private readonly levelReadSource = signal<AdminWordSetContent | null>(null);
  readonly cefrLevels = ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'];
  readonly levelEditor = computed(() => {
    const state = this.levelState();
    return state && state.source === this.wordSet() ? state.value : null;
  });
  readonly levelLoading = computed(() => Boolean(this.wordSet()) && this.levelReadSource() === this.wordSet());
  readonly workspaceCollection = signal<{ id: number; name: string } | null>(null);
  readonly selectedUnit = signal<{ id: number; name: string } | null>(null);
  readonly topicTarget = signal<{ id: number; name: string } | null>(null);
  readonly deleteSetTarget = signal<{ id: number; collectionId: number; version: number; name: string } | null>(null);
  readonly deleteCollectionTarget = signal<{ id: number; version: number; name: string } | null>(null);
  changeEditorPanel(value: string | number | undefined): void {
    if (value === 'details' || value === 'words' || value === 'import' || value === 'organization') this.editorPanel.set(value);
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
  newCollectionName = '';
  newCollectionDescription = '';
  newCollectionThumbnail = '';
  newCollectionAccess: 'FREE' | 'PREMIUM' | null = null;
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
    { key: 'word', required: true, max: 100 }, { key: 'meaning', required: true, max: 255 },
    { key: 'pronunciation', required: false, max: 255 }, { key: 'exampleSentence', required: false, max: 1000 },
    { key: 'audioUrl', required: false, max: 500 }, { key: 'imageUrl', required: false, max: 500 },
    { key: 'partOfSpeech', required: false, max: 20 }, { key: 'level', required: false, max: 20 },
    { key: 'pronunciationUs', required: false, max: 255 }, { key: 'pronunciationUk', required: false, max: 255 },
    { key: 'audioUsUrl', required: false, max: 500 }, { key: 'audioUkUrl', required: false, max: 500 },
    { key: 'exampleTranslation', required: false, max: 1000 }, { key: 'exampleAudioUrl', required: false, max: 500 },
    { key: 'definitionEn', required: false, max: 1000 },
  ] as const;

  readonly fieldGroups = [
    { title: 'wordContent', fields: this.fields.filter(f => ['word', 'meaning', 'partOfSpeech', 'level', 'imageUrl', 'definitionEn'].includes(f.key)) },
    { title: 'pronunciation', fields: this.fields.filter(f => ['pronunciation', 'audioUrl', 'pronunciationUs', 'pronunciationUk', 'audioUsUrl', 'audioUkUrl'].includes(f.key)) },
    { title: 'examples', fields: this.fields.filter(f => ['exampleSentence', 'exampleTranslation', 'exampleAudioUrl'].includes(f.key)) },
  ];

  constructor() {
    effect(() => {
      this.wordSet();
      untracked(() => {
        this.levelRead?.unsubscribe(); this.levelState.set(null); this.levelReadSource.set(null);
        this.groupRead?.unsubscribe(); this.groupState.set(null); this.groupReadSource.set(null);
        this.resetWordImport();
      });
    });
    effect(() => {
      const revision = this.auth.authRevision();
      const authenticated = this.auth.isAuthenticated();
      untracked(() => {
        this.read?.unsubscribe(); this.detailRead?.unsubscribe(); this.wordListRead?.unsubscribe(); this.write?.unsubscribe();
        this.levelRead?.unsubscribe(); this.levelState.set(null); this.levelReadSource.set(null);
        this.groupRead?.unsubscribe(); this.groupState.set(null); this.groupReadSource.set(null);
        this.resetWordImport();
        this.activeRevision = revision;
        this.workspaceCollection.set(null); this.selectedUnit.set(null); this.topicTarget.set(null);
        this.deleteSetTarget.set(null); this.deleteCollectionTarget.set(null);
        this.creatingCollection.set(false); this.collectionCreateUncertain.set(false); this.clearCollectionCreation();
        this.catalog.set(null); this.word.set(null); this.publication.set(null); this.collection.set(null); this.wordSet.set(null); this.wordRows.set(null);
        this.setCollectionId.set(null); this.setRows.set(null); this.setsLoading.set(false); this.setKeyword = '';
        this.selectedCollectionId.set(null); this.wordKeyword = ''; this.keyword = ''; this.wordId = null; this.wordSetId = null;
        this.loading.set(false); this.wordsLoading.set(false); this.saving.set(false); this.conflict.set(false);
        this.newWord = ''; this.newMeaning = '';
        this.newSetName = ''; this.newSetDescription = '';
        this.error.set(null);
        if (authenticated) this.load(0);
      });
    });
  }

  private currentSession(allowConfirmation = false) {
    return this.auth.isAuthenticated() && this.auth.authRevision() === this.activeRevision
      && (allowConfirmation || (!this.deleteSetTarget() && !this.deleteCollectionTarget()));
  }

  requestCollectionDeletion() {
    const current = this.collection();
    if (!this.currentSession() || !current || this.saving() || this.conflict()) return;
    this.read?.unsubscribe(); this.detailRead?.unsubscribe(); this.wordListRead?.unsubscribe();
    this.loading.set(false); this.wordsLoading.set(false); this.setsLoading.set(false);
    this.deleteCollectionTarget.set({ id: current.id, version: current.draft.expectedVersion, name: current.draft.name });
  }
  cancelCollectionDeletion() {
    if (this.currentSession(true) && !this.saving()) this.deleteCollectionTarget.set(null);
  }
  deleteEmptyCollection() {
    const target = this.deleteCollectionTarget();
    const current = this.collection();
    if (!this.currentSession(true) || !target || !current || this.saving() || this.conflict()
      || current.id !== target.id || current.draft.expectedVersion !== target.version) return;
    this.saving.set(true); this.error.set(null);
    this.write = this.api.deleteEmptyCollection(target.id, target.version).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: () => {
        if (!this.currentSession(true)) return;
        this.deleteCollectionTarget.set(null); this.collection.set(null); this.wordSet.set(null); this.word.set(null); this.publication.set(null);
        this.workspaceCollection.set(null); this.selectedUnit.set(null); this.topicTarget.set(null);
        this.wordRows.set(null); this.setRows.set(null); this.setCollectionId.set(null); this.selectedCollectionId.set(null);
        this.setKeyword = ''; this.wordKeyword = ''; this.newSetName = ''; this.newSetDescription = '';
        this.newWord = ''; this.newMeaning = ''; this.saving.set(false);
        this.load(0);
      },
      error: (error: HttpErrorResponse) => {
        if (!this.currentSession(true)) return;
        this.deleteCollectionTarget.set(null); this.saving.set(false); this.fail(error);
        if (error.status === 422) this.error.set('adminVocab.deleteEmptyCollectionRejected');
      },
    });
  }

  private resetWordImport() {
    this.importReadSequence++;
    this.importCsv.set(''); this.importState.set(null); this.importAcknowledged.set(false); this.importError.set(null);
  }

  changeImportCsv(csv: string) {
    if (!this.currentSession() || this.saving() || this.conflict()) return;
    this.importReadSequence++;
    this.importCsv.set(csv); this.importState.set(null); this.importAcknowledged.set(false); this.importError.set(null);
  }

  async readImportFile(event: FileSelectEvent) {
    const source = this.wordSet();
    if (!this.currentSession() || !source || this.saving() || this.conflict()) return;
    this.resetWordImport();
    const sequence = this.importReadSequence;
    const revision = this.auth.authRevision();
    const file = event.files?.[0];
    const ownsRead = () => !this.destroyRef.destroyed && this.currentSession()
      && this.auth.authRevision() === revision && this.wordSet() === source
      && this.importReadSequence === sequence && !this.saving() && !this.conflict();
    if (event.files?.length !== 1 || !file || !/\.csv$/i.test(file.name) || file.size > 262144) {
      this.importError.set('adminVocab.importFileInvalid'); return;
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
    const source = this.wordSet(); const csv = this.importCsv();
    if (!this.currentSession() || !source || this.saving() || this.conflict()) return;
    this.importState.set(null); this.importAcknowledged.set(false); this.importError.set(null);
    let rows: AdminWordImportDraft['rows'];
    try { rows = parseWordImportCsv(csv); }
    catch { this.importError.set('adminVocab.importInvalid'); return; }
    this.saving.set(true); this.error.set(null);
    this.write = this.api.previewWordImport(source.id, {
      expectedCollectionVersion: source.draft.expectedCollectionVersion, rows, acknowledgeDuplicates: false,
    }).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (value) => {
        if (!this.currentSession() || this.wordSet() !== source || this.importCsv() !== csv) return;
        this.saving.set(false);
        if (value.wordSetId !== source.id || value.collectionId !== source.collectionId
          || value.collectionVersion !== source.draft.expectedCollectionVersion) {
          this.conflict.set(true); this.error.set('adminVocab.conflict'); return;
        }
        this.importState.set({ source, csv, value });
      },
      error: (error) => {
        if (!this.currentSession() || this.wordSet() !== source) return;
        this.saving.set(false); this.fail(error);
      },
    });
  }

  commitWordImport() {
    const source = this.wordSet(); const preview = this.importPreview();
    if (!this.currentSession() || !source || !preview || this.saving() || this.conflict()
      || preview.collectionVersion !== source.draft.expectedCollectionVersion
      || (this.importHasDuplicates() && !this.importAcknowledged())) return;
    const draft: AdminWordImportDraft = {
      expectedCollectionVersion: preview.collectionVersion,
      rows: preview.rows.map((item) => ({ word: item.row.word, meaning: item.row.meaning })),
      acknowledgeDuplicates: this.importAcknowledged(),
    };
    this.read?.unsubscribe(); this.detailRead?.unsubscribe(); this.wordListRead?.unsubscribe();
    this.groupRead?.unsubscribe(); this.levelRead?.unsubscribe();
    this.groupReadSource.set(null); this.levelReadSource.set(null);
    this.loading.set(false); this.wordsLoading.set(false); this.setsLoading.set(false);
    this.saving.set(true); this.error.set(null);
    this.write = this.api.importWords(source.id, draft).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (saved) => {
        if (!this.currentSession() || this.wordSet() !== source) return;
        this.resetWordImport(); this.wordSet.set(null); this.collection.set(null); this.wordRows.set(null); this.setRows.set(null);
        this.newWord = ''; this.newMeaning = ''; this.saving.set(false);
        this.load(0); this.browseWordSets(saved.collectionId); this.openWordSet(saved.wordSetId);
      },
      error: (error) => {
        if (!this.currentSession() || this.wordSet() !== source) return;
        this.importState.set(null); this.importAcknowledged.set(false);
        this.saving.set(false); this.fail(error);
      },
    });
  }

  loadWordSetGroup() {
    const source = this.wordSet();
    if (!this.currentSession() || !source || this.saving() || this.conflict() || this.groupLoading()) return;
    this.groupRead?.unsubscribe(); this.groupState.set(null); this.groupReadSource.set(source); this.error.set(null);
    this.groupRead = this.api.wordSetGroup(source.id).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (value) => {
        if (!this.currentSession() || this.wordSet() !== source) return;
        this.groupReadSource.set(null);
        if (value.id !== source.id || value.collectionId !== source.collectionId
          || value.draft.expectedCollectionVersion !== source.draft.expectedCollectionVersion) {
          this.conflict.set(true); this.error.set('adminVocab.conflict'); return;
        }
        this.groupState.set({ source, value });
      },
      error: (error) => {
        if (!this.currentSession() || this.wordSet() !== source) return;
        this.groupReadSource.set(null); this.fail(error);
      },
    });
  }

  validExplicitGroup() {
    const draft = this.groupEditor()?.draft;
    const key = draft?.groupKey?.trim(); const label = draft?.groupLabel?.trim();
    return Boolean(key && key.length <= 80 && label && label.length <= 120
      && key !== 'missing' && !key.startsWith('cefr:') && !key.startsWith('topic:')
      && (draft?.groupSortOrder == null || (Number.isInteger(draft.groupSortOrder)
        && draft.groupSortOrder >= -2147483648 && draft.groupSortOrder <= 2147483647)));
  }

  saveWordSetGroup(automatic = false) {
    const source = this.wordSet(); const group = this.groupEditor();
    if (!this.currentSession() || !source || !group || this.saving() || this.conflict() || this.groupLoading()
      || group.draft.expectedCollectionVersion !== source.draft.expectedCollectionVersion
      || (!automatic && !this.validExplicitGroup())) return;
    const draft: AdminWordSetGroup['draft'] = {
      expectedCollectionVersion: source.draft.expectedCollectionVersion,
      groupKey: automatic ? null : group.draft.groupKey!.trim(),
      groupLabel: automatic ? null : group.draft.groupLabel!.trim(),
      groupSortOrder: automatic ? null : group.draft.groupSortOrder ?? null,
    };
    this.read?.unsubscribe(); this.detailRead?.unsubscribe(); this.wordListRead?.unsubscribe();
    this.groupRead?.unsubscribe(); this.levelRead?.unsubscribe(); this.levelReadSource.set(null);
    this.loading.set(false); this.wordsLoading.set(false); this.setsLoading.set(false);
    this.saving.set(true); this.error.set(null);
    this.write = this.api.saveWordSetGroup(source.id, draft).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (saved) => {
        if (!this.currentSession() || this.wordSet() !== source) return;
        this.groupState.set(null); this.wordSet.set(null); this.collection.set(null); this.wordRows.set(null); this.setRows.set(null);
        this.newWord = ''; this.newMeaning = ''; this.saving.set(false);
        this.load(0); this.browseWordSets(saved.collectionId); this.openWordSet(saved.id);
      },
      error: (error: HttpErrorResponse) => {
        if (!this.currentSession() || this.wordSet() !== source) return;
        this.saving.set(false); this.fail(error);
        if (error.status === 422) this.error.set('adminVocab.setGroupRejected');
      },
    });
  }

  loadWordSetLevel() {
    const source = this.wordSet();
    if (!this.currentSession() || !source || this.saving() || this.conflict() || this.levelLoading()) return;
    this.levelRead?.unsubscribe(); this.levelState.set(null); this.levelReadSource.set(source); this.error.set(null);
    this.levelRead = this.api.wordSetLevel(source.id).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (value) => {
        if (!this.currentSession() || this.wordSet() !== source) return;
        this.levelReadSource.set(null);
        if (value.id !== source.id || value.collectionId !== source.collectionId
          || value.draft.expectedCollectionVersion !== source.draft.expectedCollectionVersion) {
          this.conflict.set(true); this.error.set('adminVocab.conflict'); return;
        }
        this.levelState.set({ source, value });
      },
      error: (error) => {
        if (!this.currentSession() || this.wordSet() !== source) return;
        this.levelReadSource.set(null); this.fail(error);
      },
    });
  }

  saveWordSetLevel() {
    const source = this.wordSet(); const level = this.levelEditor();
    if (!this.currentSession() || !source || !level || this.saving() || this.conflict() || this.levelLoading()
      || level.draft.expectedCollectionVersion !== source.draft.expectedCollectionVersion
      || (level.draft.cefrLevel !== null && !this.cefrLevels.includes(level.draft.cefrLevel))) return;
    this.read?.unsubscribe(); this.detailRead?.unsubscribe(); this.wordListRead?.unsubscribe(); this.levelRead?.unsubscribe();
    this.loading.set(false); this.wordsLoading.set(false); this.setsLoading.set(false);
    this.saving.set(true); this.error.set(null);
    this.write = this.api.saveWordSetLevel(source.id, { ...level.draft }).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (saved) => {
        if (!this.currentSession() || this.wordSet() !== source) return;
        this.levelState.set(null); this.wordSet.set(null); this.collection.set(null); this.wordRows.set(null); this.setRows.set(null);
        this.newWord = ''; this.newMeaning = ''; this.saving.set(false);
        this.load(0); this.browseWordSets(saved.collectionId); this.openWordSet(saved.id);
      },
      error: (error) => {
        if (!this.currentSession() || this.wordSet() !== source) return;
        this.saving.set(false); this.fail(error);
      },
    });
  }

  moveWordSet(direction: 'UP' | 'DOWN') {
    const current = this.wordSet();
    if (!this.currentSession() || !current || this.saving() || this.conflict()
      || (direction !== 'UP' && direction !== 'DOWN')) return;
    this.read?.unsubscribe(); this.detailRead?.unsubscribe(); this.wordListRead?.unsubscribe();
    this.loading.set(false); this.wordsLoading.set(false); this.setsLoading.set(false);
    this.saving.set(true); this.error.set(null);
    this.write = this.api.moveWordSet(current.id, current.draft.expectedCollectionVersion, direction)
      .pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
        next: (moved) => {
          if (!this.currentSession()) return;
          // Both the parent revision and the ordering are now stale. Do not swap local rows or invent metadata.
          this.wordSet.set(null); this.collection.set(null); this.wordRows.set(null); this.setRows.set(null);
          this.newWord = ''; this.newMeaning = ''; this.saving.set(false);
          this.load(0); this.browseWordSets(moved.collectionId); this.openWordSet(moved.id);
        },
        error: (error: HttpErrorResponse) => {
          if (!this.currentSession()) return;
          this.saving.set(false); this.fail(error);
          if (error.status === 422) this.error.set('adminVocab.moveSetRejected');
        },
      });
  }

  requestSetDeletion() {
    const current = this.wordSet();
    if (!this.currentSession() || !current || this.saving() || this.conflict()) return;
    this.read?.unsubscribe(); this.detailRead?.unsubscribe(); this.wordListRead?.unsubscribe();
    this.loading.set(false); this.wordsLoading.set(false); this.setsLoading.set(false);
    this.deleteSetTarget.set({ id: current.id, collectionId: current.collectionId,
      version: current.draft.expectedCollectionVersion, name: current.draft.name });
  }
  cancelSetDeletion() {
    if (this.currentSession(true) && !this.saving()) this.deleteSetTarget.set(null);
  }
  deleteEmptySet() {
    const target = this.deleteSetTarget();
    const current = this.wordSet();
    if (!this.currentSession(true) || !target || !current || this.saving() || this.conflict()
      || current.id !== target.id || current.collectionId !== target.collectionId
      || current.draft.expectedCollectionVersion !== target.version) return;
    this.saving.set(true); this.error.set(null);
    this.write = this.api.deleteEmptyWordSet(target.id, target.version).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (deleted) => {
        if (!this.currentSession(true)) return;
        this.deleteSetTarget.set(null); this.wordSet.set(null); this.wordRows.set(null); this.setRows.set(null);
        this.newWord = ''; this.newMeaning = ''; this.saving.set(false);
        this.load(0);
        this.browseWordSets(deleted.collectionId);
      },
      error: (error: HttpErrorResponse) => {
        if (!this.currentSession(true)) return;
        this.deleteSetTarget.set(null); this.saving.set(false); this.fail(error);
        if (error.status === 422) this.error.set('adminVocab.deleteEmptySetRejected');
      },
    });
  }

  private clearCollectionCreation() {
    this.newCollectionName = ''; this.newCollectionDescription = ''; this.newCollectionThumbnail = ''; this.newCollectionAccess = null;
  }
  restoreEditorFocus() {
    const opener = this.editorOpener;
    if (opener?.isConnected) opener.focus();
  }
  private rememberEditorFocus() {
    const active = this.document.activeElement;
    if (active instanceof HTMLElement && active !== this.document.body && !active.closest('[role="dialog"]')) this.editorOpener = active;
  }
  openCollectionCreation() {
    if (!this.currentSession() || this.saving()) return;
    this.rememberEditorFocus();
    this.detailRead?.unsubscribe();
    this.word.set(null); this.wordSet.set(null); this.collection.set(null); this.publication.set(null);
    this.clearCollectionCreation(); this.creatingCollection.set(true); this.error.set(null); this.conflict.set(false);
  }
  closeCollectionCreation(visible: boolean) {
    if (!visible && !this.saving()) { this.creatingCollection.set(false); this.clearCollectionCreation(); }
    // Closing/reopening must not remove the uncertain-create barrier.
  }
  resetCollectionCreation() {
    if (!this.currentSession() || this.saving() || !this.creatingCollection()) return;
    this.clearCollectionCreation(); this.collectionCreateUncertain.set(false); this.error.set(null); this.conflict.set(false);
  }
  createCollection() {
    if (!this.currentSession() || !this.creatingCollection() || this.saving() || this.collectionCreateUncertain()) return;
    const name = this.newCollectionName.trim(); const description = this.newCollectionDescription.trim();
    const thumbnailUrl = this.newCollectionThumbnail.trim(); const accessLevel = this.newCollectionAccess;
    if (!name || name.length > 200 || description.length > 1000 || thumbnailUrl.length > 500
      || (accessLevel !== 'FREE' && accessLevel !== 'PREMIUM')) return;
    this.saving.set(true); this.error.set(null);
    this.write = this.api.createCollection({ name, description: description || null, thumbnailUrl: thumbnailUrl || null, accessLevel })
      .pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
        next: (saved) => {
          if (!this.currentSession()) return;
          this.saving.set(false); this.creatingCollection.set(false); this.clearCollectionCreation();
          this.collection.set({ id: saved.id, draft: saved.draft }); this.newSetName = ''; this.newSetDescription = '';
          this.wordRows.set(null); this.setRows.set(null); this.load(0);
        },
        error: (error: HttpErrorResponse) => {
          if (!this.currentSession()) return;
          this.saving.set(false); this.fail(error);
          this.collectionCreateUncertain.set(this.conflict());
        },
      });
  }

  backToCatalog() {
    if (!this.currentSession() || this.saving()) return;
    this.wordListRead?.unsubscribe(); this.detailRead?.unsubscribe();
    this.workspaceCollection.set(null); this.selectedUnit.set(null); this.topicTarget.set(null);
    this.setCollectionId.set(null); this.selectedCollectionId.set(null); this.setRows.set(null); this.wordRows.set(null);
    this.setsLoading.set(false); this.wordsLoading.set(false); this.error.set(null);
    this.word.set(null); this.wordSet.set(null); this.collection.set(null); this.publication.set(null);
  }
  private selectWorkspace(collectionId: number) {
    if (this.workspaceCollection()?.id === collectionId) return;
    const row = this.catalog()?.items.find(row => row.id === collectionId);
    this.workspaceCollection.set({ id: collectionId, name: row?.name ?? this.collection()?.draft.name ?? String(collectionId) });
    this.topicTarget.set(null);
  }
  browseUnitWords(collectionId: number, unit: { id: number; name: string }, page = 0) {
    if (!this.currentSession() || this.saving() || !Number.isSafeInteger(unit.id) || unit.id < 1) return;
    if (this.selectedUnit()?.id !== unit.id) this.wordKeyword = '';
    this.selectWorkspace(collectionId); this.selectedUnit.set(unit);
    this.wordListRead?.unsubscribe(); this.detailRead?.unsubscribe();
    this.setCollectionId.set(null); this.setRows.set(null); this.setsLoading.set(false);
    this.selectedCollectionId.set(collectionId); this.wordRows.set(null); this.wordsLoading.set(true);
    this.word.set(null); this.wordSet.set(null); this.collection.set(null); this.publication.set(null);
    this.error.set(null); this.conflict.set(false);
    const safePage = Number.isSafeInteger(page) && page >= 0 ? page : 0;
    this.wordListRead = this.api.wordSetWords(unit.id, this.wordKeyword, safePage).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: data => { if (!this.currentSession()) return; this.wordRows.set(data); this.wordsLoading.set(false); },
      error: error => { if (!this.currentSession()) return; this.wordsLoading.set(false); this.fail(error); },
    });
  }
  reloadWords(page: number) {
    const parent = this.selectedCollectionId(); const unit = this.selectedUnit();
    if (parent === null) return;
    if (unit) this.browseUnitWords(parent, unit, page); else this.browseWords(parent, page);
  }
  browseWordSets(collectionId: number, page = 0) {
    if (!this.currentSession() || this.saving() || !Number.isSafeInteger(collectionId) || collectionId < 1) return;
    this.selectWorkspace(collectionId); this.selectedUnit.set(null);
    if (this.setCollectionId() !== collectionId) this.setKeyword = '';
    this.wordListRead?.unsubscribe(); this.detailRead?.unsubscribe();
    this.selectedCollectionId.set(null); this.wordRows.set(null); this.wordsLoading.set(false); this.wordKeyword = '';
    this.setCollectionId.set(collectionId); this.setRows.set(null); this.setsLoading.set(true);
    this.word.set(null); this.publication.set(null); this.collection.set(null); this.wordSet.set(null);
    this.newWord = ''; this.newMeaning = ''; this.newSetName = ''; this.newSetDescription = '';
    this.error.set(null); this.conflict.set(false);
    const safePage = Number.isSafeInteger(page) && page >= 0 ? page : 0;
    this.wordListRead = this.api.wordSets(collectionId, this.setKeyword, safePage).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (data) => { if (!this.currentSession()) return; this.setRows.set(data); this.setsLoading.set(false); },
      error: (error) => { if (!this.currentSession()) return; this.setsLoading.set(false); this.fail(error); },
    });
  }

  browseWords(collectionId: number, page = 0) {
    if (!this.currentSession() || this.saving() || !Number.isSafeInteger(collectionId) || collectionId < 1) return;
    this.selectWorkspace(collectionId); this.selectedUnit.set(null);
    if (this.selectedCollectionId() !== collectionId) this.wordKeyword = '';
    this.setCollectionId.set(null); this.setRows.set(null); this.setsLoading.set(false); this.setKeyword = '';
    this.wordListRead?.unsubscribe(); this.detailRead?.unsubscribe();
    this.selectedCollectionId.set(collectionId); this.wordRows.set(null); this.word.set(null); this.publication.set(null); this.collection.set(null); this.wordSet.set(null);
    this.wordsLoading.set(true); this.error.set(null); this.conflict.set(false);
    const safePage = Number.isSafeInteger(page) && page >= 0 ? page : 0;
    this.wordListRead = this.api.words(collectionId, this.wordKeyword, safePage).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (data) => { if (!this.currentSession()) return; this.wordRows.set(data); this.wordsLoading.set(false); },
      error: (error) => { if (!this.currentSession()) return; this.wordsLoading.set(false); this.fail(error); },
    });
  }

  load(page: number) {
    if (!this.currentSession() || this.saving()) return;
    this.read?.unsubscribe();
    this.loading.set(true); this.error.set(null); this.catalog.set(null);
    const safePage = Number.isSafeInteger(page) && page >= 0 ? page : 0;
    this.read = this.api.collections(this.keyword, safePage).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (data) => { if (!this.currentSession()) return; this.catalog.set(data); this.loading.set(false); },
      error: (error) => { if (!this.currentSession()) return; this.loading.set(false); this.fail(error); },
    });
  }
  openWord(id = this.wordId) {
    if (!this.currentSession() || this.saving() || !id || !Number.isSafeInteger(id) || id < 1) return;
    this.rememberEditorFocus();
    this.detailRead?.unsubscribe(); this.error.set(null); this.conflict.set(false); this.word.set(null); this.publication.set(null); this.collection.set(null); this.wordSet.set(null);
    this.detailRead = this.api.word(id).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (value) => { if (this.currentSession()) this.word.set(value); },
      error: (error) => { if (this.currentSession()) this.fail(error); },
    });
  }
  inspectPublication(id: number) {
    if (!this.currentSession() || this.saving()) return;
    this.rememberEditorFocus();
    this.detailRead?.unsubscribe(); this.error.set(null); this.conflict.set(false); this.publication.set(null); this.word.set(null); this.collection.set(null); this.wordSet.set(null);
    this.detailRead = this.api.publication(id).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (value) => { if (this.currentSession()) this.publication.set(value); },
      error: (error) => { if (this.currentSession()) this.fail(error); },
    });
  }
  openCollection(id: number, createSet = false) {
    if (!this.currentSession() || this.saving() || !Number.isSafeInteger(id) || id < 1) return;
    this.creatingSet.set(createSet);
    this.rememberEditorFocus();
    this.detailRead?.unsubscribe(); this.error.set(null); this.conflict.set(false);
    this.word.set(null); this.publication.set(null); this.collection.set(null); this.wordSet.set(null);
    this.newSetName = ''; this.newSetDescription = '';
    this.detailRead = this.api.collectionContent(id).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (value) => { if (this.currentSession()) this.collection.set(value); },
      error: (error) => { if (this.currentSession()) this.fail(error); },
    });
  }
  openWordSet(id = this.wordSetId, panel: 'details' | 'words' | 'import' | 'organization' = 'details') {
    if (!this.currentSession() || this.saving() || !id || !Number.isSafeInteger(id) || id < 1) return;
    this.editorPanel.set(panel);
    this.rememberEditorFocus();
    this.detailRead?.unsubscribe(); this.error.set(null); this.conflict.set(false);
    this.word.set(null); this.publication.set(null); this.collection.set(null); this.wordSet.set(null);
    this.newWord = ''; this.newMeaning = '';
    this.detailRead = this.api.wordSetContent(id).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (value) => { if (this.currentSession()) this.wordSet.set(value); },
      error: (error) => { if (this.currentSession()) this.fail(error); },
    });
  }
  saveWordSet() {
    const current = this.wordSet();
    if (!this.currentSession() || !current || this.saving() || this.conflict() || !current.draft.name.trim()) return;
    this.saving.set(true); this.error.set(null);
    this.write = this.api.saveWordSet(current).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (saved) => {
        if (!this.currentSession()) return;
        this.wordSet.set(saved); this.saving.set(false);
        if (this.selectedUnit()?.id === saved.id) this.selectedUnit.set({ id: saved.id, name: saved.draft.name });
        this.setRows.update((page) => page && this.setCollectionId() === saved.collectionId
          ? { ...page, items: page.items.map((row) => row.id === saved.id
            ? { ...row, name: saved.draft.name, description: saved.draft.description } : row) } : page);
        this.wordRows.update((page) => page && this.selectedCollectionId() === saved.collectionId
          ? { ...page, items: page.items.map((row) => row.wordSetId === saved.id ? { ...row, wordSetName: saved.draft.name } : row) } : page);
      },
      error: (error) => { if (!this.currentSession()) return; this.saving.set(false); this.fail(error); },
    });
  }
  createWord() {
    const current = this.wordSet();
    if (!this.currentSession() || !current || this.saving() || this.conflict()) return;
    const word = this.newWord.trim(); const meaning = this.newMeaning.trim();
    if (!word || !meaning || word.length > 100 || meaning.length > 255) return;
    this.saving.set(true); this.error.set(null);
    this.write = this.api.createWord(current.id, {
      expectedCollectionVersion: current.draft.expectedCollectionVersion, word, meaning,
    }).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (saved) => {
        if (!this.currentSession()) return;
        // The parent revision is now stale. Use the returned word, not a locally invented row/count.
        this.wordSet.set(null); this.wordRows.set(null); this.word.set(saved);
        this.newWord = ''; this.newMeaning = ''; this.saving.set(false);
        this.load(0);
      },
      error: (error) => { if (!this.currentSession()) return; this.saving.set(false); this.fail(error); },
    });
  }
  closeWordSet(visible: boolean) {
    if (!visible && !this.saving() && !this.deleteSetTarget()) { this.wordSet.set(null); this.newWord = ''; this.newMeaning = ''; }
  }
  saveCollection() {
    const current = this.collection();
    if (!this.currentSession() || !current || this.saving() || this.conflict() || !current.draft.name.trim()) return;
    this.saving.set(true); this.error.set(null);
    this.write = this.api.saveCollection(current).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (saved) => {
        if (!this.currentSession()) return;
        this.collection.set(saved); this.saving.set(false);
        if (this.workspaceCollection()?.id === saved.id) this.workspaceCollection.set({ id: saved.id, name: saved.draft.name });
        this.catalog.update((page) => page ? { ...page, items: page.items.map((row) => row.id === saved.id
          ? { ...row, name: saved.draft.name, description: saved.draft.description, thumbnailUrl: saved.draft.thumbnailUrl } : row) } : null);
      },
      error: (error) => { if (!this.currentSession()) return; this.saving.set(false); this.fail(error); },
    });
  }
  createWordSet() {
    const current = this.collection();
    if (!this.currentSession() || !current || this.saving() || this.conflict()) return;
    const name = this.newSetName.trim(); const description = this.newSetDescription.trim();
    if (!name || name.length > 200 || description.length > 500) return;
    this.saving.set(true); this.error.set(null);
    this.write = this.api.createWordSet(current.id, {
      expectedCollectionVersion: current.draft.expectedVersion, name, description: description || null,
    }).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (saved) => {
        if (!this.currentSession()) return;
        // The returned set includes the new parent version; never reuse the stale collection draft.
        this.collection.set(null); this.wordSet.set(saved); this.wordRows.set(null); this.setRows.set(null);
        this.newSetName = ''; this.newSetDescription = ''; this.newWord = ''; this.newMeaning = '';
        this.saving.set(false); this.load(0);
      },
      error: (error) => { if (!this.currentSession()) return; this.saving.set(false); this.fail(error); },
    });
  }
  closeCollection(visible: boolean) {
    if (!visible && !this.saving() && !this.deleteCollectionTarget()) { this.collection.set(null); this.newSetName = ''; this.newSetDescription = ''; }
  }
  saveWord() {
    const current = this.word();
    if (!this.currentSession() || !current || this.saving() || this.conflict()) return;
    this.saving.set(true); this.error.set(null);
    this.write = this.api.saveWord(current).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (saved) => {
        if (!this.currentSession()) return;
        this.word.set(saved); this.saving.set(false);
        this.wordRows.update((page) => page ? { ...page, items: page.items.map((row) => row.id === saved.id
          ? { ...row, word: saved.draft.word, meaning: saved.draft.meaning, contentVersion: saved.draft.expectedVersion } : row) } : null);
      },
      error: (error) => { if (!this.currentSession()) return; this.saving.set(false); this.fail(error); },
    });
  }
  changePublication() {
    const current = this.publication();
    if (!this.currentSession() || !current || this.saving() || this.conflict()) return;
    this.saving.set(true); this.error.set(null);
    this.write = this.api.publish(current, !current.published).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (saved) => {
        if (!this.currentSession()) return;
        this.publication.set(saved); this.saving.set(false);
        this.catalog.update((page) => page ? { ...page, items: page.items.map((row) => row.id === saved.id ? { ...row, isPublished: saved.published } : row) } : null);
      },
      error: (error) => { if (!this.currentSession()) return; this.saving.set(false); this.fail(error); },
    });
  }
  onEditorEscape(event: Event): void {
    if (event.defaultPrevented || this.saving() || !this.currentSession()) return;
    if (!this.word() && !this.collection() && !this.wordSet() && !this.publication() && !this.creatingCollection()) return;
    this.closeCollectionCreation(false);
    this.closeWord(false);
    this.closeCollection(false);
    this.closeWordSet(false);
    this.closePublication(false);
    event.preventDefault();
  }
  closeWord(visible: boolean) { if (!visible && !this.saving()) this.word.set(null); }
  closePublication(visible: boolean) { if (!visible && !this.saving()) this.publication.set(null); }
  private fail(error: HttpErrorResponse) {
    // A lost/5xx write response may have committed. Reload the authoritative version; never retry blindly.
    this.conflict.set(error.status === 409 || error.status === 408 || error.status === 0
      || (error.status >= 500 && error.headers?.get('X-Domain-Code') !== 'WRITES_DISABLED'));
    this.error.set(error.status === 409 ? 'adminVocab.conflict' : error.status === 403 || error.status === 401
      ? 'adminVocab.forbidden' : error.headers?.get('X-Domain-Code') === 'WRITES_DISABLED'
        ? 'adminVocab.disabled' : 'adminVocab.error');
  }
}
