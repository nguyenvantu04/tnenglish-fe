import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideTransloco, TranslocoLoader } from '@jsverse/transloco';
import { of } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';
import { API_CONFIG } from '../../../../core/config/api.config';
import { AuthService } from '../../../../core/services/auth.service';
import { ToastService } from '../../../../shared/services/toast.service';
import { AdminCategoryResponse } from '../../dto/admin-category.dto';
import { AdminCategoriesPageComponent } from './admin-categories-page';

class Loader implements TranslocoLoader {
  getTranslation() { return of({}); }
}
const root = `${API_CONFIG.baseUrl}/admin/categories`;
const row: AdminCategoryResponse = {
  id: 7, name: 'Travel', slug: 'travel', description: 'Private draft',
  createdAt: '2026-11-14T00:00:00Z', updatedAt: '2026-11-14T00:00:00Z',
};
const list = (items = [row]) => ({ message: 'ok', code: 200, data: {
  items, page: 0, size: 20, totalElements: items.length, totalPages: 1, hasNext: false, hasPrevious: false,
} });
async function render() {
  const authRevision = signal(0);
  const isAuthenticated = signal(true);
  const toast = { success: vi.fn(), error: vi.fn() };
  await TestBed.configureTestingModule({
    imports: [AdminCategoriesPageComponent],
    providers: [
      provideHttpClient(), provideHttpClientTesting(),
      { provide: AuthService, useValue: { authRevision, isAuthenticated } },
      { provide: ToastService, useValue: toast },
      provideTransloco({ config: { availableLangs: ['en'], defaultLang: 'en', prodMode: true }, loader: Loader }),
    ],
  }).compileComponents();
  const fixture = TestBed.createComponent(AdminCategoriesPageComponent);
  const http = TestBed.inject(HttpTestingController);
  fixture.detectChanges();
  http.expectOne((req) => req.url === root && req.method === 'GET').flush(list());
  fixture.detectChanges();
  return { component: fixture.componentInstance, fixture, http, toast, authRevision, isAuthenticated };
}

