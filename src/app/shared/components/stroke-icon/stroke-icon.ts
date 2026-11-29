import { ChangeDetectionStrategy, Component, input } from '@angular/core';

export type StrokeIconName =
  | 'book'
  | 'file-text'
  | 'play'
  | 'gamepad'
  | 'arrow-left'
  | 'arrow-right'
  | 'pause'
  | 'refresh'
  | 'clock'
  | 'check'
  | 'x'
  | 'award'
  | 'heart'
  | 'target'
  | 'layers'
  | 'pen'
  | 'search'
  | 'volume'
  | 'volume-x'
  | 'speech'
  | 'flame'
  | 'star'
  | 'sparkles'
  | 'keyboard'
  | 'shuffle'
  | 'flag'
  | 'delete'
  | 'headphones'
  | 'mic'
  | 'mic-off'
  | 'trophy'
  | 'lightbulb'
  | 'party'
  | 'mail'
  | 'lock'
  | 'eye'
  | 'eye-off'
  | 'bookmark'
  | 'bookmark-check'
  | 'plus'
  | 'chevron-down'
  | 'chevron-left'
  | 'chevron-right'
  | 'list'
  | 'menu'
  | 'alert-circle'
  | 'more-horizontal'
  | 'columns'
  | 'upload'
  | 'image'
  | 'layout-dashboard'
  | 'users'
  | 'audio-lines'
  | 'home'
  | 'bar-chart'
  | 'message-circle'
  | 'panel-left'
  | 'crown'
  | 'shield'
  | 'user'
  | 'globe'
  | 'log-out'
  | 'info';

@Component({
  selector: 'app-stroke-icon',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './stroke-icon.html',
})
export class StrokeIcon {
  readonly name = input.required<StrokeIconName>();
  readonly iconClass = input('h-[18px] w-[18px]');
}
