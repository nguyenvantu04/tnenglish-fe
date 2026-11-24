import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { HttpClient } from '@angular/common/http';
import { TranslocoDirective } from '@jsverse/transloco';
import { API_CONFIG } from '../../../core/config/api.config';

interface Draft {
  title: string; summary: string; level: string; learnerRole: string; partnerRole: string;
  background: string; opening: string; goalsText: string; topicIds: string;
}
interface Scenario { id: string; status: string; publishedVersion: number | null; goals: string[]; topicIds: Array<string | number>; title: string; summary: string; level: string; learnerRole: string; partnerRole: string; background: string; opening: string }

@Component({
  selector: 'app-admin-speaking-page', standalone: true, imports: [FormsModule, TranslocoDirective],
  changeDetection: ChangeDetectionStrategy.OnPush, templateUrl: './admin-speaking-page.html',
})
export class AdminSpeakingPage {
  private readonly http = inject(HttpClient);
  private readonly root = `${API_CONFIG.baseUrl}/admin/speaking`;
  readonly items = signal<Scenario[]>([]);
  readonly operations = signal<Record<string, unknown> | null>(null);
  readonly error = signal('');
  readonly saving = signal(false);
  draft: Draft = { title: '', summary: '', level: 'A2', learnerRole: '', partnerRole: '', background: '', opening: '', goalsText: '', topicIds: '' };
  editing: string | null = null;

  constructor() { this.reload(); }

  reload() {
    this.http.get<{ data: Scenario[] }>(`${this.root}/scenarios`).subscribe({ next: (value) => this.items.set(value.data), error: () => this.error.set('load') });
    this.http.get<{ data: Record<string, unknown> }>(`${this.root}/operations`).subscribe({ next: (value) => this.operations.set(value.data) });
  }

  save() {
    const goals = this.draft.goalsText.split('\n').map((item) => item.trim()).filter(Boolean);
    const topicIds = this.draft.topicIds.split(',').map((item) => Number(item.trim())).filter((item) => Number.isInteger(item) && item > 0);
    if (!this.draft.title.trim() || this.draft.title.length > 160 || goals.length < 1 || goals.length > 5 || topicIds.length > 20) {
      this.error.set('invalid'); return;
    }
    this.saving.set(true);
    const body = { ...this.draft, goals, topicIds };
    const url = this.editing ? `${this.root}/scenarios/${this.editing}` : `${this.root}/scenarios`;
    this.http.post(url, body).subscribe({ next: () => { this.editing = null; this.saving.set(false); this.reload(); }, error: () => { this.saving.set(false); this.error.set('save'); } });
  }

  edit(item: Scenario) {
    if (item.status !== 'DRAFT') { this.error.set('published-readonly'); return; }
    this.editing = item.id;
    this.draft = { title: item.title, summary: item.summary, level: item.level, learnerRole: item.learnerRole, partnerRole: item.partnerRole, background: item.background, opening: item.opening, goalsText: item.goals.join('\n'), topicIds: (item.topicIds ?? []).join(',') };
  }

  publish(id: string) { this.http.post(`${this.root}/scenarios/${id}/publish`, {}).subscribe({ next: () => this.reload(), error: () => this.error.set('publish') }); }
  archive(id: string) { this.http.post(`${this.root}/scenarios/${id}/archive`, {}).subscribe({ next: () => this.reload(), error: () => this.error.set('archive') }); }
  clone(id: string) { this.http.post(`${this.root}/scenarios/${id}/clone`, {}).subscribe({ next: () => this.reload(), error: () => this.error.set('clone') }); }
}
