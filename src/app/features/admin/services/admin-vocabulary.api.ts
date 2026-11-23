import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { map } from 'rxjs';
import { API_CONFIG } from '../../../core/config/api.config';
import {
  ApiEnvelope,
  CollectionCardDto,
  PageDto,
} from '../../vocab-next/api/vocabulary-next.models';

export interface AdminWordDraft {
  expectedVersion: number;
  word: string;
  meaning: string;
  pronunciation: string | null;
  exampleSentence: string | null;
  audioUrl: string | null;
  imageUrl: string | null;
  partOfSpeech: string | null;
  level: string | null;
  pronunciationUs: string | null;
  pronunciationUk: string | null;
  audioUsUrl: string | null;
  audioUkUrl: string | null;
  exampleTranslation: string | null;
  exampleAudioUrl: string | null;
  definitionEn: string | null;
}
export interface AdminCollectionDraft {
  expectedVersion: number;
  name: string;
  description: string | null;
  thumbnailUrl: string | null;
  level: string | null;
}
export interface AdminWordSetContent {
  collectionLevel: string;
  effectiveLevel: string | null;
  id: number;
  collectionId: number;
  draft: { expectedCollectionVersion: number; name: string; description: string | null };
}
export interface AdminWordImportDraft {
  expectedCollectionVersion: number;
  rows: { word: string; meaning: string }[];
  acknowledgeDuplicates: boolean;
}
export interface AdminWordImportPreview {
  wordSetId: number;
  collectionId: number;
  collectionVersion: number;
  rows: {
    row: { word: string; meaning: string };
    repeatedSpelling: boolean;
    existingSpelling: boolean;
  }[];
}
export interface AdminWordImportResult {
  wordSetId: number;
  collectionId: number;
  collectionVersion: number;
  wordIds: number[];
}
export interface AdminWordSetGroup {
  id: number;
  collectionId: number;
  draft: {
    expectedCollectionVersion: number;
    groupKey: string | null;
    groupLabel: string | null;
    groupSortOrder: number | null;
  };
}
export interface AdminWordSetLevel {
  id: number;
  collectionId: number;
  draft: { expectedCollectionVersion: number; cefrLevel: string | null };
}
export interface AdminCollectionCreateDraft {
  name: string;
  description: string | null;
  thumbnailUrl: string | null;
  accessLevel: 'FREE' | 'PREMIUM';
  level: string | null;
}
export interface AdminCreatedCollection extends AdminCollectionContent {
  slug: string;
  accessLevel: 'FREE' | 'PREMIUM';
  published: boolean;
}
export interface AdminCollectionContent {
  id: number;
  draft: AdminCollectionDraft;
}
export interface AdminWordContent {
  id: number;
  collectionId: number;
  draft: AdminWordDraft;
}
export interface AdminPublication {
  id: number;
  contentVersion: number;
  published: boolean;
}
export interface AdminWordSetRow {
  id: number;
  name: string;
  description: string | null;
  displayOrder: number;
}
export interface AdminWordRow {
  id: number;
  word: string;
  meaning: string;
  wordSetId: number;
  wordSetName: string;
  contentVersion: number;
}

@Injectable({ providedIn: 'root' })
export class AdminVocabularyApi {
  private readonly http = inject(HttpClient);
  private readonly root = `${API_CONFIG.baseUrl}/vocabulary/admin`;

