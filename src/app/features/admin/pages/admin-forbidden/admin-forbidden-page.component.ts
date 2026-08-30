import { ChangeDetectionStrategy, Component } from '@angular/core';
import { TranslocoDirective } from '@jsverse/transloco';
import { RouterLink } from '@angular/router';

@Component({
  selector: 'app-admin-forbidden-page',
  standalone: true,
  imports: [TranslocoDirective, RouterLink],
  templateUrl: './admin-forbidden-page.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AdminForbiddenPageComponent {}