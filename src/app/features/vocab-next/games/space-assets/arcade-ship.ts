import { ChangeDetectionStrategy, Component, input } from '@angular/core';

@Component({
  selector: 'app-arcade-ship',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './arcade-ship.html',
})
export class ArcadeShip {
  readonly active = input(true);
  readonly firing = input(false);
}
