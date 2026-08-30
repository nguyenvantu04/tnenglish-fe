import { ChangeDetectionStrategy, Component } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslocoDirective } from '@jsverse/transloco';

@Component({
    selector: 'app-vocab-cta',
    standalone: true,
    imports: [TranslocoDirective, RouterLink],
    templateUrl: './vocab-cta.html',
    changeDetection: ChangeDetectionStrategy.OnPush,
})
export class VocabCtaComponent { }
