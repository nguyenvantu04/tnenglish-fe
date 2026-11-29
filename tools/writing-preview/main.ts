import { ChangeDetectionStrategy, Component, DestroyRef, HostListener, Injectable, computed, inject, signal } from '@angular/core';
import { bootstrapApplication } from '@angular/platform-browser';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { NgSelectComponent } from '@ng-select/ng-select';
import { provideTransloco, TranslocoDirective, TranslocoLoader, TranslocoService, Translation } from '@jsverse/transloco';
import { of } from 'rxjs';
import { StrokeIcon, StrokeIconName } from '../../src/app/shared/components/stroke-icon/stroke-icon';
import { BrandLogoComponent } from '../../src/app/shared/components/brand-logo/brand-logo';
import { DropdownDefaultsDirective } from '../../src/app/shared/directives/dropdown-defaults';
import { EN, VI } from './preview.i18n';
import { Copy, LESSONS, ORIGINAL, REVISED, Report, illustrativeReport } from './fixtures';

type Assessment = 'pending' | 'unknown' | 'error' | 'ready' | 'partial' | 'notAssessable' | 'custom';
type PreviewOutcome = 'normal' | 'error' | 'slow' | 'unknown' | 'quota' | 'unavailable' | 'notAssessable' | 'partial';
interface Submission { id: number; text: string; at: string; state: Assessment; slow: boolean; }
interface Work { lessonId: string; draft: string; saved: string; mode: 'edit' | 'review'; submissions: Submission[]; updated: string; }
interface TextPart { text: string; marked: boolean; }
const STORAGE_KEY = 'tnenglish-writing-ui-preview-v1';

@Component({
  selector: 'app-root', standalone: true,
  imports: [ReactiveFormsModule, TranslocoDirective, StrokeIcon, BrandLogoComponent, NgSelectComponent, DropdownDefaultsDirective],
  templateUrl: './preview.html', styleUrl: './preview.css', changeDetection: ChangeDetectionStrategy.OnPush,
})
export class WritingPreview {
  private readonly transloco = inject(TranslocoService);
  private readonly destroyRef = inject(DestroyRef);
  readonly language = signal<'vi' | 'en'>('vi');
  readonly lessons = LESSONS;
  readonly view = signal<'library' | 'workspace'>('library');
  readonly libraryTab = signal<'tasks' | 'mine'>('tasks');
  readonly lessonId = signal('weekend');
  readonly works = signal<Work[]>(this.restore());
  readonly collapsed = signal(false);
  readonly mobileOpen = signal(false);
  readonly panel = signal<'writing' | 'feedback'>('feedback');
  readonly selectedIndex = signal(0);
  readonly selectedSuggestion = signal(-1);
  readonly plain = signal(false);
  readonly notice = signal('');
  readonly copyFeedback = signal<{ target: string; message: 'copied' | 'copyFailed' } | null>(null);
  readonly saving = signal(false);
  readonly saveFailure = signal(false);
  readonly storageError = signal(false);
  readonly nextOutcome = signal<PreviewOutcome>('normal');
  readonly modal = signal<'conflict' | 'leave' | null>(null);
  readonly search = new FormControl('', { nonNullable: true });
  readonly level = new FormControl<string | null>(null);
  readonly type = new FormControl<string | null>(null);
  readonly editor = new FormControl('', { nonNullable: true });
  readonly history = new FormControl(0, { nonNullable: true });
  private readonly searchValue = signal('');
  private readonly levelValue = signal<string | null>(null);
  private readonly typeValue = signal<string | null>(null);
  private saveTimer: number | undefined;
  private copyFeedbackTimer: number | undefined;
  private copyRequest = 0;
  private readonly assessmentTimers = new Map<string, number>();
  private returnFocus: HTMLElement | null = null;
  private pendingNavigation: (() => void) | null = null;
  private conflictSaved = '';

