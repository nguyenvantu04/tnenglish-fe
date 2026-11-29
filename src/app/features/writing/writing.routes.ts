import { Routes } from '@angular/router';
import type { WritingWorkspacePage } from './pages/writing-workspace';
export const WRITING_ROUTES: Routes = [{
 path: '', loadComponent: () => import('./writing-layout').then(m => m.WritingLayout),
 children: [
  { path: '', loadComponent: () => import('./pages/writing-library').then(m => m.WritingLibrary), data: { titleKey: 'writing.title' } },
  { path: 'lessons/:lessonId', loadComponent: () => import('./pages/writing-workspace').then(m => m.WritingWorkspacePage), canDeactivate: [(c: WritingWorkspacePage) => c.canLeave()], data: { titleKey: 'writing.title' } },
  { path: 'work/:workId', loadComponent: () => import('./pages/writing-workspace').then(m => m.WritingWorkspacePage), canDeactivate: [(c: WritingWorkspacePage) => c.canLeave()], data: { titleKey: 'writing.title' } },
 ],
}];
