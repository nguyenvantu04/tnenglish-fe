import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { NavigationHistory } from './shared/navigation/navigation-history';
import { RouterOutlet } from '@angular/router';
import { TranslocoDirective } from '@jsverse/transloco';
import { RoutePresentation } from './core/navigation/route-presentation.service';
import { PageScroll } from './core/navigation/page-scroll.directive';
import { LearnerNavigation } from './shared/components/learner-header/learner-header';
import { HomeSidebarComponent } from './features/home/components/home-sidebar/home-sidebar';
import { ToastContainerComponent } from './shared/components/toast-container/toast-container.component';
import { WordCapturePopover } from './features/wordlist/capture/word-capture-popover';
import { QuickDictionaryDrawer } from './features/wordlist/dictionary/quick-dictionary-drawer';
import { WelcomeDialogComponent } from './features/user/components/welcome-dialog/welcome-dialog';

@Component({
  selector: 'app-root',
  standalone: true,
  imports: [
    RouterOutlet,
    TranslocoDirective,
    HomeSidebarComponent,
    ToastContainerComponent,
    WordCapturePopover,
    QuickDictionaryDrawer,
    WelcomeDialogComponent,
  ],
  templateUrl: './app.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AppComponent {
  readonly presentation = inject(RoutePresentation);
  readonly navigation = inject(LearnerNavigation);

  constructor() {
    inject(NavigationHistory);
    inject(PageScroll);
  }
}
