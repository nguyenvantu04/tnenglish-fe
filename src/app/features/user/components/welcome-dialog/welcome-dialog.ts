import { isPlatformBrowser, DOCUMENT } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  PLATFORM_ID,
  afterNextRender,
  effect,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { HttpErrorResponse } from '@angular/common/http';
import { NavigationEnd, Router } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { TranslocoDirective } from '@jsverse/transloco';
import { filter, Subscription } from 'rxjs';
import { AuthService } from '../../../../core/services/auth.service';
import { UserService } from '../../services/user-service';
import { UserResponse } from '../../dto/user.dto';
import { normalizeDisplayName, userDisplayName, validDisplayName } from '../../dto/display-name';
import { MascotComponent } from '../../../../shared/components/mascot/mascot';
import { BrandLogoComponent } from '../../../../shared/components/brand-logo/brand-logo';
import { StrokeIcon } from '../../../../shared/components/stroke-icon/stroke-icon';
import { LanguageSwitcherComponent } from '../../../../shared/components/language-switcher/language-switcher';

/** Account-scoped welcome. No routing change or browser-only completion flag. */
@Component({
  selector: 'app-welcome-dialog',
  standalone: true,
  imports: [
    FormsModule,
    TranslocoDirective,
    MascotComponent,
    BrandLogoComponent,
    StrokeIcon,
    LanguageSwitcherComponent,
  ],
  templateUrl: './welcome-dialog.html',
  styleUrl: './welcome-dialog.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class WelcomeDialogComponent {
  private readonly auth = inject(AuthService);
  private readonly users = inject(UserService);
  private readonly router = inject(Router);
  private readonly destroy = inject(DestroyRef);
  private readonly document = inject(DOCUMENT);
  private readonly browser = isPlatformBrowser(inject(PLATFORM_ID));
  readonly dialog = viewChild<ElementRef<HTMLDialogElement>>('dialog');
  readonly nameInput = viewChild<ElementRef<HTMLInputElement>>('nameInput');
  readonly name = signal('');
  readonly confirmedName = signal('');
  readonly phase = signal<'name' | 'success'>('name');
  readonly busy = signal(false);
  readonly error = signal('');
  readonly mascotMotion = signal<'wave' | 'idle' | 'celebrate' | 'static'>('static');
  private ready = false;
  private revision = -1;
  private account: UserResponse | null = null;
  private dismissedAccount: string | null = null;
  private request?: Subscription;
  private saveRequest?: Subscription;
  private motionTimer?: ReturnType<typeof setTimeout>;
  private finishTimer?: ReturnType<typeof setTimeout>;
  private motionPreference?: MediaQueryList;
  private opener: HTMLElement | null = null;
  private focusFrame = 0;
  private motionCleanup?: () => void;

  constructor() {
    afterNextRender(() => {
      this.ready = true;
      this.motionPreference = window.matchMedia('(prefers-reduced-motion: reduce)');
      const change = () => {
        clearTimeout(this.motionTimer);
        this.mascotMotion.set(
          !this.motionPreference?.matches &&
            this.dialog()?.nativeElement.open &&
            this.phase() === 'name'
            ? 'idle'
            : 'static',
        );
      };
      this.motionPreference.addEventListener('change', change);
      this.motionCleanup = () => this.motionPreference?.removeEventListener('change', change);
      this.syncSession();
    });
    effect(() => {
      this.auth.authRevision();
      this.auth.isAuthenticated();
      this.syncSession();
    });
    effect(() => {
      this.dialog();
      this.maybeOpen();
    });
    this.router.events
      .pipe(
        filter((event) => event instanceof NavigationEnd),
        takeUntilDestroyed(),
      )
      .subscribe(() => this.maybeOpen());
    this.users.profileUpdates$.pipe(takeUntilDestroyed()).subscribe((user) => {
      if (this.account?.id !== user.id) return;
      this.account = user;
      // Updates from another mounted profile form must not leave a stale welcome open.
      if (user.welcomeRequired === false && !this.busy() && this.phase() === 'name') this.hide();
    });
    this.destroy.onDestroy(() => {
      this.request?.unsubscribe();
      this.saveRequest?.unsubscribe();
      clearTimeout(this.motionTimer);
      clearTimeout(this.finishTimer);
      this.motionCleanup?.();
      if (this.browser) cancelAnimationFrame(this.focusFrame);
      this.dialog()?.nativeElement.close();
    });
  }

  private syncSession(): void {
    if (!this.browser || !this.ready) return;
    const revision = this.auth.authRevision();
    if (revision === this.revision) return;
    this.revision = revision;
    this.request?.unsubscribe();
    this.saveRequest?.unsubscribe();
    this.hide(false);
    this.account = null;
    this.dismissedAccount = null;
    this.busy.set(false);
    if (!this.auth.isAuthenticated()) return;
    this.request = this.users.getMe().subscribe({
      next: (response) => {
        if (revision !== this.auth.authRevision()) return;
        this.account = response.data ?? null;
        this.maybeOpen();
      },
      // The main page/sidebar already owns profile-load recovery. Do not block learning.
      error: () => {},
    });
  }

  private maybeOpen(): void {
    if (
      !this.ready ||
      !this.auth.isAuthenticated() ||
      this.revision !== this.auth.authRevision() ||
      this.account?.welcomeRequired !== true ||
      this.dismissedAccount === this.account.id
    )
      return;
    const path = this.router.url.split(/[?#]/, 1)[0];
    if (!/^\/(home|vocab)(\/|$)/.test(path)) return;
    const dialog = this.dialog()?.nativeElement;
    if (!dialog || dialog.open) return;
    this.name.set(userDisplayName(this.account));
    this.confirmedName.set('');
    this.phase.set('name');
    this.error.set('');
    this.busy.set(false);
    this.opener =
      this.document.activeElement instanceof HTMLElement ? this.document.activeElement : null;
    dialog.showModal();
    this.focusFrame = requestAnimationFrame(() => {
      dialog.querySelector<HTMLElement>('[data-heading]')?.focus({ preventScroll: true });
    });
    this.mascotMotion.set(this.motionPreference?.matches ? 'static' : 'wave');
    clearTimeout(this.motionTimer);
    if (!this.motionPreference?.matches)
      this.motionTimer = setTimeout(() => this.mascotMotion.set('idle'), 1600);
  }

  submit(event: Event): void {
    event.preventDefault();
    if (this.busy() || this.phase() !== 'name') return;
    const raw = this.name();
    const name = normalizeDisplayName(raw);
    if (!name || !validDisplayName(name) || /[\p{Cc}\p{Cf}]/u.test(raw)) {
      this.error.set(
        !name ? 'welcome.required' : raw.includes('@') ? 'welcome.email' : 'welcome.invalid',
      );
      this.nameInput()?.nativeElement.focus();
      return;
    }
    this.name.set(name);
    this.save(false, name);
  }

  skip(): void {
    if (!this.busy() && this.phase() === 'name') this.save(true);
  }

  private save(skip: boolean, displayName?: string): void {
    if (!this.account || this.revision !== this.auth.authRevision()) return;
    const revision = this.revision;
    const accountId = this.account.id;
    this.busy.set(true);
    this.error.set('');
    this.saveRequest = this.users.completeWelcome({ skip, displayName }).subscribe({
      next: (response) => {
        if (revision !== this.auth.authRevision() || this.account?.id !== accountId) return;
        const user = response.data;
        this.busy.set(false);
        if (!user || user.id !== accountId || user.welcomeRequired !== false) {
          this.error.set('welcome.saveError');
          return;
        }
        this.account = user;
        this.dismissedAccount = accountId;
        if (skip) {
          this.hide();
          return;
        }
        this.confirmedName.set(userDisplayName(user));
        this.phase.set('success');
        clearTimeout(this.motionTimer);
        this.mascotMotion.set(this.motionPreference?.matches ? 'static' : 'celebrate');
        if (!this.motionPreference?.matches)
          this.motionTimer = setTimeout(() => this.mascotMotion.set('static'), 1000);
        this.focusFrame = requestAnimationFrame(() => {
          this.dialog()
            ?.nativeElement.querySelector<HTMLElement>('[data-success]')
            ?.focus({ preventScroll: true });
        });
        this.finishTimer = setTimeout(() => this.hide(), 2000);
      },
      error: (error: HttpErrorResponse) => {
        if (revision !== this.auth.authRevision() || this.account?.id !== accountId) return;
        this.busy.set(false);
        this.error.set(
          error.status === 400
            ? 'welcome.invalid'
            : error.status === 401
              ? 'welcome.sessionError'
              : 'welcome.saveError',
        );
      },
    });
  }

  cancel(event: Event): void {
    event.preventDefault();
    if (this.busy()) return;
    if (this.account) this.dismissedAccount = this.account.id;
    // Escape is a local dismissal, not an implicit account write. Remind next login.
    this.hide();
  }

  private hide(restoreFocus = true): void {
    clearTimeout(this.motionTimer);
    clearTimeout(this.finishTimer);
    cancelAnimationFrame(this.focusFrame);
    this.mascotMotion.set('static');
    const dialog = this.dialog()?.nativeElement;
    const wasOpen = dialog?.open;
    dialog?.close();
    if (wasOpen && restoreFocus) {
      const openerVisible =
        this.opener?.isConnected &&
        this.opener !== this.document.body &&
        this.opener.getClientRects().length > 0 &&
        (!this.opener.closest('dialog') || this.opener.closest('dialog')?.open);
      const target = openerVisible
        ? this.opener
        : this.document.querySelector<HTMLElement>('main h1, main, [data-account-trigger]');
      if (target) {
        const addedTabIndex = !target.hasAttribute('tabindex') && !target.matches('button,a,input');
        if (addedTabIndex) target.setAttribute('tabindex', '-1');
        target.focus({ preventScroll: true });
        if (addedTabIndex) target.removeAttribute('tabindex');
      }
    }
    this.opener = null;
  }
}