  readonly lesson = computed(() => LESSONS.find((item) => item.id === this.lessonId()) ?? LESSONS[0]);
  readonly work = computed(() => this.works().find((item) => item.lessonId === this.lessonId()) ?? null);
  readonly submission = computed(() => this.work()?.submissions[this.selectedIndex()] ?? null);
  readonly report = computed<Report | null>(() => {
    const submission = this.submission();
    return submission && ['ready', 'partial'].includes(submission.state) ? illustrativeReport(this.lessonId(), submission.text) : null;
  });
  readonly assessmentBusy = computed(() => ['pending', 'unknown'].includes(this.work()?.submissions.at(-1)?.state ?? ''));
  readonly canRetry = computed(() => { const submission = this.submission(); const work = this.work();
    return !!submission && !!work && submission.state === 'error' && submission.id === work.submissions.at(-1)?.id && submission.text === work.draft;
  });
  readonly dirty = computed(() => !!this.work() && this.work()!.draft !== this.work()!.saved);
  readonly count = computed(() => this.countWords(this.work()?.draft ?? ''));
  readonly tooLong = computed(() => this.count() > 1000 || (this.work()?.draft.length ?? 0) > 10000);
  readonly filtered = computed(() => {
    const query = this.searchValue().trim().toLocaleLowerCase();
    return LESSONS.filter((item) => (!this.levelValue() || item.level === this.levelValue())
      && (!this.typeValue() || item.type === this.typeValue())
      && (!query || `${item.title} ${this.copy(item.summary)}`.toLocaleLowerCase().includes(query)));
  });
  readonly levelOptions = ['A1', 'A2', 'B1', 'B2'].map((value) => ({ value, label: value }));
  readonly typeOptions = computed(() => { const labels = this.language() === 'vi' ? VI : EN;
    return ['EMAIL', 'DESCRIPTION', 'OPINION'].map((value) => ({ value, label: labels[value as 'EMAIL' | 'DESCRIPTION' | 'OPINION'] }));
  });
  readonly historyOptions = computed(() => {
    const word = this.language() === 'vi' ? VI.submission : EN.submission;
    return (this.work()?.submissions ?? []).map((item, value) => ({ value, label: `${word} ${value + 1}` }));
  });
  readonly parts = computed<TextPart[]>(() => {
    const text = this.submission()?.text ?? '';
    const suggestion = this.report()?.suggestions[this.selectedSuggestion()];
    if (this.plain() || !suggestion) return [{ text, marked: false }];
    const start = text.indexOf(suggestion.quote);
    if (start < 0) return [{ text, marked: false }];
    return [{ text: text.slice(0, start), marked: false }, { text: suggestion.quote, marked: true }, { text: text.slice(start + suggestion.quote.length), marked: false }];
  });
  readonly navItems: { key: 'home' | 'reading' | 'title' | 'speaking' | 'vocabulary'; icon: StrokeIconName }[] = [
    { key: 'home', icon: 'home' }, { key: 'reading', icon: 'book' }, { key: 'title', icon: 'pen' }, { key: 'speaking', icon: 'mic' }, { key: 'vocabulary', icon: 'layers' },
  ];

