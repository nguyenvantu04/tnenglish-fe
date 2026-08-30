import { ChangeDetectionStrategy, Component, DestroyRef, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslocoDirective } from '@jsverse/transloco';

import { API_CONFIG } from '../../../../core/config/api.config';
import { DictationLessonResponse } from '../../../dictation/dto/dictation-lesson.dto';
import { DictationService } from '../../../dictation/services/dictation.service';
import { VocabularySetResponse } from '../../../vocab/dto/vocabulary-set.dto';
import { VocabularySetService } from '../../../vocab/services/vocabulary-set.service';

@Component({
    selector: 'app-recommendation-section',
    standalone: true,
    imports: [RouterLink, TranslocoDirective],
    templateUrl: './recommendation-section.html',
    changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RecommendationSectionComponent {
    private readonly dictationService = inject(DictationService);
    private readonly vocabularySetService = inject(VocabularySetService);
    private readonly destroyRef = inject(DestroyRef);

    readonly dictationLessons = signal<DictationLessonResponse[]>([]);
    readonly vocabularySets = signal<VocabularySetResponse[]>([]);
    readonly dictationLoading = signal(true);
    readonly vocabularyLoading = signal(true);

    constructor() {
        this.loadRecommendations();
    }

    fullAssetUrl(path: string | null): string {
        if (!path) return '';
        if (path.startsWith('http')) return path;

        const normalized = path.replace(/\\/g, '/');
        if (normalized.startsWith('/')) return `${API_CONFIG.baseUrl}${normalized}`;
        if (normalized.toLowerCase().startsWith('uploads/')) return `${API_CONFIG.baseUrl}/${normalized}`;
        return `${API_CONFIG.baseUrl}/uploads/${normalized.replace(/^uploads\//i, '')}`;
    }

    private loadRecommendations(): void {
        const dictationSub = this.dictationService.getAll({ page: 0, size: 4 }).subscribe({
            next: (res) => {
                this.dictationLessons.set(res.data?.items ?? []);
                this.dictationLoading.set(false);
            },
            error: () => this.dictationLoading.set(false),
        });

        const vocabularySub = this.vocabularySetService.getAll({ page: 0, size: 4 }).subscribe({
            next: (res) => {
                this.vocabularySets.set(res.data?.items ?? []);
                this.vocabularyLoading.set(false);
            },
            error: () => this.vocabularyLoading.set(false),
        });

        this.destroyRef.onDestroy(() => {
            dictationSub.unsubscribe();
            vocabularySub.unsubscribe();
        });
    }
}
