import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  HostListener,
  effect,
  inject,
  input,
  output,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NgSelectComponent, NgOptionComponent } from '@ng-select/ng-select';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { DialogModule } from 'primeng/dialog';
import { ButtonModule } from 'primeng/button';
import { Subscription } from 'rxjs';
import { AuthService } from '../../../core/services/auth.service';
import { ToastService } from '../../../shared/services/toast.service';
import { DropdownDefaultsDirective } from '../../../shared/directives/dropdown-defaults';
import { PersonalWordSetsApi } from '../api/personal-word-sets.api';
import { PersonalWordSet, SavedWordDto } from '../api/wordlist.models';

export type PersonalSetDialogMode = 'create' | 'edit' | 'share' | 'delete' | 'addWord';
@Component({
  selector: 'app-personal-word-set-dialog',
  standalone: true,
  imports: [
    FormsModule,
    NgSelectComponent,
    NgOptionComponent,
    DropdownDefaultsDirective,
    TranslocoDirective,
    DialogModule,
    ButtonModule,
  ],
  templateUrl: './personal-word-set-dialog.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PersonalWordSetDialog {
  readonly mode = input<PersonalSetDialogMode | null>(null);
  readonly set = input<PersonalWordSet | null>(null);
  readonly sets = input<PersonalWordSet[]>([]);
  readonly word = input<SavedWordDto | null>(null);
  readonly closed = output<void>();
  readonly changed = output<number | null>();
  readonly created = output<{ id: number; next: 'add' | 'import' | 'later' }>();
  readonly nextAction = signal<'add' | 'import' | 'later'>('add');
  private readonly api = inject(PersonalWordSetsApi);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly auth = inject(AuthService);
  private readonly toast = inject(ToastService);
  private readonly transloco = inject(TranslocoService);
  private readonly destroy = inject(DestroyRef);
  readonly nameInput = viewChild<ElementRef<HTMLInputElement>>('nameInput');
  readonly name = signal('');
  readonly description = signal('');
  readonly targetId = signal<number | null>(null);
  readonly busy = signal(false);
  readonly error = signal<string | null>(null);
  readonly current = signal<PersonalWordSet | null>(null);
  readonly copied = signal(false);
  readonly confirmShare = signal<'rotate' | 'revoke' | null>(null);
  private requestId = '';
  private request?: Subscription;
  private revision = 0;
  private returnFocus: HTMLElement | null = null;
  readonly select = viewChild<NgSelectComponent>('targetSelect');
  readonly selectKey = (e: KeyboardEvent) => e.key !== 'Escape' || !!this.select()?.isOpen();
  constructor() {
    effect(() => {
      const mode = this.mode();
      const revision = this.auth.authRevision();
      untracked(() => {
        const set = mode === 'create' ? null : this.set();
        this.request?.unsubscribe();
        this.revision = revision;
        this.busy.set(false);
        this.error.set(null);
        this.copied.set(false);
        this.confirmShare.set(null);
        this.current.set(set);
        this.name.set(set?.name ?? '');
        this.description.set(set?.description ?? '');
        this.targetId.set(null);
        this.nextAction.set('add');
        this.requestId = crypto.randomUUID();
        if (
          mode &&
          document.activeElement instanceof HTMLElement &&
          !document.activeElement.closest('[role="dialog"]')
        )
          this.returnFocus = document.activeElement;
      });
    });
    this.destroy.onDestroy(() => this.request?.unsubscribe());
  }
  shown(): void {
    const name = this.nameInput()?.nativeElement;
    if (name) name.focus({ preventScroll: true });
    else if (this.mode() === 'addWord') this.select()?.focus();
    else
      this.host.nativeElement
        .querySelector<HTMLElement>('[role="dialog"] button:not(:disabled)')
        ?.focus({ preventScroll: true });
  }
  @HostListener('document:keydown.escape', ['$event'])
  escape(e: Event): void {
    if (!this.mode() || this.busy() || e.defaultPrevented) return;
    e.preventDefault();
    if (this.confirmShare()) this.confirmShare.set(null);
    else this.close();
  }
  close(): void {
    if (this.busy()) return;
    this.closed.emit();
    setTimeout(
      () => this.returnFocus?.isConnected && this.returnFocus.focus({ preventScroll: true }),
    );
  }
  shareLink(): string {
    const token = this.current()?.shareToken;
    return token ? `${location.origin}/shared/word-sets/${token}` : '';
  }
  async copyLink(): Promise<void> {
    try {
      await navigator.clipboard.writeText(this.shareLink());
      this.copied.set(true);
    } catch {
      this.error.set('wordlist.sets.copyManually');
    }
  }
  submit(): void {
    if (this.busy()) return;
    const mode = this.mode(),
      set = this.current();
    if (mode === 'create' || mode === 'edit') {
      if (!this.name().trim()) return;
      this.run(
        mode === 'create'
          ? this.api.create(this.name().trim(), this.description().trim(), this.requestId)
          : this.api.update(set!.id, this.name().trim(), this.description().trim()),
        (value) => {
          if (mode === 'create') {
            this.toast.success(
              this.transloco.translate('wordlist.toast.setCreated', { name: value.name }),
            );
            this.closed.emit();
            this.created.emit({ id: value.id, next: this.nextAction() });
          } else {
            this.toast.success(
              this.transloco.translate('wordlist.toast.setUpdated', { name: value.name }),
            );
            this.changed.emit(value.id);
            this.close();
          }
        },
      );
    } else if (mode === 'delete' && set) {
      this.run(this.api.remove(set.id), () => {
        this.toast.success(
          this.transloco.translate('wordlist.toast.setDeleted', { name: set.name }),
        );
        this.changed.emit(null);
        this.close();
      });
    } else if (mode === 'addWord' && this.targetId() && this.word()) {
      this.run(this.api.members(this.targetId()!, [this.word()!.id], true), () => {
        this.toast.success(this.transloco.translate('wordlist.toast.wordAdded'));
        this.changed.emit(this.set()?.id ?? null);
        this.close();
      });
    }
  }
  updateShare(action: 'enable' | 'rotate' | 'revoke'): void {
    const set = this.current();
    if (!set || this.busy()) return;
    this.run(this.api.share(set.id, action !== 'revoke', action === 'rotate'), (result) => {
      this.current.set(result);
      this.confirmShare.set(null);
      this.copied.set(false);
      this.changed.emit(result.id);
    });
  }
  private run<T>(request: import('rxjs').Observable<T>, success: (result: T) => void): void {
    this.busy.set(true);
    this.error.set(null);
    const revision = this.revision;
    this.request = request.pipe(takeUntilDestroyed(this.destroy)).subscribe({
      next: (result) => {
        if (revision !== this.auth.authRevision()) return;
        this.busy.set(false);
        success(result);
      },
      error: () => {
        this.busy.set(false);
        this.error.set('wordlist.sets.operationError');
        this.toast.error(this.transloco.translate('wordlist.sets.operationError'));
      },
    });
  }
}
