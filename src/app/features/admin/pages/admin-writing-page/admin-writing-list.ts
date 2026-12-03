import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { DecimalPipe } from '@angular/common';
import { TranslocoDirective } from '@jsverse/transloco';
import { firstValueFrom } from 'rxjs';
import { NgOptionComponent, NgSelectComponent } from '@ng-select/ng-select';
import { DropdownDefaultsDirective } from '../../../../shared/directives/dropdown-defaults';
import { WritingApi, writingError } from '../../../writing/api/writing.api';
import { WritingTaskTypesStore } from '../../../writing/api/writing-task-types.store';
import { AdminWritingTask, WritingPage } from '../../../writing/api/writing.models';
import { StrokeIcon } from '../../../../shared/components/stroke-icon/stroke-icon';
import { AdminWritingTypes } from '../../components/admin-writing-types/admin-writing-types';
@Component({
  selector: 'app-admin-writing-list',
  standalone: true,
  imports: [
    RouterLink,
    DecimalPipe,
    TranslocoDirective,
    ReactiveFormsModule,
    StrokeIcon,
    AdminWritingTypes,
    NgSelectComponent,
    NgOptionComponent,
    DropdownDefaultsDirective,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './admin-writing-list.html',
  styleUrl: '../../styles/admin-shells.css',
})
export class AdminWritingList {
  private readonly api = inject(WritingApi);
  private readonly typeManager = viewChild(AdminWritingTypes);
  canLeave() {
    return this.typeManager()?.canLeave() ?? true;
  }
  readonly search = new FormControl('', { nonNullable: true });
  readonly level = new FormControl<string | null>(null);
  readonly type = new FormControl<string | null>(null);
  readonly state = new FormControl<string | null>(null);
  readonly levels = ['A1', 'A2', 'B1', 'B2'];
  readonly taskTypes = inject(WritingTaskTypesStore);
  readonly states = ['DRAFT', 'PUBLISHED', 'ARCHIVED', 'blocked'];
  readonly page = signal<WritingPage<AdminWritingTask> | null>(null);
  readonly loading = signal(false);
  readonly operations = signal<{
    state: string; usage_state: string; count: number;
    inputTokens: number | null; outputTokens: number | null;
  }[]>([]);
  readonly operationsLoading = signal(false);
  readonly operationsError = signal(false);
  private dead = false;
  readonly error = signal('');
  private request = 0;
  constructor() {
    void this.taskTypes.load(true);
    inject(DestroyRef).onDestroy(() => {
      ++this.request;
      this.dead = true;
    });
    void this.load();
  }
  async loadOperations(event: Event) {
    if (!(event.target as HTMLDetailsElement).open || this.operationsLoading()) return;
    this.operationsLoading.set(true);
    this.operationsError.set(false);
    this.operations.set([]);
    try {
      const rows = await firstValueFrom(this.api.operations());
      if (!this.dead) this.operations.set(rows);
    } catch {
      if (!this.dead) this.operationsError.set(true);
    } finally {
      if (!this.dead) this.operationsLoading.set(false);
    }
  }
  async load(page = 0) {
    const request = ++this.request;
    this.loading.set(true);
    this.error.set('');
    try {
      const data = await firstValueFrom(
        this.api.adminLessons(
          this.search.value,
          page,
          this.level.value,
          this.type.value,
          this.state.value,
        ),
      );
      if (request === this.request) this.page.set(data);
    } catch (e) {
      if (request === this.request) this.error.set(writingError(e));
    } finally {
      if (request === this.request) this.loading.set(false);
    }
  }
}
