import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  inject,
  input,
  signal,
} from '@angular/core';
import { DatePipe, DecimalPipe } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { TranslocoDirective } from '@jsverse/transloco';
import { NgSelectComponent, NgOptionComponent } from '@ng-select/ng-select';
import { DropdownDefaultsDirective } from '../../../../shared/directives/dropdown-defaults';
import { API_CONFIG } from '../../../../core/config/api.config';

interface Runtime {
  instanceId: string;
  task: string;
  registryEnabled: boolean;
  source: string;
  connectionId: string | null;
  startedAt: string;
  lastSeenAt: string;
  droppedEvents: number;
}
interface Monitoring {
  fetchedAt: string;
  from: string;
  to: string;
  freshSeconds: number;
  runtimeTruncated: boolean;
  stats: {
    calls: number;
    successes: number;
    p50Ms: number | null;
    p95Ms: number | null;
    lastCallAt: string | null;
  };
  runtimes: Runtime[];
  savedBindings: { task: string; connectionId: string | null }[];
  failures: {
    task: string;
    connectionId: string | null;
    outcome: string;
    latencyMs: number;
    occurredAt: string;
  }[];
}
@Component({
  selector: 'app-ai-monitoring-panel',
  imports: [
    TranslocoDirective,
    FormsModule,
    DatePipe,
    DecimalPipe,
    NgSelectComponent,
    NgOptionComponent,
    DropdownDefaultsDirective,
    RouterLink,
  ],
  templateUrl: './ai-monitoring-panel.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AiMonitoringPanel {
  readonly connections =
    input.required<{ id: string; name: string; model: string; capability: string }[]>();
  readonly textConnections = computed(() =>
    this.connections().filter((connection) => connection.capability === 'TEXT_LLM'),
  );
  readonly bindings = input.required<{ task: string; connectionId: string | null }[]>();
  private readonly http = inject(HttpClient);
  private readonly destroy = inject(DestroyRef);
  readonly data = signal<Monitoring | null>(null);
  readonly loading = signal(false);
  readonly failed = signal(false);
  readonly now = signal(Date.now());
  readonly tasks = [
    'reading.explanation',
    'writing.grading',
    'vocabulary.context-reading',
    'vocabulary.word-lookup',
    'speaking.text',
  ];
  hours = 24;
  task = '';
  connection = '';
  readonly visibleTasks = computed(() =>
    this.tasks.filter((task) => !this.taskFilter() || task === this.taskFilter()),
  );
  private readonly taskFilter = signal('');
  readonly successRate = computed(() => {
    const stats = this.data()?.stats;
    return stats?.calls ? (stats.successes / stats.calls) * 100 : null;
  });
  constructor() {
    const timer = setInterval(() => this.now.set(Date.now()), 30000);
    this.destroy.onDestroy(() => clearInterval(timer));
    this.load();
  }
  load(): void {
    if (this.loading()) return;
    this.loading.set(true);
    this.failed.set(false);
    this.data.set(null);
    this.taskFilter.set(this.task);
    this.http
      .get<Monitoring>(`${API_CONFIG.baseUrl}/admin/ai-connections/monitoring`, {
        params: { hours: this.hours, task: this.task, connection: this.connection },
      })
      .pipe(takeUntilDestroyed(this.destroy))
      .subscribe({
        next: (value) => {
          this.data.set(value);
          this.now.set(Date.now());
          this.loading.set(false);
        },
        error: () => {
          this.failed.set(true);
          this.loading.set(false);
        },
      });
  }
  name(id: string | null): string {
    return (
      this.connections().find((c) => c.id.toLowerCase() === id?.toLowerCase())?.name ?? id ?? ''
    );
  }
  saved(task: string): string | null {
    return (
      (this.data()?.savedBindings ?? this.bindings()).find((b) => b.task === task)?.connectionId ??
      null
    );
  }
  runtimes(task: string): Runtime[] {
    return this.data()?.runtimes.filter((r) => r.task === task) ?? [];
  }
  state(runtime: Runtime): string {
    // Never call a heartbeat a provider health check; old observations cannot certify current runtime.
    const seen = Date.parse(runtime.lastSeenAt);
    const observedNow = Math.max(this.now(), Date.parse(this.data()?.fetchedAt ?? '') || 0);
    if (
      !Number.isFinite(seen) ||
      seen > observedNow + 30000 ||
      observedNow - seen > (this.data()?.freshSeconds ?? 90) * 1000
    )
      return 'stale';
    if (runtime.source === 'UNRESOLVED') return 'unknown';
    const saved = this.saved(runtime.task);
    if (saved && !runtime.registryEnabled) return 'disabled';
    if ((saved?.toLowerCase() ?? null) !== (runtime.connectionId?.toLowerCase() ?? null))
      return 'pending';
    return runtime.source === 'SHARED' ? 'matched' : 'module';
  }
}
