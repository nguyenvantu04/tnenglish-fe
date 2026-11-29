import { UserResponse } from './user.dto';

/** Never fall back to email/JWT subject after the server exposes displayName. */
export function userDisplayName(
  user: Pick<UserResponse, 'displayName' | 'userName'> | null | undefined,
): string {
  if (!user) return '';
  const name = user.displayName !== undefined ? user.displayName : user.userName;
  return name && !name.includes('@') ? name.trim() : '';
}

export function normalizeDisplayName(value: string): string {
  return value.normalize('NFC').trim().replace(/\s+/gu, ' ');
}

export function validDisplayName(value: string): boolean {
  const length = Array.from(value).length;
  return length >= 2 && length <= 30 && !/[@<>\p{Cc}\p{Cf}]/u.test(value);
}
