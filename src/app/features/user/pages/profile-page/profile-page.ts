import {
  ChangeDetectionStrategy,
  Component,
  OnInit,
  computed,
  inject,
  signal,
} from '@angular/core';
import { Location, SlicePipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { PageNavigation } from '../../../../shared/navigation/page-navigation';
import { TranslocoDirective } from '@jsverse/transloco';

import { HomeSidebarComponent } from '../../../home/components/home-sidebar/home-sidebar';
import { UserService } from '../../services/user-service';
import { UserResponse, UserUpdateRequest } from '../../dto/user.dto';
import { FileUploadComponent } from '../../../../shared/components/file-upload/file-upload.component';
import { NgSelectComponent } from '@ng-select/ng-select';
import { StrokeIcon } from '../../../../shared/components/stroke-icon/stroke-icon';
import { DropdownDefaultsDirective } from '../../../../shared/directives/dropdown-defaults';

/** Các trình độ CEFR cho phép chọn */
type CefrLevel = UserUpdateRequest['level'];

@Component({
  selector: 'app-profile-page',
  providers: [PageNavigation],
  standalone: true,
  imports: [
    TranslocoDirective,
    HomeSidebarComponent,
    SlicePipe,
    FormsModule,
    FileUploadComponent,
    NgSelectComponent,
    StrokeIcon,
    DropdownDefaultsDirective,
  ],
  templateUrl: './profile-page.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ProfilePageComponent implements OnInit {
  private readonly userService = inject(UserService);
  private readonly location = inject(Location);
  private readonly navigation = inject(PageNavigation);

  constructor() {
    this.navigation.panel('edit', this.editing, false);
    this.navigation.panel('menu', this.drawerOpen, false);
  }

  readonly drawerOpen = signal(false);
  readonly user = signal<UserResponse | undefined>(undefined);
  readonly editing = signal<boolean>(false);
  readonly mediaBusy = signal(false);
  readonly saving = signal<boolean>(false);
  readonly errorMessage = signal<string | undefined>(undefined);

  readonly levels: ReadonlyArray<CefrLevel> = ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'];

  /** Bản nháp dữ liệu khi đang chỉnh sửa (tách khỏi user gốc để có thể hủy) */
  readonly draft = signal<UserUpdateRequest>({
    userName: '',
    avatarUrl: '',
    level: 'A1',
    dailyGoalMinutes: 0,
  });

  /** Initials hiển thị trên avatar khi không có avatarUrl */
  readonly initials = computed(() => {
    const name = this.user()?.userName?.trim();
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
      next: (res) => this.user.set(res.data),
    });
  }

  startEdit(): void {
    const u = this.user();
    if (!u) {
      return;
    }
    // Nạp dữ liệu hiện tại vào bản nháp
    this.draft.set({
      userName: u.userName,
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
    if (this.mediaBusy() || this.saving()) return;
    this.saving.set(true);
    this.errorMessage.set(undefined);
    this.userService.UpdateMe(this.draft()).subscribe({
      next: (res) => {
        this.user.set(res.data);
        this.editing.set(false);
        this.saving.set(false);
      },
      error: () => {
        this.errorMessage.set('profile.saveError');
        this.saving.set(false);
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
