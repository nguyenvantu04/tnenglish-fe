import {
	ChangeDetectionStrategy,
	Component,
	DestroyRef,
	effect,
	inject,
	signal,
} from '@angular/core';
import { Title } from '@angular/platform-browser';
import { Router } from '@angular/router';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { CommonModule } from '@angular/common';
import { ApiResponse } from '../../../../core/dto/api-response.dto';

import { HomeSidebarComponent } from '../../../home/components/home-sidebar/home-sidebar';
import { DictationService } from '../../services/dictation.service';
import { DictationLessonResponse } from '../../dto/dictation-lesson.dto';
import { PageResponse } from '../../../../core/dto/page-response.dto';
import { API_CONFIG } from '../../../../core/config/api.config';
import { StrokeIcon } from '../../../../shared/components/stroke-icon/stroke-icon';

@Component({
	selector: 'app-dictation-list-page',
	standalone: true,
	imports: [
    StrokeIcon,
		CommonModule,
		HomeSidebarComponent,
		TranslocoDirective,
	],
	templateUrl: './dictation-list-page.html',
	styleUrl: './dictation-list-page.css',
	changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DictationListPageComponent {
	private readonly dictationService = inject(DictationService);
	private readonly router = inject(Router);
	private readonly transloco = inject(TranslocoService);
	private readonly title = inject(Title);
	private readonly destroyRef = inject(DestroyRef);

	readonly drawerOpen = signal(false);
	readonly currentLang = signal(this.transloco.getActiveLang());

	readonly lessons = signal<DictationLessonResponse[]>([]);
	readonly isLoading = signal(true);
	readonly error = signal<string | null>(null);

	constructor() {
		const langSub = this.transloco.langChanges$.subscribe((lang) =>
			this.currentLang.set(lang)
		);
		this.destroyRef.onDestroy(() => langSub.unsubscribe());

		effect(() => {
			this.currentLang();
			const pageTitle = this.transloco.translate('dictation.pageTitle');
			this.title.setTitle(`${pageTitle} — TN English`);
		});

		this.loadLessons();
	}

	loadLessons(): void {
		this.isLoading.set(true);
		this.error.set(null);

		this.dictationService.getAll({ page: 0, size: 50 }).subscribe({
			next: (res: ApiResponse<PageResponse<DictationLessonResponse>>) => {
				const data: PageResponse<DictationLessonResponse> = res.data!;
				this.lessons.set(data.items ?? []);
				this.isLoading.set(false);
			},
			error: (err: unknown) => {
				console.error('Failed to load dictation lessons', err);
				this.error.set('dictation.loadError');
				this.isLoading.set(false);
			},
		});
	}

	openDrawer(): void {
		this.drawerOpen.set(true);
	}

	closeDrawer(): void {
		this.drawerOpen.set(false);
	}

	goToLesson(id: number): void {
		this.router.navigate(['/home/dictation', id]);
	}

	/** Get full thumbnail URL (supports both local uploads and external URLs) */
	getFullAssetUrl(relativePath: string | null): string {
		if (!relativePath) return '';
		if (relativePath.startsWith('http')) return relativePath;

		// Convert relative upload path to full backend URL
		const cleanPath = relativePath.replace(/\\/g, '/').replace(/^uploads\//i, '');
		return `${API_CONFIG.baseUrl}/uploads/${cleanPath}`;
	}
}