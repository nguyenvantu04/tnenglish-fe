import { ChangeDetectionStrategy, Component, DestroyRef, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NgSelectComponent, NgOptionComponent } from '@ng-select/ng-select';
import { DropdownDefaultsDirective } from '../../../shared/directives/dropdown-defaults';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { TranslocoDirective } from '@jsverse/transloco';
import { LearnerNavigation } from '../../../shared/components/learner-header/learner-header';
import { LearnerHeader } from '../../../shared/components/learner-header/learner-header';
import { StrokeIcon } from '../../../shared/components/stroke-icon/stroke-icon';
import { SpeakingMicCheckComponent } from '../components/speaking-mic-check';
import { SpeakingVoicePreviewComponent } from '../components/speaking-voice-preview';
import { SpeakingApi } from '../speaking.api';
import { SpeakingDeviceVoices } from '../audio/speaking-device-voices';
import { SpeakingDeviceVoicePicker } from '../components/speaking-device-voice-picker';
import { SpeakingOptions, SpeakingScenario, SpeakingSession } from '../speaking.models';
import { FeatureAllowance } from '../../premium/components/feature-allowance';
import { PlanAccessStore } from '../../premium/services/plan-access.store';

@Component({
  selector: 'app-speaking-detail-page',
  standalone: true,
  imports: [
    FormsModule,
    NgSelectComponent,
    NgOptionComponent,
    DropdownDefaultsDirective,

    LearnerHeader,
    StrokeIcon,
    RouterLink,
    TranslocoDirective,
    SpeakingMicCheckComponent,
    SpeakingVoicePreviewComponent,
    SpeakingDeviceVoicePicker,
    FeatureAllowance,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './speaking-detail-page.html',
})
export class SpeakingDetailPage {
  private readonly api = inject(SpeakingApi);
  private readonly access = inject(PlanAccessStore);
  private readonly deviceVoices = inject(SpeakingDeviceVoices);
  private readonly router = inject(Router);
  private readonly destroy = inject(DestroyRef);

  readonly loading = signal(true);
  readonly busy = signal(false);
  private request?: {
    key: string;
    scenarioId: string;
    supportMode: string;
    durationSeconds: number;
    ageConfirmed: boolean;
    voiceName: string;
    turnVoiceName: string;
  };
  readonly drawer = inject(LearnerNavigation).drawerOpen;
  readonly micCheckOpen = signal(false);
  readonly item = signal<SpeakingScenario | null>(null);
  readonly duration = signal(300);
  readonly support = signal('MINIMAL');
  readonly voice = signal('');
  readonly turnVoice = signal('');
  readonly feedbackTiming = signal<'turn' | 'end'>('turn');
  readonly error = signal('');
  readonly options = signal<SpeakingOptions | null>(null);
  readonly openSession = signal<SpeakingSession | null>(null);

  constructor() {
    this.api
      .options()
      .pipe(takeUntilDestroyed(this.destroy))
      .subscribe({
        next: (value) => {
          this.options.set(value);
          this.voice.set(value.defaultVoice ?? value.voices?.[0] ?? '');
          this.turnVoice.set(value.defaultTurnVoice ?? '');
        },
        error: () => this.error.set('load'),
      });
    this.api
      .scenario(inject(ActivatedRoute).snapshot.paramMap.get('id') ?? '')
      .pipe(takeUntilDestroyed(this.destroy))
      .subscribe({
        next: (value) => {
          this.item.set(value);
          this.loading.set(false);
        },
        error: () => {
          this.loading.set(false);
          this.error.set('load');
        },
      });
    this.api
      .history(0)
      .pipe(takeUntilDestroyed(this.destroy))
      .subscribe({
        next: (value) =>
          this.openSession.set(
            value.items.find((s) => ['READY', 'IN_PROGRESS', 'FINISHING'].includes(s.status)) ??
              null,
          ),
        error: () => {},
      });
  }

  create() {
    const item = this.item();
    if (!this.options()?.newSessionsEnabled) {
      this.error.set('sessionsDisabled');
      return;
    }
    if (!item || this.busy()) return;
    if (
      this.request &&
      (this.request.scenarioId !== item.id ||
        this.request.supportMode !== this.support() ||
        this.request.durationSeconds !== this.duration() ||
        this.request.voiceName !== this.voice() ||
        this.request.turnVoiceName !== this.turnVoice())
    ) {
      this.request = undefined;
    }
    this.request ??= {
      key: crypto.randomUUID(),
      scenarioId: item.id,
      supportMode: this.support(),
      durationSeconds: this.duration(),
      ageConfirmed: true,
      voiceName: this.voice(),
      turnVoiceName: this.turnVoice(),
    };
    this.busy.set(true);
    this.error.set('');
    this.api
      .create(this.request, this.request.key)
      .pipe(takeUntilDestroyed(this.destroy))
      .subscribe({
        next: (session) => {
          this.deviceVoices.pinSession(session.id);
          this.busy.set(false);
          this.access.refreshUsage();
          try {
            sessionStorage.setItem('tn_speaking_fb_' + session.id, this.feedbackTiming());
          } catch {
            // Storage is optional: the room falls back to per-turn feedback.
          }
          void this.router.navigate(['/home/speaking/sessions', session.id]);
        },
        error: (err) => {
          this.busy.set(false);
          this.access.refreshUsage();
          this.error.set(err?.status === 409 ? 'activeElsewhereError' : 'create');
        },
      });
  }
}
