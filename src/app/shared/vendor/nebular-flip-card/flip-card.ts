/**
 * Adapted from @nebular/theme v17.0.0 NbFlipCardComponent.
 * Copyright (c) 2017 Akveo. MIT — see LICENSE.txt in this directory.
 * Source: https://github.com/akveo/nebular/tree/v17.0.0/src/framework/theme/components/card/flip-card
 * Changes: standalone Angular component; attribute projection replaces NbCardModule;
 * removed local toggle/icon (server controls reveal). Original flip geometry retained.
 */
import { ChangeDetectionStrategy, Component, HostBinding, Input } from '@angular/core';

@Component({
  selector: 'app-nebular-flip-card',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="flipcard-body">
      <div class="front-container"><ng-content select="[flipFront]" /></div>
      <div class="back-container"><ng-content select="[flipBack]" /></div>
    </div>
  `,
  styles: `
    :host { display: block; min-width: 0; perspective: 1200px; position: relative; }
    :host-context(.flipped) .flipcard-body { transform: rotateY(-180deg); }
    :host-context(.flipped) .front-container {
      opacity: 0; transition: opacity 0s 0.25s;
      backface-visibility: hidden; -webkit-backface-visibility: hidden;
    }
    :host-context(.flipped) .back-container {
      backface-visibility: visible; -webkit-backface-visibility: visible;
    }
    .flipcard-body { display: flex; transition: transform 0.5s; transform-style: preserve-3d; }
    .front-container, .back-container {
      flex: 1; height: fit-content; overflow: auto;
      -webkit-font-smoothing: subpixel-antialiased;
    }
    .front-container {
      backface-visibility: visible; -webkit-backface-visibility: visible;
      transition: opacity 0s 0.2s;
    }
    .back-container {
      backface-visibility: hidden; -webkit-backface-visibility: hidden;
      transform: rotateY(180deg);
    }
  `,
})
export class NebularFlipCard {
  @Input() @HostBinding('class.flipped') flipped = false;
}
