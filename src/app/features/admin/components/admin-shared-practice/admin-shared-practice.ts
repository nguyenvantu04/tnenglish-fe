import { HttpClient } from '@angular/common/http';
import { DOCUMENT } from '@angular/common';
import {
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  DestroyRef,
  ElementRef,
  effect,
  inject,
  input,
  output,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { Router } from '@angular/router';
import { Menu, MenuModule } from 'primeng/menu';
import { MenuItem } from 'primeng/api';
import { timeout } from 'rxjs';
import { API_CONFIG } from '../../../../core/config/api.config';
import { ApiResponse } from '../../../../core/dto/api-response.dto';
import { AuthService } from '../../../../core/services/auth.service';
import { StrokeIcon } from '../../../../shared/components/stroke-icon/stroke-icon';
import { ToastService } from '../../../../shared/services/toast.service';
import { AdminConfirmDialogComponent } from '../admin-confirm-dialog/admin-confirm-dialog';

interface ContentState {
  fingerprint: string;
  contentId: string | null;
  version: number | null;
  counterpartId: number | null;
  targetModule: string;
}
interface SharedResult {
  contentId: string;
  version: number;
  lessonId: number;
  targetModule: string;
  created: boolean;
}

@Component({
  selector: 'app-admin-shared-practice',
  standalone: true,
  imports: [TranslocoDirective, MenuModule, StrokeIcon, AdminConfirmDialogComponent],
  host: { class: 'inline-flex h-8 shrink-0 items-center align-middle' },
  templateUrl: './admin-shared-practice.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AdminSharedPractice {
  readonly module = input.required<'dictation' | 'shadowing'>();
  readonly id = input.required<number>();
  readonly revision = input<string | number | null | undefined>();
  readonly blocked = input(false);
  readonly shareAllowed = input(true);
  readonly actions = input<MenuItem[]>([]);
  readonly busyChange = output<boolean>();
  readonly busy = signal(false);
  readonly preparing = signal(false);
  readonly confirmation = signal<ContentState | null>(null);
  readonly menuActions = signal<MenuItem[]>([]);
  private readonly menu = viewChild(Menu);
  private readonly http = inject(HttpClient);
  private readonly destroy = inject(DestroyRef);
  private readonly auth = inject(AuthService);
  private readonly document = inject(DOCUMENT);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly changeDetector = inject(ChangeDetectorRef);
  private readonly i18n = inject(TranslocoService);
  private readonly router = inject(Router);
  private readonly toast = inject(ToastService);
  private epoch = 0;

  constructor() {
    const escape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || (!this.confirmation() && !this.menu()?.visible)) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      if (this.confirmation()) this.cancel();
      else {
        this.menu()?.hide();
        this.restoreTrigger();
      }
    };
    this.document.addEventListener('keydown', escape, true);
    this.destroy.onDestroy(() => this.document.removeEventListener('keydown', escape, true));
    effect(() => {
      this.id();
      this.module();
      this.revision();
      this.auth.authRevision();
      untracked(() => {
        ++this.epoch;
        this.preparing.set(false);
        this.menu()?.hide();
        this.confirmation.set(null);
      });
    });
  }

  toggle(event: MouseEvent) {
    if (this.blocked() || this.busy()) return;
    const menu = this.menu();
    if (!menu) return;
    if (menu.visible) {
      menu.hide();
      return;
    }
    const epoch = ++this.epoch;
    const extras = this.actions().map((action) => ({
      ...action,
      command: () => {
        if (!this.blocked() && !this.busy()) {
          this.trigger()?.focus({ preventScroll: true });
          action.command?.({ item: action });
        }
      },
    }));
    this.menuActions.set(
      this.shareAllowed()
        ? [
            { label: this.i18n.translate('adminSharedPractice.working'), disabled: true },
            ...(extras.length ? [{ separator: true }] : []),
            ...extras.map((action) => ({ ...action, disabled: true })),
          ]
        : extras,
    );
    this.changeDetector.detectChanges();
    menu.toggle(event);
    if (!this.shareAllowed()) return;
    // Reading menu state must not disable/repaint every control in the parent page.
    this.preparing.set(true);
    this.http
      .get<ApiResponse<ContentState>>(this.url())
      .pipe(timeout(45000), takeUntilDestroyed(this.destroy))
      .subscribe({
        next: (value) => {
          if (epoch !== this.epoch) return;
          this.preparing.set(false);
          const state = value.data;
          if (!state?.fingerprint) {
            this.failedMenu(extras);
            return;
          }
          this.menuActions.set([
            this.reuseAction(state),
            ...(extras.length ? [{ separator: true }, ...extras] : []),
          ]);
        },
        error: () => {
          if (epoch !== this.epoch) return;
          this.preparing.set(false);
          this.failedMenu(extras);
        },
      });
  }

  private reuseAction(state: ContentState): MenuItem {
    const counterpart = state.counterpartId;
    if (counterpart) {
      const key =
        state.targetModule === 'dictation'
          ? 'adminSharedPractice.openDictation'
          : 'adminSharedPractice.openShadowing';
      return {
        label: this.i18n.translate(key, { id: counterpart }),
        command: () => {
          if (!this.blocked() && !this.busy())
            this.openCounterpart(state.targetModule, counterpart);
        },
      };
    }
    const key =
      this.module() === 'dictation'
        ? 'adminSharedPractice.toShadowing'
        : 'adminSharedPractice.toDictation';
    return {
      label: this.i18n.translate(key),
      command: () => {
        if (!this.blocked() && !this.busy()) {
          this.trigger()?.focus({ preventScroll: true });
          this.confirmation.set(state);
        }
      },
    };
  }

  private failedMenu(extras: MenuItem[]) {
    this.showError();
    this.menuActions.set([
      { label: this.i18n.translate('adminSharedPractice.unavailable'), disabled: true },
      ...(extras.length ? [{ separator: true }] : []),
      ...extras,
    ]);
  }
  private showError() {
    this.toast.error(this.i18n.translate('adminSharedPractice.error'));
  }
  private showResult(value: SharedResult) {
    const mode = value.targetModule === 'dictation' ? 'Dictation' : 'Shadowing';
    this.toast.success(
      this.i18n.translate(
        value.created ? 'adminSharedPractice.toastCreated' : 'adminSharedPractice.toastExisting',
        { mode, id: value.lessonId },
      ),
    );
  }
  private trigger() {
    return this.host.nativeElement.querySelector<HTMLButtonElement>(
      'button[data-practice-actions]',
    );
  }
  private restoreTrigger() {
    const panel = this.document.activeElement?.closest('.p-menu-overlay, .p-dialog');
    setTimeout(() => {
      const active = this.document.activeElement;
      if (
        !this.destroy.destroyed &&
        this.trigger()?.isConnected &&
        (active === this.document.body ||
          active === null ||
          this.host.nativeElement.contains(active) ||
          panel?.contains(active))
      ) {
        this.trigger()?.focus({ preventScroll: true });
      }
    }, 0);
  }
  cancel() {
    if (this.busy()) return;
    this.confirmation.set(null);
    this.restoreTrigger();
  }
  private openCounterpart(module: string, id: number) {
    if (module !== 'dictation' && module !== 'shadowing') return;
    void this.router.navigate(['/admin', module, 'lessons'], { queryParams: { lesson: id } });
  }
  private url() {
    return `${API_CONFIG.baseUrl}${this.module() === 'dictation' ? '/admin/dictation-lessons' : '/shadowing/admin/lessons'}/${this.id()}/shared-content`;
  }
  private pending(value: boolean) {
    this.busy.set(value);
    this.busyChange.emit(value);
  }
  confirm() {
    const state = this.confirmation();
    if (!state || this.blocked() || this.busy()) return;
    const epoch = this.epoch;
    this.pending(true);
    this.http
      .post<ApiResponse<SharedResult>>(this.url(), { expectedFingerprint: state.fingerprint })
      .pipe(timeout(90000), takeUntilDestroyed(this.destroy))
      .subscribe({
        next: (value) => {
          this.pending(false);
          if (epoch !== this.epoch) return;
          this.confirmation.set(null);
          if (!value.data) {
            this.showError();
            this.restoreTrigger();
            return;
          }
          this.showResult(value.data);
          this.restoreTrigger();
        },
        error: () => {
          this.pending(false);
          if (epoch !== this.epoch) return;
          this.confirmation.set(null);
          this.showError();
          this.restoreTrigger();
        },
      });
  }
}
