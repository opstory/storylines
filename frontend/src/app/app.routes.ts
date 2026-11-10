// filepath: src/app/app.routes.ts
import { Routes } from '@angular/router';
import { AuthGuard } from './guards/auth.guard';
import { AdminGuard } from './guards/admin.guard';
import { AppComponent } from './views/home.component';
import { WorkspacesComponent } from './views/app/workspaces/workspaces.component';
import { WorkspaceComponent } from './views/app/workspace/workspace.component';
import { SettingsComponent } from './views/app/settings/settings.component';
import { LoginErrorComponent } from './views/login-error.component';
import { NotFoundComponent } from './views/not-found.component';
import { EDITION } from '@edition';

export const routes: Routes = [
  {
    path: 'login-error',
    component: LoginErrorComponent,
  },
  {
    path: 'not-found',
    component: NotFoundComponent,
  },
  {
    path: '',
    component: AppComponent,
    children: [
      { path: '', component: WorkspacesComponent },
      { path: 'workspaces/:workspaceId', component: WorkspaceComponent },
      {
        path: 'workspaces/:workspaceId/cards/:cardId',
        component: WorkspaceComponent,
      },
      { path: 'settings', component: SettingsComponent },
      ...EDITION.routes,
    ],
  },
  {
    path: '**',
    component: NotFoundComponent,
  },
];

routes.forEach(route => {
  // Don't apply AuthGuard to login-error and not-found routes
  if (route.path !== 'login-error' && route.path !== 'not-found' && route.path !== '**') {
    route.canActivate = [AuthGuard];
  }
});
