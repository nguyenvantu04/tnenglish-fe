import { ChangeDetectionStrategy, Component, input } from '@angular/core';

@Component({
  selector: 'app-arcade-meteor',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './arcade-meteor.html',
})
export class ArcadeMeteor {
  readonly seed = input(0);
  readonly variant = input<0 | 1 | 2>(0);

  gradientId(): string {
    return `meteor-fill-${this.seed()}`;
  }

  craterId(): string {
    return `meteor-crater-${this.seed()}`;
  }

  glowId(): string {
    return `meteor-glow-${this.seed()}`;
  }
}
