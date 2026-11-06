import { CanDeactivateFn } from '@angular/router';
import { PlayerPage } from '../pages/player-page';

export const studyLeaveGuard: CanDeactivateFn<PlayerPage> = (component) => component.confirmLeave();
