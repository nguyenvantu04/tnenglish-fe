const INTERNAL_ORIGIN = 'http://internal.local';

/** Chỉ nhận path nội bộ. Chặn protocol-relative, scheme, backslash, ký tự điều khiển và bản mã hóa của chúng. */
export function safeInternalNext(value: string | null | undefined): string | null {
  if (!value) return null;
  const trimmed = value.trim();
  if (!trimmed.startsWith('/') || trimmed.startsWith('//')) return null;
  if (hasDangerousChars(trimmed)) return null;
  let decoded = trimmed;
  try {
    decoded = decodeURIComponent(trimmed);
  } catch {
    return null;
  }
  if (
    decoded !== trimmed &&
    (hasDangerousChars(decoded) || decoded.startsWith('//') || decoded.includes('://'))
  ) {
    return null;
  }
  try {
    const url = new URL(trimmed, INTERNAL_ORIGIN);
    if (url.origin !== INTERNAL_ORIGIN || url.username || url.password) return null;
    const path = `${url.pathname}${url.search}${url.hash}`;
    if (!path.startsWith('/') || path.startsWith('//') || path.startsWith('/auth')) return null;
    if (hasDangerousChars(path)) return null;
    return path;
  } catch {
    return null;
  }
}

function hasDangerousChars(value: string): boolean {
  return /[\u0000-\u001f\u007f\\]/.test(value) || value.includes('://');
}
