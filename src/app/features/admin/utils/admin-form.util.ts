import { AbstractControl, ValidationErrors, ValidatorFn } from '@angular/forms';

export const ADMIN_INPUT_CLASS = 'w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-[var(--color-brand-500)] focus:ring-2 focus:ring-[var(--color-brand-500)]/15 disabled:bg-slate-50';
export const ADMIN_TEXTAREA_CLASS = 'w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-[var(--color-brand-500)] focus:ring-2 focus:ring-[var(--color-brand-500)]/15 disabled:bg-slate-50';
export const ADMIN_LABEL_CLASS = 'block text-sm font-medium text-slate-700';
export const ADMIN_FIELD_ERROR_CLASS = 'mt-1 block text-xs text-rose-600';

export function adminFieldInvalid(control: AbstractControl): boolean {
  return control.invalid && (control.dirty || control.touched);
}

export const nonBlankValidator: ValidatorFn = (control: AbstractControl): ValidationErrors | null => {
  const v = (control.value || '').toString().trim();
  return v.length > 0 ? null : { nonBlank: true };
};

export function trimOrNull(v: string | null | undefined): string | null {
  const t = (v || '').toString().trim();
  return t.length > 0 ? t : null;
}