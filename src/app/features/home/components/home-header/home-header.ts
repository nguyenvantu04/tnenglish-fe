import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  inject,
  input,
  OnInit,
  output,
  signal,
} from '@angular/core';
import { TranslocoDirective } from '@jsverse/transloco';
import { LanguageSwitcherComponent } from '../../../../shared/components/language-switcher/language-switcher';
import { UserService } from '../../../user/services/user-service';
import { userDisplayName } from '../../../user/dto/display-name';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';

@Component({
  selector: 'app-home-header',
  standalone: true,
  imports: [TranslocoDirective, LanguageSwitcherComponent],
  templateUrl: './home-header.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class HomeHeaderComponent implements OnInit {
  private readonly userService = inject(UserService);
  private readonly destroyRef = inject(DestroyRef);
  readonly userName = signal<string | undefined>(undefined);

  /** Ẩn lời chào dashboard khi người học đã vào một trang con. */
  readonly compact = input(false);

  /** Sự kiện bấm nút hamburger (chỉ hiển thị trên mobile) */
  readonly menuClick = output<void>();

  ngOnInit(): void {
    this.userService.profileUpdates$
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((user) => this.userName.set(userDisplayName(user) || undefined));
    this.userService
      .getMe()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (res) => {
          this.userName.set(userDisplayName(res.data) || undefined);
        },
      });
  }
}
