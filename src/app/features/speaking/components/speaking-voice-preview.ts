import { ChangeDetectionStrategy, Component, DestroyRef, effect, inject, input, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { TranslocoDirective } from '@jsverse/transloco';
import { StrokeIcon } from '../../../shared/components/stroke-icon/stroke-icon';
import { SpeakingApi } from '../speaking.api';

@Component({
  selector: 'app-speaking-voice-preview', standalone: true,
  imports: [TranslocoDirective, StrokeIcon], changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <span *transloco="let t" class="inline-flex flex-col items-end gap-2">
      <button type="button" [disabled]="!voice() || loading()" (click)="toggle()"
        [attr.aria-pressed]="playing()" class="btn-secondary btn-secondary-compact"
        [attr.aria-label]="t(playing() ? 'speaking.voicePreviewStop' : 'speaking.voicePreviewPlay')">
        <app-stroke-icon [name]="playing() ? 'pause' : 'volume'" iconClass="h-4 w-4" />
        {{ t(loading() ? 'speaking.voicePreviewLoading' : playing() ? 'speaking.voicePreviewStop' : 'speaking.voicePreviewPlay') }}
      </button>
      @if (failed()) {<span role="alert" class="max-w-xs text-xs text-[var(--color-danger-600)]">{{ t('speaking.voicePreviewFailed') }}</span>}
    </span>
  `,
})
export class SpeakingVoicePreviewComponent {
  private readonly api=inject(SpeakingApi);
  private readonly destroy=inject(DestroyRef);
  readonly voice=input<string>('');
  readonly loading=signal(false);
  readonly playing=signal(false);
  readonly failed=signal(false);
  private audio?:HTMLAudioElement;
  private objectUrl='';
  private generation=0;
  constructor(){effect(()=>{this.voice();this.stop();this.failed.set(false);});this.destroy.onDestroy(()=>this.stop());}
  toggle(){
    if(this.playing()||this.loading()){this.stop();return;}
    const name=this.voice().trim();if(!name)return;
    this.stop();const gen=++this.generation;this.failed.set(false);this.loading.set(true);
    this.api.voicePreview(name).pipe(takeUntilDestroyed(this.destroy)).subscribe({
      next:blob=>{
        if(gen!==this.generation)return;
        this.loading.set(false);this.objectUrl=URL.createObjectURL(blob);
        const audio=new Audio(this.objectUrl);this.audio=audio;
        audio.onended=()=>{if(gen===this.generation)this.stop();};
        audio.onerror=()=>{if(gen===this.generation){this.stop();this.failed.set(true);}};
        this.playing.set(true);
        void audio.play().catch(()=>{if(gen===this.generation){this.stop();this.failed.set(true);}});
      },error:()=>{if(gen===this.generation){this.loading.set(false);this.failed.set(true);}},
    });
  }
  stop(){
    this.generation++;this.loading.set(false);this.playing.set(false);
    if(this.audio){this.audio.onended=null;this.audio.onerror=null;this.audio.pause();this.audio=undefined;}
    if(this.objectUrl){URL.revokeObjectURL(this.objectUrl);this.objectUrl='';}
  }
}
