import { DestroyRef, Injectable, WritableSignal, effect, inject, untracked } from '@angular/core';
import { ActivatedRoute, Params, Router } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Location } from '@angular/common';
import { AuthService } from '../../core/services/auth.service';

/** Component-scoped URL state. Never replays a write action on Back/Forward. */
@Injectable()
export class PageNavigation {
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly destroy = inject(DestroyRef);
  private readonly location = inject(Location);
  private readonly auth = inject(AuthService);
  private pending: Params | null = null;
  private replacePending = false;

  get params(): Params {
    return this.route.snapshot.queryParams;
  }

  watch(restore: (params: Params) => void): void {
    this.route.queryParams.pipe(takeUntilDestroyed(this.destroy)).subscribe(restore);
  }

  /** Local panels get history entries, without putting drafts or private data in URLs.
   * Cached panels are restored only within this component's lifetime; reload closes them.
   * Only visibility is replayed, never submit/save/delete handlers.
   */
  panel<T>(name: string, state: WritableSignal<T>, closed: T): void {
    const key = `panel_${name}`;
    const entries = new Map<string, T>();
    const parents = new Map<string, string>();
    let sequence = 0;
    let observed = state();
    let currentToken: string | undefined;
    let revision = this.auth.authRevision();
    effect(() => {
      const nextRevision = this.auth.authRevision();
      if (nextRevision === revision) return;
      revision = nextRevision;
      untracked(() => {
        entries.clear();
        parents.clear();
        observed = closed;
        state.set(closed);
        if (this.params[key]) this.update({ [key]: null }, true);
      });
    });
    this.watch((params) => {
      const token = params[key] as string | undefined;
      if (token === currentToken) return;
      currentToken = token;
      observed = token ? (entries.get(token) ?? closed) : closed;
      state.set(observed);
      if (token && !entries.has(token)) this.update({ [key]: null }, true);
    });
    effect(() => {
      const value = state();
      if (Object.is(value, observed)) return;
      const wasOpen = !Object.is(observed, closed);
      observed = value;
      untracked(() => {
        const token = this.params[key] as string | undefined;
        if (wasOpen && !Object.is(value, closed) && token && entries.has(token)) {
          entries.set(token, value);
          return;
        }
        if (Object.is(value, closed)) {
          const parent = token ? parents.get(token) : undefined;
          const target = this.router.serializeUrl(
            this.router.createUrlTree([], {
              relativeTo: this.route,
              queryParams: { [key]: null },
              queryParamsHandling: 'merge',
            }),
          );
          if (parent === target) this.location.back();
          else this.update({ [key]: null }, true);
        } else {
          const token = String(++sequence);
          entries.set(token, value);
          parents.set(token, this.router.url);
          this.update({ [key]: token });
        }
      });
    });
  }

  update(params: Params, replaceUrl = false): boolean {
    const merged = { ...this.pending, ...params };
    const tree = this.router.createUrlTree([], {
      relativeTo: this.route,
      queryParams: merged,
      queryParamsHandling: 'merge',
    });
    if (this.router.serializeUrl(tree) === this.router.url) return false;
    const scheduled = this.pending !== null;
    this.pending = merged;
    this.replacePending = replaceUrl;
    if (!scheduled)
      void Promise.resolve().then(() => {
        const queryParams = this.pending;
        this.pending = null;
        if (!this.destroy.destroyed)
          void this.router.navigate([], {
            relativeTo: this.route,
            queryParams,
            queryParamsHandling: 'merge',
            replaceUrl: this.replacePending,
          });
      });
    return true;
  }
}

export function pageIndex(value: unknown): number {
  const number = Number(value);
  return Number.isSafeInteger(number) && number >= 0 ? number : 0;
}

export function pageSize(value: unknown): number {
  const size = Number(value);
  return [10, 20, 50].includes(size) ? size : 20;
}
