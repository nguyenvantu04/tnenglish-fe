import '@angular/localize/init';
import { Component, provideBrowserGlobalErrorListeners } from '@angular/core';
import { bootstrapApplication } from '@angular/platform-browser';
import { RouterOutlet, provideRouter } from '@angular/router';
import { provideHttpClient } from '@angular/common/http';
import { provideTransloco } from '@jsverse/transloco';
import { TranslocoHttpLoader } from '../../src/app/transloco-loader';
import { VocabularyReadingPreviewComponent } from '../../src/app/features/vocab-next/preview/vocabulary-reading-preview';
import { ContextReadingIntegrationPreview } from '../../src/app/features/vocab-next/preview/context-reading-integration-preview';

@Component({
  selector: 'app-root',
  standalone: true,
  imports: [RouterOutlet],
  template: '<router-outlet />',
})
class VocabularyReadingPreviewHost {}

bootstrapApplication(VocabularyReadingPreviewHost, {
  providers: [
    provideBrowserGlobalErrorListeners(),
    provideHttpClient(),
    provideRouter([
      {
        path: 'preview/vocabulary-reading',
        component: VocabularyReadingPreviewComponent,
        title: 'Vocabulary Context Reading Preview — TN English',
      },
      {
        path: 'preview/vocabulary-reading-integration',
        component: ContextReadingIntegrationPreview,
        title: 'Offline context reading UI review — TN English',
      },
      { path: '**', redirectTo: 'preview/vocabulary-reading' },
    ]),
    provideTransloco({
      config: {
        availableLangs: ['vi', 'en'],
        defaultLang: 'vi',
        reRenderOnLangChange: true,
        prodMode: false,
      },
      loader: TranslocoHttpLoader,
    }),
  ],
}).catch(console.error);
