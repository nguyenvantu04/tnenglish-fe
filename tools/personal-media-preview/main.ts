import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  Injectable,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { bootstrapApplication } from '@angular/platform-browser';
import {
  provideTransloco,
  TranslocoDirective,
  TranslocoLoader,
  TranslocoService,
} from '@jsverse/transloco';
import { of } from 'rxjs';
import { StrokeIcon } from '../../src/app/shared/components/stroke-icon/stroke-icon';
import { VI, EN } from './preview.i18n';

@Injectable()
class PreviewLoader implements TranslocoLoader {
  getTranslation(lang: string) {
    return of(lang === 'en' ? EN : VI);
  }
}
@Component({
  selector: 'app-root',
  standalone: true,
  imports: [TranslocoDirective, StrokeIcon],
  templateUrl: './preview.html',
  styleUrl: './preview.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class PersonalMediaPreview {
  readonly lang = inject(TranslocoService);
  readonly mode = signal<'dictation' | 'shadowing'>('dictation');
  readonly step = signal(2);
  readonly dialog = viewChild<ElementRef<HTMLDialogElement>>('dialog');
  readonly wave = [
    12, 24, 18, 36, 28, 48, 32, 20, 40, 56, 36, 28, 48, 32, 20, 40, 28, 52, 36, 20, 32, 44, 24, 16,
    32, 20, 12,
  ];
  constructor() {
    const language = new URLSearchParams(location.search).get('lang') === 'en' ? 'en' : 'vi';
    this.lang.setActiveLang(language);
    document.documentElement.lang = language;
  }
  toggleLanguage() {
    const language = this.lang.getActiveLang() === 'vi' ? 'en' : 'vi';
    this.lang.setActiveLang(language);
    document.documentElement.lang = language;
  }
  openAdd() {
    this.dialog()?.nativeElement.showModal();
  }
  closeAdd() {
    this.dialog()?.nativeElement.close();
  }
}
bootstrapApplication(PersonalMediaPreview, {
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
}).catch(console.error);