  constructor() {
    const subscriptions = [
      this.search.valueChanges.subscribe((value) => this.searchValue.set(value)),
      this.level.valueChanges.subscribe((value) => this.levelValue.set(value)),
      this.type.valueChanges.subscribe((value) => this.typeValue.set(value)),
      this.editor.valueChanges.subscribe((value) => this.onInput(value)),
      this.history.valueChanges.subscribe((value) => this.chooseSubmission(value)),
    ];
    this.readLocation();
    this.destroyRef.onDestroy(() => {
      this.flushSave();
      window.clearTimeout(this.saveTimer);
      window.clearTimeout(this.copyFeedbackTimer);
      this.copyRequest++;
      for (const timer of this.assessmentTimers.values()) window.clearTimeout(timer);
      subscriptions.forEach((subscription) => subscription.unsubscribe());
    });
  }
  copy(value: Copy) { return value[this.language()]; }
  text(key: keyof typeof VI) { return (this.language() === 'vi' ? VI : EN)[key]; }
  setLanguage(language: 'vi' | 'en') {
    this.language.set(language); this.transloco.setActiveLang(language); document.documentElement.lang = language;
  }
  countWords(text: string) { return text.match(/[\p{L}\p{N}]+(?:['’\-][\p{L}\p{N}]+)*/gu)?.length ?? 0; }
  workFor(id: string) { return this.works().find((work) => work.lessonId === id); }
  lessonFor(id: string) { return LESSONS.find((lesson) => lesson.id === id) ?? LESSONS[0]; }
  stateFor(id: string): keyof typeof VI {
    const work = this.workFor(id); if (!work || work.mode === 'edit') return 'drafts';
    const state = work.submissions.at(-1)?.state;
    if (state === 'pending' || state === 'unknown') return 'waiting';
    if (state === 'error' || state === 'notAssessable') return 'failed';
    if (state === 'custom') return 'custom';
    return 'reviewed';
  }
  latestScore(work: Work) { const last = work.submissions.at(-1); return last?.state === 'ready' ? illustrativeReport(work.lessonId, last.text)?.score : null; }
  date(value: string) { return new Intl.DateTimeFormat(this.language() === 'vi' ? 'vi-VN' : 'en-GB', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }).format(new Date(value)); }
  clearFilters() { this.search.setValue(''); this.level.setValue(null); this.type.setValue(null); }
  selectLibraryTab(tab: 'tasks' | 'mine') { this.libraryTab.set(tab); this.notice.set(''); }

  openLesson(id: string, event?: Event) {
    event?.preventDefault();
    this.navigate(() => {
      this.lessonId.set(id); this.view.set('workspace'); this.syncEditor();
      this.selectedIndex.set(Math.max(0, (this.work()?.submissions.length ?? 1) - 1));
      this.history.setValue(this.selectedIndex(), { emitEvent: false });
      this.panel.set('feedback'); this.selectedSuggestion.set(-1); this.notice.set('');
      window.history.pushState({}, '', `#task/${id}`); this.focus('workspace-title', true);
    });
  }
  goLibrary(event?: Event) {
    event?.preventDefault(); this.navigate(() => { this.view.set('library'); this.notice.set(''); window.history.pushState({}, '', '#library'); this.focus('library-title', true); });
  }
  private navigate(action: () => void) {
    this.flushSave();
    if (this.dirty()) { this.pendingNavigation = action; this.openModal('leave'); return; }
    action();
  }
  @HostListener('window:popstate') locationChanged() {
    this.flushSave();
    if (this.dirty()) { window.history.pushState({}, '', this.view() === 'workspace' ? `#task/${this.lessonId()}` : '#library'); this.pendingNavigation = () => { this.view.set('library'); window.history.replaceState({}, '', '#library'); this.focus('library-title', true); }; this.openModal('leave'); return; }
    this.readLocation();
  }
  private readLocation() {
    const id = window.location.hash.replace('#task/', '');
    if (LESSONS.some((lesson) => lesson.id === id)) {
      this.lessonId.set(id); this.view.set('workspace'); this.syncEditor();
      this.selectedIndex.set(Math.max(0, (this.work()?.submissions.length ?? 1) - 1));
      this.history.setValue(this.selectedIndex(), { emitEvent: false });
    } else this.view.set('library');
  }
  start() {
    if (!this.work()) {
      const now = new Date().toISOString();
      this.works.update((works) => [...works, { lessonId: this.lessonId(), draft: '', saved: '', mode: 'edit', submissions: [], updated: now }]); this.persist();
    }
    this.syncEditor(); this.focus('writing-editor');
  }
  private updateWork(id: string, change: (work: Work) => Work) { this.works.update((works) => works.map((work) => work.lessonId === id ? change(work) : work)); }
  private syncEditor() { this.editor.setValue(this.work()?.draft ?? '', { emitEvent: false }); }
  private onInput(value: string) {
    if (!this.work() || this.work()?.mode !== 'edit') return;
    const text = value.replace(/\r\n?/g, '\n');
    this.updateWork(this.lessonId(), (work) => ({ ...work, draft: text, updated: new Date().toISOString() }));
    this.notice.set(''); this.saving.set(true); window.clearTimeout(this.saveTimer);
    this.saveTimer = window.setTimeout(() => this.flushSave(), 850);
  }
  flushSave() {
    window.clearTimeout(this.saveTimer); this.saving.set(false);
    if (!this.work() || !this.dirty()) return;
    if (this.saveFailure() || this.tooLong()) return;
    const id = this.lessonId(); const previous = this.work()!.saved;
    this.updateWork(id, (work) => ({ ...work, saved: work.draft }));
    if (!this.persist()) this.updateWork(id, (work) => ({ ...work, saved: previous }));
  }
  retrySave() { this.saveFailure.set(false); this.storageError.set(false); this.flushSave(); }
  private persist() {
    try { sessionStorage.setItem(STORAGE_KEY, JSON.stringify({ version: 1, works: this.works().map((work) => ({ ...work, draft: work.saved })) })); this.storageError.set(false); return true; }
    catch { this.storageError.set(true); return false; }
  }
  private restore(): Work[] {
    try {
      const raw = sessionStorage.getItem(STORAGE_KEY); if (!raw || raw.length > 500000) return [];
      const parsed = JSON.parse(raw);
      if (parsed.version !== 1 || !Array.isArray(parsed.works)) return [];
      return parsed.works.filter((work: Work) => LESSONS.some((lesson) => lesson.id === work.lessonId) && typeof work.draft === 'string' && typeof work.saved === 'string' && ['edit', 'review'].includes(work.mode) && Array.isArray(work.submissions) && work.submissions.every((item) => typeof item.id === 'number' && typeof item.text === 'string' && typeof item.at === 'string' && ['pending', 'unknown', 'error', 'ready', 'partial', 'notAssessable', 'custom'].includes(item.state)))
        .map((work: Work) => ({ ...work, submissions: work.submissions.map((item) => item.state === 'pending' ? { ...item, state: 'error' as const, slow: false } : item) }));
    } catch { return []; }
  }
  submit() {
    const work = this.work(); if (!work || work.mode !== 'edit' || this.tooLong()) return;
    if (this.count() < 5) { this.notice.set('tooShort'); this.focus('writing-editor'); return; }
    this.flushSave(); if (this.dirty()) { this.focus('save-status'); return; }
    const last = work.submissions.at(-1);
    if (last?.text === work.draft) { this.updateWork(work.lessonId, (value) => ({ ...value, mode: 'review' })); this.selectedIndex.set(work.submissions.length - 1); this.history.setValue(work.submissions.length - 1, { emitEvent: false }); this.panel.set('feedback'); this.notice.set('unchanged'); this.persist(); return; }
    const outcome = this.nextOutcome();
    if (outcome === 'quota' || outcome === 'unavailable') { this.notice.set(outcome === 'quota' ? 'quotaBody' : 'unavailableBody'); this.nextOutcome.set('normal'); return; }
    const submission: Submission = { id: Date.now(), text: work.draft, at: new Date().toISOString(), state: outcome === 'unknown' ? 'unknown' : 'pending', slow: outcome === 'slow' };
    this.updateWork(work.lessonId, (value) => ({ ...value, mode: 'review', submissions: [...value.submissions, submission], updated: submission.at }));
    this.selectedIndex.set(work.submissions.length); this.history.setValue(work.submissions.length, { emitEvent: false });
    this.panel.set('feedback'); this.selectedSuggestion.set(-1); this.persist(); this.focus('feedback-heading');
    this.scheduleAssessment(work.lessonId, submission.id, this.nextOutcome()); this.nextOutcome.set('normal');
  }
  private scheduleAssessment(id: string, submissionId: number, outcome: PreviewOutcome) {
    if (outcome === 'slow' || outcome === 'unknown') return;
    const key = `${id}:${submissionId}`;
    window.clearTimeout(this.assessmentTimers.get(key));
    this.assessmentTimers.set(key, window.setTimeout(() => {
      this.updateWork(id, (work) => ({ ...work, submissions: work.submissions.map((submission) => submission.id === submissionId ? { ...submission, slow: false, state: this.assessmentResult(id, submission.text, outcome) } : submission) }));
      this.assessmentTimers.delete(key); this.persist();
    }, 1400));
  }
  private assessmentResult(id: string, text: string, outcome: PreviewOutcome): Assessment {
    if (outcome === 'error') return 'error';
    if (!illustrativeReport(id, text)) return 'custom';
    if (outcome === 'partial' || outcome === 'notAssessable') return outcome;
    return 'ready';
  }
  retryAssessment() {
    const submission = this.submission(); const work = this.work();
    if (!submission || !work || !this.canRetry()) return;
    this.updateWork(this.lessonId(), (work) => ({ ...work, submissions: work.submissions.map((item) => item.id === submission.id ? { ...item, state: 'pending', slow: false } : item) }));
    this.persist(); this.scheduleAssessment(this.lessonId(), submission.id, 'normal');
  }
  finishSlow() {
    const submission = this.submission(); if (!submission) return;
    this.updateWork(this.lessonId(), (work) => ({ ...work, submissions: work.submissions.map((item) => item.id === submission.id ? { ...item, state: 'pending', slow: false } : item) }));
    this.persist(); this.scheduleAssessment(this.lessonId(), submission.id, 'normal');
  }
  revise() {
    const work = this.work(); if (!work || this.assessmentBusy()) return;
    this.updateWork(work.lessonId, (value) => ({ ...value, mode: 'edit' }));
    this.selectedIndex.set(work.submissions.length - 1); this.persist(); this.syncEditor(); this.focus('writing-editor');
  }
  chooseSubmission(index: number) { this.selectedIndex.set(index); this.selectedSuggestion.set(-1); this.panel.set('feedback'); }
  viewOld() {
    this.flushSave(); if (this.dirty()) return;
    this.updateWork(this.lessonId(), (work) => ({ ...work, mode: 'review' }));
    this.selectedIndex.set(Math.max(0, (this.work()?.submissions.length ?? 1) - 1)); this.history.setValue(this.selectedIndex(), { emitEvent: false }); this.persist();
  }
  locate(index: number) {
    this.selectedSuggestion.set(index); this.plain.set(false); this.panel.set('writing'); this.focus('selected-quote');
  }
  returnToSuggestion() { this.panel.set('feedback'); this.focus(`suggestion-${this.selectedSuggestion()}`); }
  choosePanel(value: 'writing' | 'feedback') { this.panel.set(value); }
  tabKeys(event: KeyboardEvent, group: 'library' | 'feedback') {
    if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
    event.preventDefault();
    if (group === 'library') { const tab = event.key === 'Home' ? 'tasks' : event.key === 'End' ? 'mine' : this.libraryTab() === 'tasks' ? 'mine' : 'tasks'; this.libraryTab.set(tab); this.focus(`tab-${tab}`, false); }
    else { const tab = event.key === 'Home' ? 'writing' : event.key === 'End' ? 'feedback' : this.panel() === 'writing' ? 'feedback' : 'writing'; this.panel.set(tab); this.focus(`tab-${tab}`, false); }
  }
  async copyWriting(target: string) {
    const request = ++this.copyRequest;
    window.clearTimeout(this.copyFeedbackTimer); this.copyFeedback.set(null);
    let message: 'copied' | 'copyFailed' = 'copied';
    try { await navigator.clipboard.writeText(this.work()?.draft ?? ''); }
    catch { message = 'copyFailed'; }
    if (request !== this.copyRequest) return;
    this.copyFeedback.set({ target, message });
    this.copyFeedbackTimer = window.setTimeout(() => this.copyFeedback.set(null), message === 'copied' ? 4000 : 8000);
  }
  private focus(id: string, top = false) { window.setTimeout(() => { if (top) window.scrollTo({ top: 0 }); const element = document.getElementById(id); element?.focus({ preventScroll: true }); if (!top) element?.scrollIntoView({ block: 'nearest' }); }); }

  skipToMain(event: Event) { event.preventDefault(); this.focus('main'); }
  dialogKeys(event: KeyboardEvent) {
    if (event.key !== 'Tab') return;
    const dialog = event.currentTarget as HTMLDialogElement;
    const controls = Array.from(dialog.querySelectorAll<HTMLElement>('button:not([disabled]), a[href], input:not([disabled]), [tabindex="0"]')).filter((element) => element.getClientRects().length > 0);
    const first = controls[0]; const last = controls.at(-1);
    if (!first || !last) { event.preventDefault(); return; }
    if (event.shiftKey && (document.activeElement === first || !controls.includes(document.activeElement as HTMLElement))) { event.preventDefault(); last.focus(); }
    else if (!event.shiftKey && (document.activeElement === last || !dialog.contains(document.activeElement))) { event.preventDefault(); first.focus(); }
  }
  openMenu() {
    this.returnFocus = document.activeElement as HTMLElement; this.mobileOpen.set(true);
    const dialog = document.getElementById('mobile-navigation') as HTMLDialogElement; dialog.showModal(); this.focus('mobile-writing');
  }
  closeMenu() { (document.getElementById('mobile-navigation') as HTMLDialogElement).close(); this.mobileOpen.set(false); this.returnFocus?.focus(); }
  navAction(key: string) { if (key === 'title') { if (this.mobileOpen()) this.closeMenu(); this.goLibrary(); } else this.notice.set('otherModule'); }
  private openModal(kind: 'conflict' | 'leave') {
    this.returnFocus = document.activeElement as HTMLElement; this.modal.set(kind);
    const dialog = document.getElementById('preview-dialog') as HTMLDialogElement;
    dialog.showModal(); this.focus('modal-title');
  }
  closeModal() { (document.getElementById('preview-dialog') as HTMLDialogElement).close(); this.modal.set(null); this.pendingNavigation = null; this.returnFocus?.focus(); }
  leaveUnsaved() { const action = this.pendingNavigation; this.closeModal(); action?.(); }
  showConflict() {
    if (!this.work() || this.work()?.mode !== 'edit') this.loadSample('draft');
    this.conflictSaved = `${this.work()?.saved ?? ORIGINAL}\n\nP.S. Let me know if Sunday works for you.`;
    this.openModal('conflict');
  }
  otherDraft() { return this.conflictSaved; }
  resolveConflict(keepCurrent: boolean) {
    if (!keepCurrent) { this.updateWork(this.lessonId(), (work) => ({ ...work, draft: this.conflictSaved })); this.syncEditor(); }
    this.saveFailure.set(false); this.closeModal(); this.flushSave(); this.focus('writing-editor');
  }
  loadSample(scenario: 'draft' | 'result' | 'revised' | 'blank') {
    for (const timer of this.assessmentTimers.values()) window.clearTimeout(timer); this.assessmentTimers.clear(); window.clearTimeout(this.saveTimer);
    this.saveFailure.set(false); this.saving.set(false); this.nextOutcome.set('normal'); this.notice.set('');
    const now = new Date().toISOString();
    const submissions: Submission[] = scenario === 'result' || scenario === 'revised' ? [{ id: Date.now(), text: ORIGINAL, at: now, state: 'ready', slow: false }] : [];
    if (scenario === 'revised') submissions.push({ id: Date.now() + 1, text: REVISED, at: now, state: 'ready', slow: false });
    const draft = scenario === 'blank' ? '' : scenario === 'revised' ? REVISED : ORIGINAL;
    const work: Work = { lessonId: 'weekend', draft, saved: draft, mode: submissions.length ? 'review' : 'edit', submissions, updated: now };
    this.works.update((works) => [...works.filter((item) => item.lessonId !== 'weekend'), work]); this.lessonId.set('weekend'); this.view.set('workspace'); this.selectedIndex.set(Math.max(0, submissions.length - 1)); this.history.setValue(this.selectedIndex(), { emitEvent: false }); this.selectedSuggestion.set(-1); this.plain.set(false); this.panel.set('feedback'); this.syncEditor(); this.persist(); window.history.replaceState({}, '', '#task/weekend'); this.focus('workspace-title', true);
  }
  @HostListener('window:beforeunload', ['$event']) beforeUnload(event: BeforeUnloadEvent) { this.flushSave(); if (this.dirty()) { event.preventDefault(); event.returnValue = ''; } }
}

@Injectable({ providedIn: 'root' })
class PreviewLoader implements TranslocoLoader {
  getTranslation(language: string) {
    return of<Translation>({ p: language === 'en' ? EN : VI, common: language === 'en'
      ? { loading: 'Loading…', dropdown: { noResults: 'No results', typeToSearch: 'Type to search', clear: 'Clear', options: 'Options' } }
      : { loading: 'Đang tải…', dropdown: { noResults: 'Không có kết quả', typeToSearch: 'Nhập để tìm', clear: 'Xóa', options: 'Lựa chọn' } } });
  }
}
bootstrapApplication(WritingPreview, { providers: [provideTransloco({ config: { availableLangs: ['vi', 'en'], defaultLang: 'vi', reRenderOnLangChange: true, prodMode: false }, loader: PreviewLoader })] }).catch(console.error);