  collections(keyword: string, page: number, size = 20) {
    return this.http
      .get<ApiEnvelope<PageDto<CollectionCardDto>>>(`${this.root}/collections`, {
        params: new HttpParams().set('keyword', keyword.trim()).set('page', page).set('size', size),
      })
      .pipe(map((response) => response.data));
  }
  words(collectionId: number, keyword: string, page: number, size = 20) {
    return this.http
      .get<ApiEnvelope<PageDto<AdminWordRow>>>(
        `${this.root}/content/collections/${collectionId}/words`,
        {
          params: new HttpParams()
            .set('keyword', keyword.trim())
            .set('page', page)
            .set('size', size),
        },
      )
      .pipe(map((response) => response.data));
  }
  wordSetWords(wordSetId: number, keyword: string, page: number, size = 20) {
    return this.http
      .get<ApiEnvelope<PageDto<AdminWordRow>>>(
        `${this.root}/content/word-sets/${wordSetId}/words`,
        {
          params: new HttpParams()
            .set('keyword', keyword.trim())
            .set('page', page)
            .set('size', size),
        },
      )
      .pipe(map((response) => response.data));
  }
  wordSets(collectionId: number, keyword: string, page: number, size = 20) {
    return this.http
      .get<ApiEnvelope<PageDto<AdminWordSetRow>>>(
        `${this.root}/content/collections/${collectionId}/word-sets`,
        {
          params: new HttpParams()
            .set('keyword', keyword.trim())
            .set('page', page)
            .set('size', size),
        },
      )
      .pipe(map((response) => response.data));
  }
  wordSetContent(id: number) {
    return this.http
      .get<ApiEnvelope<AdminWordSetContent>>(`${this.root}/content/word-sets/${id}/metadata`)
      .pipe(map((response) => response.data));
  }
  saveWordSet(current: AdminWordSetContent) {
    return this.http
      .put<
        ApiEnvelope<AdminWordSetContent>
      >(`${this.root}/content/word-sets/${current.id}/metadata`, current.draft)
      .pipe(map((response) => response.data));
  }
  previewWordImport(id: number, draft: AdminWordImportDraft) {
    return this.http
      .post<
        ApiEnvelope<AdminWordImportPreview>
      >(`${this.root}/content/word-sets/${id}/import/preview`, draft)
      .pipe(map((response) => response.data));
  }
  importWords(id: number, draft: AdminWordImportDraft) {
    return this.http
      .post<
        ApiEnvelope<AdminWordImportResult>
      >(`${this.root}/content/word-sets/${id}/import`, draft)
      .pipe(map((response) => response.data));
  }
  wordSetGroup(id: number) {
    return this.http
      .get<ApiEnvelope<AdminWordSetGroup>>(`${this.root}/content/word-sets/${id}/group`)
      .pipe(map((response) => response.data));
  }
  saveWordSetGroup(id: number, draft: AdminWordSetGroup['draft']) {
    return this.http
      .put<ApiEnvelope<AdminWordSetGroup>>(`${this.root}/content/word-sets/${id}/group`, draft)
      .pipe(map((response) => response.data));
  }
  wordSetLevel(id: number) {
    return this.http
      .get<ApiEnvelope<AdminWordSetLevel>>(`${this.root}/content/word-sets/${id}/level`)
      .pipe(map((response) => response.data));
  }
  saveWordSetLevel(id: number, draft: AdminWordSetLevel['draft']) {
    return this.http
      .put<ApiEnvelope<AdminWordSetLevel>>(`${this.root}/content/word-sets/${id}/level`, draft)
      .pipe(map((response) => response.data));
  }
  moveWordSet(id: number, expectedCollectionVersion: number, direction: 'UP' | 'DOWN') {
    return this.http
      .put<
        ApiEnvelope<{
          id: number;
          collectionId: number;
          collectionVersion: number;
          displayOrder: number;
        }>
      >(`${this.root}/content/word-sets/${id}/order`, { expectedCollectionVersion, direction })
      .pipe(map((response) => response.data));
  }
  deleteEmptyCollection(id: number, expectedVersion: number) {
    return this.http
      .delete<
        ApiEnvelope<{ id: number; deletedVersion: number }>
      >(`${this.root}/content/collections/${id}`, { params: new HttpParams().set('expectedVersion', expectedVersion) })
      .pipe(map((response) => response.data));
  }
  deleteEmptyWordSet(id: number, expectedCollectionVersion: number) {
    return this.http
      .delete<
        ApiEnvelope<{ id: number; collectionId: number; collectionVersion: number }>
      >(`${this.root}/content/word-sets/${id}`, { params: new HttpParams().set('expectedCollectionVersion', expectedCollectionVersion) })
      .pipe(map((response) => response.data));
  }
  createWord(
    wordSetId: number,
    draft: Omit<AdminWordDraft, 'expectedVersion'> & { expectedCollectionVersion: number },
  ) {
    return this.http
      .post<
        ApiEnvelope<AdminWordContent>
      >(`${this.root}/content/word-sets/${wordSetId}/words`, draft)
      .pipe(map((response) => response.data));
  }
  createWordSet(
    collectionId: number,
    draft: AdminWordSetContent['draft'] & {
      cefrLevel?: string | null;
      groupKey?: string | null;
      groupLabel?: string | null;
      groupSortOrder?: number | null;
    },
  ) {
    return this.http
      .post<
        ApiEnvelope<AdminWordSetContent>
      >(`${this.root}/content/collections/${collectionId}/word-sets`, draft)
      .pipe(map((response) => response.data));
  }
  createCollection(draft: AdminCollectionCreateDraft) {
    return this.http
      .post<ApiEnvelope<AdminCreatedCollection>>(`${this.root}/content/collections`, draft)
      .pipe(map((response) => response.data));
  }
  collectionContent(id: number) {
    return this.http
      .get<ApiEnvelope<AdminCollectionContent>>(`${this.root}/content/collections/${id}/metadata`)
      .pipe(map((response) => response.data));
  }
  saveCollection(current: AdminCollectionContent) {
    return this.http
      .put<
        ApiEnvelope<AdminCollectionContent>
      >(`${this.root}/content/collections/${current.id}/metadata`, current.draft)
      .pipe(map((response) => response.data));
  }
  publication(id: number) {
    return this.http
      .get<ApiEnvelope<AdminPublication>>(`${this.root}/content/collections/${id}`)
      .pipe(map((response) => response.data));
  }
  publish(current: AdminPublication, published: boolean) {
    return this.http
      .put<ApiEnvelope<AdminPublication>>(
        `${this.root}/content/collections/${current.id}/publication`,
        {
          expectedVersion: current.contentVersion,
          published,
        },
      )
      .pipe(map((response) => response.data));
  }
  word(id: number) {
    return this.http
      .get<ApiEnvelope<AdminWordContent>>(`${this.root}/content/words/${id}`)
      .pipe(map((response) => response.data));
  }
  saveWord(current: AdminWordContent) {
    return this.http
      .put<ApiEnvelope<AdminWordContent>>(`${this.root}/content/words/${current.id}`, current.draft)
      .pipe(map((response) => response.data));
  }
}
