import {
    ChangeDetectionStrategy,
    Component,
    DestroyRef,
    inject,
    input,
    signal,
} from '@angular/core';
import { Title } from '@angular/platform-browser';
import { NavigationEnd, Router, RouterLink } from '@angular/router';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { filter } from 'rxjs/operators';

import { HomeSidebarComponent } from '../../components/home-sidebar/home-sidebar';

@Component({
    selector: 'app-home-feature-placeholder-page',
    standalone: true,
    imports: [HomeSidebarComponent, RouterLink, TranslocoDirective],
    templateUrl: './home-feature-placeholder-page.html',
    styleUrl: './home-feature-placeholder-page.css',
    changeDetection: ChangeDetectionStrategy.OnPush,
})
export class HomeFeaturePlaceholderPageComponent {
    private readonly router = inject(Router);
    private readonly destroyRef = inject(DestroyRef);
    private readonly transloco = inject(TranslocoService);
    private readonly title = inject(Title);

    readonly featureLabelKey = input('sidebar.dictation');
    readonly drawerOpen = signal(false);
    readonly currentLang = signal(this.transloco.getActiveLang());

    constructor() {
        const sub = this.router.events
            .pipe(filter((e) => e instanceof NavigationEnd))
            .subscribe(() => this.drawerOpen.set(false));
        this.destroyRef.onDestroy(() => sub.unsubscribe());

        // Subscribe to lang changes (emits current value immediately on subscribe).
        // Use selectTranslate so we only set title after the translations for that lang are actually available.
        // This (combined with APP_INITIALIZER waiting for initial load) prevents raw keys like "sidebar.speakingPractice" on F5/deep link.
        const langSub = this.transloco.langChanges$.subscribe((lang) => {
            this.currentLang.set(lang);
            this.transloco.selectTranslate(this.featureLabelKey()).subscribe((label) => {
                this.title.setTitle(`${label} — TN English`);
            });
        });
        this.destroyRef.onDestroy(() => langSub.unsubscribe());
    }

    openDrawer(): void {
        this.drawerOpen.set(true);
    }

    closeDrawer(): void {
        this.drawerOpen.set(false);
    }
}