describe('Existing admin category HTTP lifecycle', () => {
  it('cancels an older list request when searching again and retains only the current response', async () => {
    const { component, http } = await render();
    component.keyword.set('old');
    component.search();
    const old = http.expectOne((req) => req.url === root && req.params.get('keyword') === 'old');
    component.keyword.set('new');
    component.search();
    expect(old.cancelled).toBe(true);
    const current = http.expectOne((req) => req.url === root && req.params.get('keyword') === 'new');
    current.flush(list([{ ...row, name: 'Current' }]));
    expect(component.page()?.items[0]?.name).toBe('Current');
    http.verify();
  });

  it('sends only one update while the first save is awaiting a response', async () => {
    const { component, http } = await render();
    component.openEditForm(row);
    component.formName.set('Revised');
    component.saveForm();
    component.saveForm();
    const writes = http.match((req) => req.method === 'PUT' && req.url === `${root}/7`);
    expect(writes).toHaveLength(1);
    expect(writes[0].request.body.name).toBe('Revised');
    writes[0].flush({ code: 200, message: 'ok', data: { ...row, name: 'Server revised' } });
    http.expectOne((req) => req.url === root && req.method === 'GET').flush(list([{ ...row, name: 'Server revised' }]));
    expect(component.showForm()).toBe(false);
    expect(component.page()?.items[0]?.name).toBe('Server revised');
    http.verify();
  });

  it('cancels a pending write on destruction without late reload or toast', async () => {
    const { component, fixture, http, toast } = await render();
    component.openEditForm(row);
    component.saveForm();
    const write = http.expectOne(`${root}/7`);
    fixture.destroy();
    expect(write.cancelled).toBe(true);
    expect(toast.success).not.toHaveBeenCalled();
    http.expectNone((req) => req.url === root);
    http.verify();
  });

  it('clears private list and editor and cancels pending save on logout', async () => {
    const { component, fixture, http, authRevision, isAuthenticated, toast } = await render();
    component.openEditForm(row);
    component.saveForm();
    const write = http.expectOne(`${root}/7`);
    isAuthenticated.set(false);
    authRevision.update((revision) => revision + 1);
    fixture.detectChanges();
    expect(write.cancelled).toBe(true);
    expect(component.page()).toBeUndefined();
    expect(component.showForm()).toBe(false);
    expect(component.editingItem()).toBeNull();
    expect(component.formName()).toBe('');
    expect(component.formDescription()).toBe('');
    expect(toast.success).not.toHaveBeenCalled();
    component.saveForm();
    http.expectNone((req) => req.url.startsWith(root));
    http.verify();
  });

  it('sends one delete and blocks a competing save until authoritative list reload', async () => {
    const { component, http, toast } = await render();
    component.confirmDelete(row);
    component.doDelete();
    component.doDelete();
    component.openCreateForm();
    component.saveForm();
    const deletes = http.match((req) => req.url === `${root}/7` && req.method === 'DELETE');
    expect(deletes).toHaveLength(1);
    http.expectNone((req) => req.url === root && req.method === 'POST');
    deletes[0].flush({ code: 200, message: 'ok' });
    http.expectOne((req) => req.url === root && req.method === 'GET').flush(list([]));
    expect(component.deleteTarget()).toBeNull();
    expect(component.page()?.items).toEqual([]);
    expect(toast.success).toHaveBeenCalledTimes(1);
    http.verify();
  });

  it.each(['success', 'error'] as const)('ignores a save %s received after account replacement before effects run', async (outcome) => {
    const { component, fixture, http, authRevision, toast } = await render();
    component.openEditForm(row);
    component.saveForm();
    const write = http.expectOne(`${root}/7`);
    authRevision.update((revision) => revision + 1);
    if (outcome === 'success') write.flush({ code: 200, data: row });
    else write.flush({}, { status: 503, statusText: 'Unavailable' });
    expect(component.page()).toBeUndefined();
    expect(component.showForm()).toBe(false);
    expect(component.formName()).toBe('');
    expect(toast.success).not.toHaveBeenCalled();
    expect(toast.error).not.toHaveBeenCalled();
    http.expectNone((req) => req.url === root);
    fixture.detectChanges();
    http.expectOne((req) => req.url === root && req.method === 'GET').flush(list([{ ...row, name: 'Other account' }]));
    expect(component.page()?.items[0]?.name).toBe('Other account');
    http.verify();
  });

  it('cancels pending deletion on logout and blocks delete after destruction', async () => {
    const { component, fixture, http, authRevision, isAuthenticated } = await render();
    component.confirmDelete(row);
    component.doDelete();
    const write = http.expectOne(`${root}/7`);
    isAuthenticated.set(false);
    authRevision.update((revision) => revision + 1);
    fixture.detectChanges();
    expect(write.cancelled).toBe(true);
    expect(component.deleteTarget()).toBeNull();
    expect(component.page()).toBeUndefined();
    fixture.destroy();
    component.confirmDelete(row);
    component.doDelete();
    http.expectNone((req) => req.url.startsWith(root));
    http.verify();
  });

  it.each([0, 503])('blocks blind save retry after uncertain status %s until a successful reload', async (status) => {
    const { component, http } = await render();
    component.openEditForm(row);
    component.formName.set('Attempted');
    component.saveForm();
    const write = http.expectOne(`${root}/7`);
    if (status === 0) write.error(new ProgressEvent('network'));
    else write.flush({}, { status, statusText: 'Unavailable' });
    component.saveForm();
    http.expectNone(`${root}/7`);
    component.loadData();
    const failedReload = http.expectOne((req) => req.url === root && req.method === 'GET');
    failedReload.flush({}, { status: 503, statusText: 'Unavailable' });
    component.saveForm();
    http.expectNone(`${root}/7`);
    component.loadData();
    http.expectOne((req) => req.url === root && req.method === 'GET')
      .flush(list([{ ...row, name: 'Server current' }]));
    expect(component.showForm()).toBe(false);
    expect(component.editingItem()).toBeNull();
    expect(component.formName()).toBe('');
    component.openEditForm(component.page()!.items[0]);
    expect(component.formName()).toBe('Server current');
    component.saveForm();
    http.expectOne(`${root}/7`).flush({ code: 200, data: row });
    http.expectOne((req) => req.url === root && req.method === 'GET').flush(list());
    http.verify();
  });

  it('blocks delete and competing create after uncertain deletion until reload clears the old target', async () => {
    const { component, http } = await render();
    component.confirmDelete(row);
    component.doDelete();
    http.expectOne(`${root}/7`).flush({}, { status: 503, statusText: 'Unavailable' });
    component.confirmDelete(row);
    component.doDelete();
    http.expectNone(`${root}/7`);
    component.openCreateForm();
    component.formName.set('Competing');
    component.saveForm();
    http.expectNone((req) => req.url === root && req.method === 'POST');
    component.loadData();
    http.expectOne((req) => req.url === root && req.method === 'GET').flush(list([]));
    expect(component.deleteTarget()).toBeNull();
    expect(component.showForm()).toBe(false);
    expect(component.formName()).toBe('');
    component.openCreateForm();
    component.formName.set('New confirmed action');
    component.saveForm();
    http.expectOne((req) => req.url === root && req.method === 'POST').flush({ code: 200, data: row });
    http.expectOne((req) => req.url === root && req.method === 'GET').flush(list());
    http.verify();
  });

  it('allows correction after a known validation rejection without forcing uncertain-write reload', async () => {
    const { component, http } = await render();
    component.openEditForm(row);
    component.saveForm();
    http.expectOne(`${root}/7`).flush({}, { status: 422, statusText: 'Invalid' });
    expect(component.showForm()).toBe(true);
    component.formName.set('Corrected');
    component.saveForm();
    const corrected = http.expectOne(`${root}/7`);
    expect(corrected.request.body.name).toBe('Corrected');
    corrected.flush({ code: 200, data: row });
    http.expectOne((req) => req.url === root && req.method === 'GET').flush(list());
    http.verify();
  });

  it('offers an accessible library reload action and disables old actions until the current GET succeeds', async () => {
    const { component, fixture, http } = await render();
    component.openEditForm(row);
    component.saveForm();
    http.expectOne(`${root}/7`).error(new ProgressEvent('network'));
    fixture.detectChanges();
    const rootElement: HTMLElement = fixture.nativeElement;
    const warning = rootElement.querySelector('p-message[role="alert"]');
    expect(warning?.textContent).toContain('admin.categories.reloadRequired');
    const reload = warning?.querySelector<HTMLButtonElement>('button');
    expect(reload?.classList.contains('p-button')).toBe(true);
    expect(reload?.disabled).toBe(false);
    const create = Array.from(rootElement.querySelectorAll<HTMLButtonElement>('button'))
      .find((button) => button.textContent?.trim() === 'admin.categories.create');
    expect(create?.disabled).toBe(true);
    const edit = Array.from(rootElement.querySelectorAll<HTMLButtonElement>('button'))
      .find((button) => button.textContent?.trim() === 'admin.common.edit');
    expect(edit?.disabled).toBe(true);
    reload!.click();
    const current = http.expectOne((req) => req.url === root && req.method === 'GET');
    fixture.detectChanges();
    expect(reload?.disabled).toBe(true);
    current.flush({}, { status: 503, statusText: 'Unavailable' });
    fixture.detectChanges();
    expect(reload?.disabled).toBe(false);
    expect(component.reloadRequired()).toBe(true);
    reload!.click();
    http.expectOne((req) => req.url === root && req.method === 'GET').flush(list());
    fixture.detectChanges();
    expect(rootElement.querySelector('p-message[role="alert"]')).toBeNull();
    expect(create?.disabled).toBe(false);
    create!.click();
    expect(component.showForm()).toBe(true);
    expect(component.editingItem()).toBeNull();
    expect(component.formName()).toBe('');
    http.verify();
  });

  it('cancels a pre-outcome GET and does not start another read while a write is pending', async () => {
    const { component, http } = await render();
    component.loadData();
    const earlier = http.expectOne((req) => req.url === root && req.method === 'GET');
    component.openEditForm(row);
    component.saveForm();
    const write = http.expectOne(`${root}/7`);
    component.loadData();
    http.expectNone((req) => req.url === root && req.method === 'GET');
    write.flush({}, { status: 503, statusText: 'Unavailable' });
    expect(earlier.cancelled).toBe(true);
    expect(component.reloadRequired()).toBe(true);
    component.loadData();
    http.expectOne((req) => req.url === root && req.method === 'GET').flush(list());
    expect(component.reloadRequired()).toBe(false);
    http.verify();
  });

  it('opens a labelled library modal with standalone library controls and cancels without a write', async () => {
    const { component, fixture, http } = await render();
    component.openCreateForm();
    fixture.detectChanges();
    await fixture.whenStable();
    const dialog = document.querySelector<HTMLElement>('[role="dialog"]');
    expect(dialog).not.toBeNull();
    expect(dialog?.getAttribute('aria-modal')).toBe('true');
    const labelledBy = dialog!.getAttribute('aria-labelledby');
    expect(labelledBy).toBeTruthy();
    expect(document.getElementById(labelledBy!)?.textContent).toContain('admin.categories.createTitle');
    const name = dialog!.querySelector<HTMLInputElement>('#category-name');
    expect(name?.classList.contains('p-inputtext')).toBe(true);
    expect(dialog!.querySelector('label[for="category-name"]')?.textContent).toContain('admin.common.name');
    expect(name?.closest('.field')).toBeNull();
    expect(dialog!.querySelector('textarea')?.classList.contains('p-textarea')).toBe(true);
    const cancel = Array.from(dialog!.querySelectorAll<HTMLButtonElement>('button'))
      .find((button) => button.textContent?.trim() === 'admin.common.cancel');
    expect(cancel?.classList.contains('p-button')).toBe(true);
    cancel!.click();
    fixture.detectChanges();
    expect(component.showForm()).toBe(false);
    http.expectNone((req) => req.url.startsWith(root));
    http.verify();
  });

  it('submits typed library form values once and retains the editor for a known validation rejection', async () => {
    const { component, fixture, http } = await render();
    component.openEditForm(row);
    fixture.detectChanges();
    await fixture.whenStable();
    const dialog = document.querySelector<HTMLElement>('[role="dialog"]');
    expect(dialog).not.toBeNull();
    const name = dialog!.querySelector<HTMLInputElement>('#category-name')!;
    name.value = 'Typed edit';
    name.dispatchEvent(new Event('input', { bubbles: true }));
    fixture.detectChanges();
    expect(component.formName()).toBe('Typed edit');
    const form = dialog!.querySelector<HTMLFormElement>('form');
    expect(form).not.toBeNull();
    form!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    fixture.detectChanges();
    const write = http.expectOne(`${root}/7`);
    expect(write.request.method).toBe('PUT');
    expect(write.request.body.name).toBe('Typed edit');
    expect(dialog!.querySelector<HTMLButtonElement>('button[type="submit"]')?.disabled).toBe(true);
    form!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    http.expectNone(`${root}/7`);
    write.flush({}, { status: 422, statusText: 'Invalid' });
    fixture.detectChanges();
    expect(component.showForm()).toBe(true);
    expect(component.formName()).toBe('Typed edit');
    expect(dialog!.querySelector<HTMLButtonElement>('button[type="submit"]')?.disabled).toBe(false);
    http.verify();
  });

  it('closes the idle library editor with Escape without sending a write', async () => {
    const { component, fixture, http } = await render();
    component.openEditForm(row);
    fixture.detectChanges();
    await fixture.whenStable();
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
    fixture.detectChanges();
    expect(component.showForm()).toBe(false);
    http.expectNone((req) => req.url.startsWith(root));
    http.verify();
  });

  it('keeps a pending write editor open on Escape and disables all editable controls and Cancel', async () => {
    const { component, fixture, http } = await render();
    component.openEditForm(row);
    fixture.detectChanges();
    await fixture.whenStable();
    component.saveForm();
    const write = http.expectOne(`${root}/7`);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    const dialog = document.querySelector<HTMLElement>('[role="dialog"]')!;
    expect(dialog.querySelector<HTMLInputElement>('#category-name')?.disabled).toBe(true);
    expect(dialog.querySelector<HTMLTextAreaElement>('textarea')?.disabled).toBe(true);
    const cancel = Array.from(dialog.querySelectorAll<HTMLButtonElement>('button'))
      .find((button) => button.textContent?.trim() === 'admin.common.cancel');
    expect(cancel?.disabled).toBe(true);
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
    fixture.detectChanges();
    expect(component.showForm()).toBe(true);
    expect(write.cancelled).toBe(false);
    http.expectNone(`${root}/7`);
    write.flush({}, { status: 422, statusText: 'Invalid' });
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(dialog.querySelector<HTMLInputElement>('#category-name')?.disabled).toBe(false);
    cancel!.click();
    fixture.detectChanges();
    expect(component.showForm()).toBe(false);
    http.verify();
  });

  it('keeps delete confirmation busy and non-cancellable until the server responds', async () => {
    const { component, fixture, http } = await render();
    component.confirmDelete(row);
    fixture.detectChanges();
    const confirmation = fixture.nativeElement.querySelector('app-admin-confirm-dialog') as HTMLElement;
    const buttons = Array.from(confirmation.querySelectorAll<HTMLButtonElement>('button'));
    const cancel = buttons.find((button) => button.textContent?.trim() === 'admin.common.cancel')!;
    const confirm = buttons.find((button) => button.textContent?.trim() === 'admin.common.deletePermanently')!;
    expect(cancel.disabled).toBe(false);
    confirm.click();
    const write = http.expectOne(`${root}/7`);
    expect(write.request.method).toBe('DELETE');
    fixture.detectChanges();
    expect(cancel.disabled).toBe(true);
    expect(confirm.disabled).toBe(true);
    expect(confirm.textContent).toContain('admin.common.processing');
    cancel.click();
    confirm.click();
    confirmation.firstElementChild!.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    fixture.detectChanges();
    expect(component.deleteTarget()?.id).toBe(row.id);
    expect(write.cancelled).toBe(false);
    http.expectNone(`${root}/7`);
    write.flush({}, { status: 503, statusText: 'Unavailable' });
    fixture.detectChanges();
    expect(component.deleteTarget()).toBeNull();
    expect(component.reloadRequired()).toBe(true);
    expect(fixture.nativeElement.querySelector('app-admin-confirm-dialog')).toBeNull();
    component.loadData();
    http.expectOne((req) => req.url === root && req.method === 'GET').flush(list([]));
    http.verify();
  });

  it.each(['create', 'update'] as const)('exposes only server-supported category fields for %s and sends the exact supported payload', async (action) => {
    const { component, fixture, http } = await render();
    if (action === 'create') component.openCreateForm();
    else component.openEditForm(row);
    fixture.detectChanges();
    await fixture.whenStable();
    const dialog = document.querySelector<HTMLElement>('[role="dialog"]')!;
    expect(dialog.querySelector('#category-thumbnail')).toBeNull();
    expect(dialog.textContent).not.toContain('admin.common.thumbnailUrl');
    const name = dialog.querySelector<HTMLInputElement>('#category-name')!;
    name.value = 'Supported name';
    name.dispatchEvent(new Event('input', { bubbles: true }));
    const description = dialog.querySelector<HTMLTextAreaElement>('#category-description')!;
    description.value = 'Supported description';
    description.dispatchEvent(new Event('input', { bubbles: true }));
    fixture.detectChanges();
    expect(component.formName()).toBe('Supported name');
    expect(component.formDescription()).toBe('Supported description');
    dialog.querySelector<HTMLFormElement>('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    const write = http.expectOne((req) => req.url === (action === 'create' ? root : `${root}/7`) && req.method === (action === 'create' ? 'POST' : 'PUT'));
    expect(write.request.body).toEqual({ name: 'Supported name', description: 'Supported description' });
    expect(Object.keys(write.request.body).sort()).toEqual(['description', 'name']);
    write.flush({ code: 200, data: { ...row, name: 'Server accepted' } });
    http.expectOne((req) => req.url === root && req.method === 'GET').flush(list([{ ...row, name: 'Server accepted' }]));
    expect(component.page()?.items[0]?.name).toBe('Server accepted');
    http.verify();
  });

  it('blocks a stale write synchronously after auth revision changes before effects run', async () => {
    const { component, http, authRevision } = await render();
    component.openEditForm(row);
    authRevision.update((revision) => revision + 1);
    component.saveForm();
    http.expectNone(`${root}/7`);
    http.verify();
  });
});
