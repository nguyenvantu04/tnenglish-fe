import { ChangeDetectionStrategy, Component, inject, OnInit, output, signal } from '@angular/core';
import { TranslocoDirective } from '@jsverse/transloco';
import { LanguageSwitcherComponent } from '../../../../shared/components/language-switcher/language-switcher';
import { UserService } from '../../../user/services/user-service';

@Component({
    selector: 'app-home-header',
    standalone: true,
    imports: [TranslocoDirective, LanguageSwitcherComponent],
    templateUrl: './home-header.html',
    changeDetection: ChangeDetectionStrategy.OnPush,
})
export class HomeHeaderComponent implements OnInit {

    private readonly userService = inject(UserService)
    readonly userName = signal<string | undefined>(undefined)

    /** Sự kiện bấm nút hamburger (chỉ hiển thị trên mobile) */
    readonly menuClick = output<void>();

    ngOnInit(): void {
        this.userService.getMe().subscribe(
            {
                next: (res) => {
                    this.userName.set(res.data?.userName ?? "Bạn")
                }
            }
        )
    }
}

