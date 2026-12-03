import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  HostListener,
  effect,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { HttpErrorResponse } from '@angular/common/http';
import { TranslocoDirective } from '@jsverse/transloco';
import { DialogModule } from 'primeng/dialog';
import { firstValueFrom, timeout } from 'rxjs';
import { WritingApi, writingError } from '../../../writing/api/writing.api';
import { WritingTaskTypesStore } from '../../../writing/api/writing-task-types.store';
import { SaveWritingTaskType, WritingTaskType } from '../../../writing/api/writing.models';
import { StrokeIcon } from '../../../../shared/components/stroke-icon/stroke-icon';
import { AuthService } from '../../../../core/services/auth.service';

@Component({
  selector: 'app-admin-writing-types',
  standalone: true,
  imports: [ReactiveFormsModule, TranslocoDirective, DialogModule, StrokeIcon],
  templateUrl: './admin-writing-types.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AdminWritingTypes {
  readonly catalog = inject(WritingTaskTypesStore);
  private readonly api = inject(WritingApi);
  readonly auth = inject(AuthService);
  readonly visible = signal(false);
  readonly editing = signal(false);
  readonly selected = signal<WritingTaskType | null>(null);
  readonly busy = signal(false);
  readonly error = signal('');
  readonly saved = signal(false);
  readonly discard = signal(false);
  private readonly launchButton = viewChild<ElementRef<HTMLButtonElement>>('launchButton');
  private readonly keepButton = viewChild<ElementRef<HTMLButtonElement>>('keepButton');
  private readonly codeInput = viewChild<ElementRef<HTMLInputElement>>('codeInput');
  private readonly errorPanel = viewChild<ElementRef<HTMLElement>>('errorPanel');
  private focus(target: () => HTMLElement | undefined) {
    setTimeout(() => {
      if (!this.dead) target()?.focus();
    }, 0);
  }
  private askDiscard() {
    this.discard.set(true);
    this.focus(() => this.keepButton()?.nativeElement);
  }
  keepEditing() {
    this.discard.set(false);
    this.focus(() => this.codeInput()?.nativeElement);
  }
  private dead = false;
  private pending: { id: string | null; body: SaveWritingTaskType; key: string } | null = null;
  readonly form = new FormGroup({
    code: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required, Validators.pattern('[A-Z][A-Z0-9_]{0,15}')],
    }),
    nameVi: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required, Validators.maxLength(100), Validators.pattern(/\S/)],
    }),
    nameEn: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required, Validators.maxLength(100), Validators.pattern(/\S/)],
    }),
    descriptionVi: new FormControl('', {
      nonNullable: true,
      validators: Validators.maxLength(600),
    }),
    descriptionEn: new FormControl('', {
      nonNullable: true,
      validators: Validators.maxLength(600),
    }),
    sortOrder: new FormControl(40, {
      nonNullable: true,
      validators: [
        Validators.required,
        Validators.min(0),
        Validators.max(9999),
        Validators.pattern('\\d+'),
      ],
    }),
    active: new FormControl(true, { nonNullable: true }),
  });
  constructor() {
    inject(DestroyRef).onDestroy(() => (this.dead = true));
    effect(() => {
      if (this.auth.isAuthenticated()) return;
      // PrimeNG portals live outside the hidden admin shell. Close and clear them too.
      this.visible.set(false);
      this.editing.set(false);
      this.discard.set(false);
      this.selected.set(null);
      this.pending = null;
      this.form.reset();
    });
  }
  open() {
    if (!this.auth.isAuthenticated()) return;
    this.visible.set(true);
    this.editing.set(false);
    this.discard.set(false);
    this.saved.set(false);
    this.error.set('');
    void this.catalog.load(true);
  }
  edit(type: WritingTaskType | null) {
    this.selected.set(type);
    this.pending = null;
    this.error.set('');
    this.saved.set(false);
    this.form.reset({
      code: type?.code ?? '',
      nameVi: type?.name.vi ?? '',
      nameEn: type?.name.en ?? '',
      descriptionVi: type?.description.vi ?? '',
      descriptionEn: type?.description.en ?? '',
      sortOrder: type?.sortOrder ?? 40,
      active: type?.active ?? true,
    });
    this.editing.set(true);
    this.focus(() => this.codeInput()?.nativeElement);
  }
  back() {
    if (this.busy() || this.pending) return;
    if (this.form.dirty) {
      this.askDiscard();
      return;
    }
    this.editing.set(false);
  }
  close() {
    if (this.busy() || this.pending) return;
    if (this.editing() && this.form.dirty) {
      this.askDiscard();
      return;
    }
    this.visible.set(false);
  }
  discardEdits() {
    this.discard.set(false);
    this.editing.set(false);
    this.form.markAsPristine();
    this.error.set('');
    void this.catalog.load(true);
  }
  canLeave() {
    return !this.visible();
  }
  @HostListener('document:keydown.escape', ['$event']) escape(event: Event) {
    if (!this.visible() || event.defaultPrevented) return;
    event.preventDefault();
    if (this.discard()) this.keepEditing();
    else this.close();
  }
  restoreFocus() {
    if (!this.auth.isAuthenticated()) return;
    this.focus(() => this.launchButton()?.nativeElement);
  }
  @HostListener('window:beforeunload', ['$event']) beforeUnload(event: BeforeUnloadEvent) {
    if (this.busy() || this.pending || (this.visible() && this.editing() && this.form.dirty)) {
      event.preventDefault();
      event.returnValue = '';
    }
  }
  async save() {
    if (this.busy() || this.discard()) return;
    if (!this.pending && (this.catalog.unavailable() || this.catalog.loading())) return;
    this.form.markAllAsTouched();
    if (!this.pending && this.form.invalid) {
      this.error.set('WRITING_TYPE_INVALID');
      this.focus(() => this.errorPanel()?.nativeElement);
      return;
    }
    const f = this.form.getRawValue();
    this.pending ??= {
      id: this.selected()?.id ?? null,
      key: crypto.randomUUID(),
      body: {
        code: f.code,
        name: { vi: f.nameVi.trim(), en: f.nameEn.trim() },
        description: { vi: f.descriptionVi.trim(), en: f.descriptionEn.trim() },
        sortOrder: f.sortOrder,
        active: f.active,
        expectedRevision: this.selected()?.revision ?? 0,
      },
    };
    this.busy.set(true);
    this.error.set('');
    try {
      await firstValueFrom(
        this.api
          .saveTaskType(this.pending.id, this.pending.body, this.pending.key)
          .pipe(timeout(15000)),
      );
      if (this.dead) return;
      this.pending = null;
      this.form.markAsPristine();
      this.editing.set(false);
      this.saved.set(true);
      await this.catalog.load(true);
    } catch (e) {
      if (this.dead) return;
      const code = writingError(e);
      if (e instanceof HttpErrorResponse && e.status >= 400 && e.status < 500 && e.status !== 408)
        this.pending = null;
      this.error.set(code);
      this.focus(() => this.errorPanel()?.nativeElement);
    } finally {
      if (!this.dead) this.busy.set(false);
    }
  }
  locked() {
    return this.busy() || Boolean(this.pending);
  }
}
