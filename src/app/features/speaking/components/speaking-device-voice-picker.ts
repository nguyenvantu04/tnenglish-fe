import { ChangeDetectionStrategy, Component, inject, input } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { TranslocoDirective } from '@jsverse/transloco';
import { NgSelectComponent, NgOptionComponent } from '@ng-select/ng-select';
import { DropdownDefaultsDirective } from '../../../shared/directives/dropdown-defaults';
import { SpeakingDeviceVoices } from '../audio/speaking-device-voices';

@Component({
  selector: 'app-speaking-device-voice-picker',
  standalone: true,
  host: { class: 'block min-w-0' },
  imports: [FormsModule, TranslocoDirective, NgSelectComponent, NgOptionComponent, DropdownDefaultsDirective],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div *transloco="let t" class="text-sm">
      <label [for]="controlId()" class="mb-2 block text-xs font-semibold">{{ t(fallback() ? 'speaking.deviceFallbackLabel' : 'speaking.turnVoiceLabel') }}</label>
      <ng-select [labelForId]="controlId()" appDropdownDefaults [clearable]="false" [searchable]="false"
        [ngModelOptions]="{standalone: true}" [ngModel]="voices.selected()" (ngModelChange)="voices.select($event)"
        [disabled]="disabled() || !voices.supported" [attr.aria-describedby]="controlId() + '-help'">
        <ng-option value="">{{ t('speaking.deviceDefaultVoice') }}</ng-option>
        @for (voice of voices.voices(); track voices.key(voice)) {
          <ng-option [value]="voices.key(voice)">{{ voice.name }} · {{ voice.lang }}</ng-option>
        }
        @if (voices.missing()) {
          <ng-option [value]="voices.selected()" [disabled]="true">{{ t('speaking.deviceVoiceMissingChoice') }}</ng-option>
        }
      </ng-select>
      <p [id]="controlId() + '-help'" class="mt-2 text-xs leading-5 text-[var(--color-on-surface-muted)]">
        {{ t(!voices.supported ? 'speaking.deviceSpeechUnsupported' : !voices.voices().length ? 'speaking.deviceVoicesNotListed' : 'speaking.deviceVoiceChoiceHelp') }}
      </p>
      @if (voices.missing()) {
        <p class="mt-2 text-xs text-[var(--color-warning-700)]" role="status">{{ t('speaking.deviceVoiceMissing') }}</p>
      }
    </div>
  `,
})
export class SpeakingDeviceVoicePicker {
  readonly voices = inject(SpeakingDeviceVoices);
  readonly controlId = input.required<string>();
  readonly disabled = input(false);
  readonly fallback = input(false);
}
