import { Injectable, computed, effect, inject, signal } from '@angular/core';
import { AuthService } from '../../../core/services/auth.service';
import { UserService } from '../../user/services/user-service';

export type StudyIdentityStatus = 'guest' | 'loading' | 'ready' | 'error';

/** Danh tính học lấy từ AuthService.authRevision + GET /users/me. Không giải JWT. */
@Injectable({ providedIn: 'root' })
export class StudyIdentity {
  private readonly auth = inject(AuthService);
  private readonly users = inject(UserService);
  private readonly state = signal<{ userId: string | null; status: StudyIdentityStatus }>({
    userId: null,
    status: 'guest',
  });

  readonly userId = computed(() => this.state().userId);
  readonly status = computed(() => this.state().status);

  constructor() {
    effect((onCleanup) => {
      const revision = this.auth.authRevision();
      if (!this.auth.isAuthenticated()) {
        this.state.set({ userId: null, status: 'guest' });
        return;
      }
      this.state.set({ userId: null, status: 'loading' });
      const subscription = this.users.getMe().subscribe({
        next: (response) => {
          if (this.auth.authRevision() !== revision || !this.auth.isAuthenticated()) return;
          this.state.set({ userId: response.data?.id ?? null, status: 'ready' });
        },
        error: () => {
          if (this.auth.authRevision() !== revision) return;
          this.state.set({ userId: null, status: 'error' });
        },
      });
      onCleanup(() => subscription.unsubscribe());
    });
  }
}
