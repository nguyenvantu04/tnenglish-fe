import { API_CONFIG } from '../../../core/config/api.config';

export function safeMediaUrl(value: string | null | undefined): string | null {
  if (!value) return null;
  const trimmed = value.trim();
  if (
    !trimmed ||
    /^javascript:/i.test(trimmed) ||
    trimmed.startsWith('//') ||
    trimmed.includes('\\')
  ) {
    return null;
  }
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  if (trimmed.startsWith('/')) return `${API_CONFIG.baseUrl}${trimmed}`;
  return `${API_CONFIG.baseUrl}/uploads/${trimmed.replace(/^\/+/, '')}`;
}
