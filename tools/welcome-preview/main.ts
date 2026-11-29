import {
  AfterViewInit,
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  Injectable,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { bootstrapApplication } from '@angular/platform-browser';
import { FormsModule } from '@angular/forms';
import {
  provideTransloco,
  TranslocoDirective,
  TranslocoLoader,
  TranslocoService,
  Translation,
} from '@jsverse/transloco';
import { of } from 'rxjs';
import { MascotComponent } from '../../src/app/shared/components/mascot/mascot';
import { BrandLogoComponent } from '../../src/app/shared/components/brand-logo/brand-logo';
import { StrokeIcon } from '../../src/app/shared/components/stroke-icon/stroke-icon';
import { VI, EN } from './preview.i18n';
@Injectable()
class PreviewLoader implements TranslocoLoader {
  getTranslation(lang: string) {
    return of((lang === 'en' ? EN : VI) as Translation);
  }
}
@Component({
  selector: 'app-root',
  standalone: true,
  imports: [FormsModule, TranslocoDirective, MascotComponent, BrandLogoComponent, StrokeIcon],
  templateUrl: './preview.html',
  styleUrl: './preview.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class WelcomePreview implements AfterViewInit {
  readonly lang = inject(TranslocoService);
  private readonly destroy = inject(DestroyRef);
  readonly dialog = viewChild<ElementRef<HTMLDialogElement>>('dialog');
  readonly nameInput = viewChild<ElementRef<HTMLInputElement>>('nameInput');
  readonly replay = viewChild<ElementRef<HTMLButtonElement>>('replay');
  readonly name = signal('');
  readonly savedName = signal('');
  readonly error = signal('');
  readonly phase = signal<'name' | 'success'>('name');
  readonly mascotMotion = signal<'wave' | 'idle' | 'celebrate' | 'static'>('static');
  private readonly motionPreference = window.matchMedia('(prefers-reduced-motion: reduce)');
  private finishTimer?: ReturnType<typeof setTimeout>;
  private motionTimer?: ReturnType<typeof setTimeout>;
  constructor() {
    const language = new URLSearchParams(location.search).get('lang') === 'en' ? 'en' : 'vi';
    this.lang.setActiveLang(language);
    document.documentElement.lang = language;
    const onMotionChange = () => {
      clearTimeout(this.motionTimer);
      this.mascotMotion.set(
        !this.motionPreference.matches &&
          this.dialog()?.nativeElement.open &&
          this.phase() === 'name'
          ? 'idle'
          : 'static',
      );
    };
    this.motionPreference.addEventListener('change', onMotionChange);
    this.destroy.onDestroy(() => {
      clearTimeout(this.finishTimer);
      clearTimeout(this.motionTimer);
      this.motionPreference.removeEventListener('change', onMotionChange);
    });
  }
  ngAfterViewInit() {
    this.open();
  }
  open() {
    clearTimeout(this.finishTimer);
    clearTimeout(this.motionTimer);
    this.phase.set('name');
    this.error.set('');
    this.name.set(this.savedName());
    this.mascotMotion.set(this.motionPreference.matches ? 'static' : 'wave');
    const dialog = this.dialog()?.nativeElement;
    if (dialog && !dialog.open) dialog.showModal();
    dialog?.querySelector<HTMLElement>('[data-heading]')?.focus({ preventScroll: true });
    if (!this.motionPreference.matches) {
      this.motionTimer = setTimeout(() => this.mascotMotion.set('idle'), 1600);
    }
  }
  toggleLang() {
    const next = this.lang.getActiveLang() === 'vi' ? 'en' : 'vi';
    this.lang.setActiveLang(next);
    document.documentElement.lang = next;
  }
  submit(event: Event) {
    event.preventDefault();
    if (this.phase() !== 'name') return;
    const name = this.name().normalize('NFC').trim().replace(/\s+/gu, ' ');
    const count = Array.from(name).length;
    const key = !name
      ? 'required'
      : name.includes('@')
        ? 'email'
        : count < 2 || count > 30 || /[\p{Cc}\p{Cf}<>]/u.test(name)
          ? 'invalid'
          : '';
    if (key) {
      this.error.set('welcome.' + key);
      this.nameInput()?.nativeElement.focus();
      return;
    }
    this.name.set(name);
    this.savedName.set(name);
    this.error.set('');
    this.phase.set('success');
    clearTimeout(this.motionTimer);
    this.mascotMotion.set(this.motionPreference.matches ? 'static' : 'celebrate');
    if (!this.motionPreference.matches) {
      this.motionTimer = setTimeout(() => this.mascotMotion.set('static'), 1000);
    }
    requestAnimationFrame(() =>
      this.dialog()
        ?.nativeElement.querySelector<HTMLElement>('[data-success]')
        ?.focus({ preventScroll: true }),
    );
    this.finishTimer = setTimeout(() => this.close(), 2000);
  }
  close() {
    clearTimeout(this.finishTimer);
    clearTimeout(this.motionTimer);
    this.mascotMotion.set('static');
    this.dialog()?.nativeElement.close();
    this.replay()?.nativeElement.focus({ preventScroll: true });
  }
  cancel(event: Event) {
    event.preventDefault();
    this.close();
  }
}
bootstrapApplication(WelcomePreview, {
  providers: [
    provideTransloco({
      config: {
        availableLangs: ['vi', 'en'],
        defaultLang: 'vi',
        reRenderOnLangChange: true,
        prodMode: false,
      },
      loader: PreviewLoader,
    }),
  ],
}).catch((error) => console.error(error));
