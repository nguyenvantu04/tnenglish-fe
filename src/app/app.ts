import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { NavigationHistory } from './shared/navigation/navigation-history';
import { RouterOutlet } from '@angular/router';
import { ToastContainerComponent } from './shared/components/toast-container/toast-container.component';
import { WordCapturePopover } from './features/wordlist/capture/word-capture-popover';
import { QuickDictionaryDrawer } from './features/wordlist/dictionary/quick-dictionary-drawer';
import { WelcomeDialogComponent } from './features/user/components/welcome-dialog/welcome-dialog';

@Component({
  selector: 'app-root',
  standalone: true,
  imports: [
    RouterOutlet,
    ToastContainerComponent,
    WordCapturePopover,
    QuickDictionaryDrawer,
    WelcomeDialogComponent,
  ],
  templateUrl: './app.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AppComponent {
  constructor() {
    inject(NavigationHistory);
  }
}
