import {
  ChangeDetectionStrategy,
  Component,
  OnInit,
  computed,
  effect,
  inject,
  signal,
} from '@angular/core';
import { Location, SlicePipe } from '@angular/common';
import { Router } from '@angular/router';
import { AuthService } from '../../../../core/services/auth.service';
import { FormsModule } from '@angular/forms';
import { PageNavigation } from '../../../../shared/navigation/page-navigation';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { ToastService } from '../../../../shared/services/toast.service';

import { LearnerNavigation } from '../../../../shared/components/learner-header/learner-header';
import { UserService } from '../../services/user-service';
import { UserResponse, UserUpdateRequest } from '../../dto/user.dto';
import { normalizeDisplayName, userDisplayName, validDisplayName } from '../../dto/display-name';
import { FileUploadComponent } from '../../../../shared/components/file-upload/file-upload.component';
import { NgSelectComponent } from '@ng-select/ng-select';
import { StrokeIcon } from '../../../../shared/components/stroke-icon/stroke-icon';
import { DropdownDefaultsDirective } from '../../../../shared/directives/dropdown-defaults';
import { ChangePasswordForm } from '../../components/change-password-form/change-password-form';

/** Các trình độ CEFR cho phép chọn */
type CefrLevel = UserUpdateRequest['level'];

@Component({
  selector: 'app-profile-page',
  providers: [PageNavigation],
  standalone: true,
  imports: [
    TranslocoDirective,

    SlicePipe,
    FormsModule,
    FileUploadComponent,
    NgSelectComponent,
    StrokeIcon,
    DropdownDefaultsDirective,
    ChangePasswordForm,
  ],
  templateUrl: './profile-page.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ProfilePageComponent implements OnInit {
  private readonly userService = inject(UserService);
  private readonly location = inject(Location);
  private readonly navigation = inject(PageNavigation);
  private readonly toast = inject(ToastService);
  private readonly transloco = inject(TranslocoService);
  readonly auth = inject(AuthService);
  private readonly router = inject(Router);

  constructor() {
    this.navigation.panel('edit', this.editing, false);
    this.navigation.panel('menu', this.drawerOpen, false);
    effect(() => {
      if (this.auth.isAuthenticated()) return;
      this.user.set(undefined);
      this.editing.set(false);
      this.drawerOpen.set(false);
      this.draft.set({ displayName: '', avatarUrl: '', level: 'A1', dailyGoalMinutes: 0 });
      void this.router.navigate(['/auth'], { replaceUrl: true });
    });
  }

  readonly drawerOpen = inject(LearnerNavigation).drawerOpen;
  readonly user = signal<UserResponse | undefined>(undefined);
  readonly editing = signal<boolean>(false);
  readonly passwordEditing = signal(false);
  readonly mediaBusy = signal(false);
  readonly saving = signal<boolean>(false);
  readonly errorMessage = signal<string | undefined>(undefined);

  readonly levels: ReadonlyArray<CefrLevel> = ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'];

  /** Bản nháp dữ liệu khi đang chỉnh sửa (tách khỏi user gốc để có thể hủy) */
  readonly draft = signal<UserUpdateRequest>({
    displayName: '',
    avatarUrl: '',
    level: 'A1',
    dailyGoalMinutes: 0,
  });

  /** Initials hiển thị trên avatar khi không có avatarUrl */
  readonly displayName = computed(() => userDisplayName(this.user()));
  readonly initials = computed(() => {
    const name = this.displayName();
    if (!name) {
      return '';
    }
    const parts = name.split(/\s+/);
    const first = parts[0]?.[0] ?? '';
    const last = parts.length > 1 ? parts[parts.length - 1][0] : '';
    return (first + last).toUpperCase();
  });

  ngOnInit(): void {
    this.userService.getMe().subscribe({
      next: (res) => {
        if (this.auth.isAuthenticated()) this.user.set(res.data);
      },
    });
  }

  startEdit(): void {
    const u = this.user();
    if (!u || this.passwordEditing()) {
      return;
    }
    // Nạp dữ liệu hiện tại vào bản nháp
    this.draft.set({
      displayName: userDisplayName(u),
      avatarUrl: u.avatarUrl ?? '',
      level: u.level,
      dailyGoalMinutes: u.dailyGoalMinutes,
    });
    this.errorMessage.set(undefined);
    this.editing.set(true);
  }

  cancelEdit(): void {
    if (this.mediaBusy() || this.saving()) return;
    this.editing.set(false);
    this.errorMessage.set(undefined);
  }

  /** Cập nhật một phần bản nháp (dùng cho two-way binding với signal) */
  patchDraft(partial: Partial<UserUpdateRequest>): void {
    this.draft.update((d) => ({ ...d, ...partial }));
  }

  save(): void {
    if (this.mediaBusy() || this.saving() || !this.auth.isAuthenticated()) return;
    const raw = this.draft().displayName ?? '';
    const displayName = normalizeDisplayName(raw);
    if (!validDisplayName(displayName) || /[\p{Cc}\p{Cf}]/u.test(raw)) {
      this.errorMessage.set('welcome.invalid');
      return;
    }
    this.patchDraft({ displayName });
    this.saving.set(true);
    this.errorMessage.set(undefined);
    this.userService.UpdateMe(this.draft()).subscribe({
      next: (res) => {
        if (!this.auth.isAuthenticated()) return;
        this.user.set(res.data);
        this.editing.set(false);
        this.saving.set(false);
        this.toast.success(this.transloco.translate('profile.saveSuccess'));
      },
      error: () => {
        this.errorMessage.set('profile.saveError');
        this.saving.set(false);
        this.toast.error(this.transloco.translate('profile.saveError'));
      },
    });
  }

  goBack(): void {
    if (this.editing()) {
      this.cancelEdit();
      return;
    }
    this.location.back();
  }
}
