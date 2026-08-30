export interface AdminCategoryResponse {
  id: number;
  name: string;
  slug: string;
  description: string | null;
  thumbnailUrl: string | null;
  createdAt: string;
  updatedAt: string;
  revokedAt: string | null;
}

export interface CategoryCreateRequest {
  name: string;
  description?: string;
  thumbnailUrl?: string;
}

export interface CategoryUpdateRequest {
  name?: string;
  description?: string;
  thumbnailUrl?: string;
}
