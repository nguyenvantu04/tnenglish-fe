import { effect, inject, Injectable } from '@angular/core';
import { AuthService } from '../../../core/services/auth.service';
import { TokenStorageService } from '../../../core/services/token-storage.service';
import { DraftBody, RestartBody, WritingMutation } from '../api/writing.models';
export interface PendingWritingOperation { action: 'save' | 'submit' | 'revise' | 'retry' | 'restart'; key: string; body: DraftBody | WritingMutation | RestartBody; submissionId?: string; }
export interface Recovery { version: 1; owner: string; workId: string; revision: number; text: string; at: string; pending: PendingWritingOperation | null; }
const PREFIX = 'tn-writing-recovery-v1:';
/** Root registry observes explicit logout even after the Writing route is destroyed. Expiry keeps isolated recovery. */
@Injectable({ providedIn: 'root' })
export class WritingRecovery {
  private readonly auth = inject(AuthService);
  private readonly tokens = inject(TokenStorageService);
  constructor() { effect(() => { this.auth.authRevision(); if (this.tokens.isExplicitlyLoggedOut()) this.clear(); }); }
  private clear(exceptOwner?: string) {
    try { for (const key of Object.keys(sessionStorage)) if (key.startsWith(PREFIX) && (!exceptOwner || !key.startsWith(`${PREFIX}${exceptOwner}:`))) sessionStorage.removeItem(key); } catch { /* Storage may be unavailable. */ }
  }
  identify(owner: string) { this.clear(owner); }
  read(owner: string, workId: string): Recovery | null {
    try {
      const raw = sessionStorage.getItem(`${PREFIX}${owner}:${workId}`); if (!raw || raw.length > 120000) return null;
      const value = JSON.parse(raw) as Recovery;
      return value.version === 1 && value.owner === owner && value.workId === workId && typeof value.text === 'string' && value.text.length <= 50000 && Number.isSafeInteger(value.revision) ? value : null;
    } catch { return null; }
  }
  write(value: Recovery): boolean {
    if (this.tokens.isExplicitlyLoggedOut()) { this.clear(); return false; }
    try { sessionStorage.setItem(`${PREFIX}${value.owner}:${value.workId}`, JSON.stringify(value)); return true; } catch { return false; }
  }
  remove(owner: string, workId: string) { try { sessionStorage.removeItem(`${PREFIX}${owner}:${workId}`); } catch { /* Do not lose the in-memory draft. */ } }
}
