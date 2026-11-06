import { inject, Injectable } from '@angular/core';
import { Observable, map } from 'rxjs';

import { VocabularyNextApi } from '../api/vocabulary-next.api';

export interface VocabularyProgressSummary {
  wordsLearned: number;
  dueToday: number;
  mastered: number;
}

@Injectable({ providedIn: 'root' })
export class VocabularyProgressSummaryService {
  private readonly api = inject(VocabularyNextApi);

  getStats(): Observable<VocabularyProgressSummary> {
    return this.api.progressStats().pipe(
      map((stats) => ({
        wordsLearned: stats.wordsLearned,
        dueToday: stats.dueToday,
        mastered: stats.mastered,
      })),
    );
  }
}
