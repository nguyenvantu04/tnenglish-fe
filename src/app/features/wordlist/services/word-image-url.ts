import { API_CONFIG } from '../../../core/config/api.config';

/** Match the Wordlist server policy; never allow executable/data URLs or internal hosts. */
export function validWordImage(value: string): boolean {
  const text = value.trim();
  if (!text) return true;
  if (
    text.length > 500 ||
    [...text].some((char) => char === '\\' || char.charCodeAt(0) < 32 || char.charCodeAt(0) === 127)
  )
    return false;
  if (/^\/vocabulary\/wordlist-images\/[a-f0-9-]{36}\.png$/.test(text)) return true;
  if (
    /^\/wordlist\/examples\/(serendipity|resilient|eloquent|ephemeral|meticulous|ubiquitous)\.webp$/.test(
      text,
    )
  )
    return true;
  try {
    const url = new URL(text);
    return (
      url.protocol === 'https:' &&
      !url.username &&
      !url.password &&
      !url.port &&
      url.hostname.includes('.') &&
      !/^[\d.]+$/.test(url.hostname) &&
      !/\.(localhost|local|internal)$/i.test(url.hostname) &&
      !url.hostname.includes(':')
    );
  } catch {
    return false;
  }
}
export function wordImageUrl(value: string | null | undefined): string | null {
  if (!value?.trim() || !validWordImage(value)) return null;
  const text = value.trim();
  if (text.startsWith('/wordlist/examples/')) return text;
  return text.startsWith('/') ? `${API_CONFIG.baseUrl}${text}` : text;
}
