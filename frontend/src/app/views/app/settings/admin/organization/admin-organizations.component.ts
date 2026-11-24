import { Component, Injector, OnInit, Signal, inject, runInInjectionContext } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { CommonModule } from '@angular/common';
import { FormBuilder, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatExpansionModule } from '@angular/material/expansion';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { MatSelectModule } from '@angular/material/select';
import { MatTableModule } from '@angular/material/table';
import { MatTooltipModule } from '@angular/material/tooltip';
import { MatBadgeModule } from '@angular/material/badge';
import { MatSnackBar } from '@angular/material/snack-bar';
import { MatDialog } from '@angular/material/dialog';
import { ActivatedRoute } from '@angular/router';
import { EDITION } from '@edition';
import { AdminWorkspaceAction } from '../../../../../edition/edition.model';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import {
  AdminService,
  Organization,
  WorkspaceAdmin,
  WorkspaceCreation,
  WorkspaceUpdate,
} from '../../../../../services/admin.service';
import { WorkspaceFormDialogComponent, WorkspaceFormData } from './workspace-form-dialog.component';
import { MoveWorkspaceDialogComponent } from './move-workspace-dialog.component';
import {
  OrganizationFormDialogComponent,
  OrganizationFormData,
} from './organization-form-dialog.component';
import {
  ConfirmDialogComponent,
  ConfirmDialogData,
} from '../../../../../shared/components/confirm-dialog/confirm-dialog.component';

@Component({
  selector: 'app-admin-organizations',
  standalone: true,
  imports: [
    CommonModule,
    MatTableModule,
    MatButtonModule,
    MatIconModule,
    MatCardModule,
    MatFormFieldModule,
    MatInputModule,
    MatSelectModule,
    ReactiveFormsModule,
    MatProgressSpinnerModule,
    MatExpansionModule,
    MatTooltipModule,
    MatBadgeModule,
    MoveWorkspaceDialogComponent,
    TranslatePipe,
  ],
  template: `
    <div class="admin-organizations-section">
      <!-- Organization Form -->
      <h2 class="section-title">
        Organizations
        <button mat-raised-button color="primary" (click)="showCreateOrganizationForm()">
          <mat-icon>add</mat-icon>
          New organization
        </button>
      </h2>

      <!-- Organizations List -->
      <div *ngIf="loadingOrganizations || loadingWorkspaces" class="loading">
        <mat-spinner diameter="40"></mat-spinner>
        <p *ngIf="loadingOrganizations">Loading organizations...</p>
        <p *ngIf="loadingWorkspaces">Loading workspaces...</p>
      </div>

      <mat-accordion
        *ngIf="!loadingOrganizations && !loadingWorkspaces && organizations.length > 0"
        class="org-accordion"
      >
        <mat-expansion-panel
          *ngFor="let org of organizations"
          [expanded]="organizationIdToExpand === org._id"
        >
          <mat-expansion-panel-header>
            <mat-panel-title>
              {{ org.name }}
            </mat-panel-title>
            <mat-panel-description>
              {{ getWorkspacesForOrganization(org._id).length }} workspaces
            </mat-panel-description>
            <div class="org-actions" (click)="$event.stopPropagation()">
              <button
                mat-icon-button
                (click)="showCreateWorkspaceForm(org._id)"
                matTooltip="New workspace"
              >
                <mat-icon>add</mat-icon>
              </button>
              <button mat-icon-button (click)="showEditOrganizationForm(org)" matTooltip="Edit">
                <mat-icon>edit</mat-icon>
              </button>
              <button
                mat-icon-button
                (click)="deleteOrganization(org)"
                matTooltip="Delete"
                color="warn"
              >
                <mat-icon>delete</mat-icon>
              </button>
            </div>
          </mat-expansion-panel-header>

          <div class="workspace-table-container">
            <table *ngIf="getWorkspacesForOrganization(org._id).length > 0" class="data-table">
              <thead>
                <tr>
                  <th>Name</th>
                  <th>Cards</th>
                  <th>Storylines</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                <tr *ngFor="let workspace of getWorkspacesForOrganization(org._id)">
                  <td>
                    <mat-icon class="workspace-icon">workspaces</mat-icon>
                    {{ workspace.name }}
                  </td>
                  <td>{{ workspace.nb_cards }}</td>
                  <td>{{ workspace.nb_storylines }}</td>
                  <td>
                    <button
                      mat-icon-button
                      (click)="showEditWorkspaceForm(workspace)"
                      matTooltip="Rename"
                    >
                      <mat-icon>edit</mat-icon>
                    </button>
                    <button
                      mat-icon-button
                      (click)="showMoveWorkspaceDialog(workspace)"
                      [disabled]="organizations.length < 2"
                      [matTooltip]="'adminOrganizations.moveWorkspace.tooltip' | translate"
                    >
                      <mat-icon>drive_file_move</mat-icon>
                    </button>
                    @for (action of editionWorkspaceActions; track action.id) {
                      <button
                        mat-icon-button
                        (click)="runEditionAction(action, workspace)"
                        [matTooltip]="action.labelKey | translate"
                        [matBadge]="editionBadge(action, workspace)"
                        [matBadgeHidden]="!editionBadge(action, workspace)"
                        matBadgeSize="small"
                        matBadgeColor="primary"
                      >
                        <mat-icon>{{ action.icon }}</mat-icon>
                      </button>
                    }
                    <button
                      mat-icon-button
                      (click)="deleteWorkspace(workspace)"
                      matTooltip="Delete"
                      color="warn"
                    >
                      <mat-icon>delete</mat-icon>
                    </button>
                  </td>
                </tr>
              </tbody>
            </table>

            <div *ngIf="getWorkspacesForOrganization(org._id).length === 0" class="no-workspaces">
              No workspace for this organization
            </div>
          </div>
        </mat-expansion-panel>
      </mat-accordion>

      <div *ngIf="!loadingOrganizations && organizations.length === 0" class="no-data">
        No organization found
      </div>

      @if (movingWorkspace) {
        <app-move-workspace-dialog
          [workspace]="movingWorkspace"
          [organizations]="organizations"
          (confirm)="moveWorkspace(movingWorkspace, $event)"
          (cancel)="movingWorkspace = null"
        ></app-move-workspace-dialog>
      }
    </div>
  `,
  styles: [
    `
      .admin-organizations-section {
        display: flex;
        flex-direction: column;
        gap: 24px;

        .section-title {
          display: flex;
          align-items: center;
          justify-content: space-between;
          font-weight: 500;
          margin: 0;
          margin-bottom: 16px;

          button {
            display: flex;
            align-items: center;
            gap: 8px;
            margin-left: auto;
          }
        }

        .form-card {
          margin-bottom: 0;

          mat-card-header {
            margin-bottom: 16px;

            mat-card-title {
              font-size: 18px;
            }
          }

          form {
            display: flex;
            flex-direction: column;
            gap: 16px;

            mat-form-field {
              width: 100%;
            }
          }

          .form-actions {
            display: flex;
            gap: 12px;
            justify-content: flex-end;
          }
        }

        .loading {
          display: flex;
          flex-direction: column;
          align-items: center;
          justify-content: center;
          padding: 40px;
          color: var(--mat-sys-on-surface-variant);
          gap: 16px;

          p {
            margin: 0;
          }
        }

        .no-data {
          text-align: center;
          padding: 40px;
          color: var(--mat-sys-on-surface-variant);
          font-style: italic;
        }

        .org-accordion {
          padding: 2px;
          mat-expansion-panel {
            mat-expansion-panel-header {
              .org-actions {
                display: flex;
                gap: 8px;
              }
            }

            .workspace-table-container {
              padding: 16px 0;

              .data-table {
                width: 100%;

                th {
                  background-color: var(--mat-sys-surface);
                  border-bottom: 1px solid var(--mat-sys-outline-variant);
                  font-weight: 600;
                  text-align: left;
                }

                td {
                  padding: 12px 16px;
                  border-bottom: 1px solid var(--mat-sys-outline-variant);
                }

                .workspace-icon {
                  margin-right: 8px;
                  vertical-align: middle;
                }
              }

              .no-workspaces {
                text-align: center;
                padding: 24px;
                color: var(--mat-sys-on-surface-variant);
                font-style: italic;
              }
            }
          }
        }
      }
    `,
  ],
})
export class AdminOrganizationsComponent implements OnInit {
  private adminService = inject(AdminService);
  private snackBar = inject(MatSnackBar);
  private fb = inject(FormBuilder);
  private dialog = inject(MatDialog);
  private route = inject(ActivatedRoute);
  private translate = inject(TranslateService);
  private injector = inject(Injector);

  // Buttons the edition adds to each workspace row
  readonly editionWorkspaceActions = EDITION.adminWorkspaceActions ?? [];
  // Their numbers, by action id then workspace id (field initializers run in an injection context)
  private readonly editionBadges: Record<string, Signal<Readonly<Record<string, number>>>> =
    Object.fromEntries(
      this.editionWorkspaceActions
        .filter(action => action.badges)
        .map(action => [action.id, toSignal(action.badges!(), { initialValue: {} })])
    );

  organizations: Organization[] = [];
  editingOrganization: Organization | null = null;
  loadingOrganizations = false;
  workspacesByOrganization: Map<string, WorkspaceAdmin[]> = new Map();
  organizationIdToExpand: string | null = null;
  loadingWorkspaces = false;
  movingWorkspace: WorkspaceAdmin | null = null;

  constructor() {}

  ngOnInit() {
    // Expand the organization targeted by the caller (e.g. the edit shortcut
    // on the workspaces page).
    this.organizationIdToExpand = this.route.snapshot.queryParams['organizationId'] || null;
    this.loadOrganizations();
    this.loadWorkspaces();
  }

  loadOrganizations() {
    this.loadingOrganizations = true;
    this.adminService.getAllOrganizations().subscribe({
      next: (orgs: Organization[]) => {
        this.organizations = orgs;
        this.loadingOrganizations = false;
      },
      error: (error: any) => {
        console.error('Error loading organizations', error);
        this.loadingOrganizations = false;
      },
    });
  }

  loadWorkspaces() {
    this.loadingWorkspaces = true;
    this.adminService.getAllWorkspaces().subscribe({
      next: (workspaces: any[]) => {
        this.workspacesByOrganization.clear();
        workspaces.forEach((ws: any) => {
          const orgId = ws.organization_id || 'no-org';
          if (!this.workspacesByOrganization.has(orgId)) {
            this.workspacesByOrganization.set(orgId, []);
          }
          this.workspacesByOrganization.get(orgId)!.push(ws);
        });
        this.loadingWorkspaces = false;
      },
      error: (error: any) => {
        console.error('Error loading workspaces', error);
        this.loadingWorkspaces = false;
      },
    });
  }

  showCreateOrganizationForm() {
    const dialogData: OrganizationFormData = {
      organization: null,
      isEdit: false,
    };

    const dialogRef = this.dialog.open(OrganizationFormDialogComponent, {
      width: '400px',
      data: dialogData,
    });

    dialogRef.afterClosed().subscribe(result => {
      if (result) {
        this.adminService.createOrganization(result.name).subscribe({
          next: (organization: Organization) => {
            this.snackBar.open('Organization created', 'Close', { duration: 3000 });
            // A new organization is created with a default workspace, so the
            // workspace list has to be refreshed too - otherwise the new
            // organization shows "0 workspaces" until the page is reloaded, and
            // deleting it fails on the workspace nobody can see.
            this.organizationIdToExpand = organization?._id ?? null;
            this.loadOrganizations();
            this.loadWorkspaces();
          },
          error: (error: any) => {
            console.error('Error during creation', error);
            const errorMessage = error.error?.detail || 'Creation failed';
            this.snackBar.open(errorMessage, 'Close', { duration: 3000 });
          },
        });
      }
    });
  }

  showEditOrganizationForm(organization: Organization) {
    const dialogData: OrganizationFormData = {
      organization: organization,
      isEdit: true,
    };

    const dialogRef = this.dialog.open(OrganizationFormDialogComponent, {
      width: '400px',
      data: dialogData,
    });

    dialogRef.afterClosed().subscribe(result => {
      if (result) {
        this.adminService.updateOrganization(organization._id, result.name).subscribe({
          next: () => {
            this.snackBar.open('Organization updated', 'Close', { duration: 3000 });
            this.loadOrganizations();
          },
          error: (error: any) => {
            console.error('Error during update', error);
            const errorMessage = error.error?.detail || 'Update failed';
            this.snackBar.open(errorMessage, 'Close', { duration: 3000 });
          },
        });
      }
    });
  }

  hideOrganizationForm() {
    // No longer needed - dialog handles closing
  }

  saveOrganization() {
    // No longer needed - dialog handles submission
  }

  deleteOrganization(organization: Organization) {
    // The server refuses to delete an organization that still has workspaces,
    // so say so up front instead of asking for a confirmation that would fail.
    const workspaceCount = this.getWorkspacesForOrganization(organization._id).length;
    if (workspaceCount > 0) {
      this.snackBar.open(
        this.translate.instant('adminOrganizations.deleteOrganizationNotEmpty', {
          name: organization.name,
          count: workspaceCount,
        }),
        this.translate.instant('common.close'),
        { duration: 5000 }
      );
      return;
    }

    this.confirmDeletion(
      this.translate.instant('adminOrganizations.deleteOrganizationTitle'),
      this.translate.instant('adminOrganizations.deleteOrganizationMessage', {
        name: organization.name,
      }),
      () =>
        this.adminService.deleteOrganization(organization._id).subscribe({
          next: () => {
            this.snackBar.open('Organization deleted', 'Close', { duration: 3000 });
            this.loadOrganizations();
            this.loadWorkspaces();
          },
          error: error => {
            console.error('Error during deletion', error);
            const errorMessage = error.error?.detail || 'Deletion failed';
            this.snackBar.open(errorMessage, 'Close', { duration: 3000 });
          },
        })
    );
  }

  getWorkspacesForOrganization(orgId: string): WorkspaceAdmin[] {
    return this.workspacesByOrganization.get(orgId) || [];
  }

  deleteWorkspace(workspace: WorkspaceAdmin) {
    this.confirmDeletion(
      this.translate.instant('adminOrganizations.deleteWorkspaceTitle'),
      this.translate.instant('adminOrganizations.deleteWorkspaceMessage', {
        name: workspace.name,
        cards: workspace.nb_cards,
        storylines: workspace.nb_storylines,
      }),
      () =>
        this.adminService.deleteWorkspace(workspace._id).subscribe({
          next: () => {
            this.snackBar.open('Workspace deleted', 'Close', { duration: 3000 });
            this.loadWorkspaces();
          },
          error: error => {
            console.error('Error during deletion', error);
            const errorMessage = error.error?.detail || 'Deletion failed';
            this.snackBar.open(errorMessage, 'Close', { duration: 3000 });
          },
        })
    );
  }

  private confirmDeletion(title: string, message: string, onConfirm: () => void) {
    const data: ConfirmDialogData = {
      title,
      message,
      confirmButtonText: this.translate.instant('common.delete'),
      cancelButtonText: this.translate.instant('common.cancel'),
    };

    this.dialog
      .open(ConfirmDialogComponent, { width: '400px', data })
      .afterClosed()
      .subscribe(confirmed => {
        if (confirmed) onConfirm();
      });
  }

  showCreateWorkspaceForm(organizationId: string) {
    const organization = this.organizations.find(org => org._id === organizationId);

    const dialogData: WorkspaceFormData = {
      workspace: null,
      organizations: this.organizations,
      isEdit: false,
      organizationId: organizationId,
      organizationName: organization?.name,
    };

    const dialogRef = this.dialog.open(WorkspaceFormDialogComponent, {
      width: '500px',
      data: dialogData,
    });

    dialogRef.afterClosed().subscribe(result => {
      if (result) {
        this.createWorkspace(result);
      }
    });
  }

  private createWorkspace(formData: any) {
    const createData: WorkspaceCreation = {
      name: formData.name,
      organization_id: formData.organization_id,
    };

    this.adminService.createWorkspace(createData).subscribe({
      next: () => {
        this.snackBar.open('Workspace created successfully', 'Close', {
          duration: 3000,
        });
        this.organizationIdToExpand = formData.organization_id;
        this.loadWorkspaces();
        this.loadOrganizations();
      },
      error: error => {
        console.error('Error creating workspace:', error);
        const errorMessage = error.error?.detail || 'Error creating workspace';
        this.snackBar.open(errorMessage, 'Close', {
          duration: 3000,
        });
      },
    });
  }

  showEditWorkspaceForm(workspace: WorkspaceAdmin) {
    const dialogData: WorkspaceFormData = {
      workspace: workspace,
      organizations: this.organizations,
      isEdit: true,
    };

    const dialogRef = this.dialog.open(WorkspaceFormDialogComponent, {
      width: '500px',
      data: dialogData,
    });

    dialogRef.afterClosed().subscribe(result => {
      if (result) {
        this.updateWorkspace(workspace._id, result);
      }
    });
  }

  private updateWorkspace(workspaceId: string, formData: any) {
    const updateData: WorkspaceUpdate = {
      name: formData.name,
    };

    this.adminService.updateWorkspace(workspaceId, updateData).subscribe({
      next: () => {
        this.snackBar.open('Workspace updated successfully', 'Close', {
          duration: 3000,
        });
        this.organizationIdToExpand = formData.organization_id;
        this.loadWorkspaces();
        this.loadOrganizations();
      },
      error: error => {
        console.error('Error updating workspace:', error);
        const errorMessage = error.error?.detail || 'Error updating workspace';
        this.snackBar.open(errorMessage, 'Close', {
          duration: 3000,
        });
      },
    });
  }

  showMoveWorkspaceDialog(workspace: WorkspaceAdmin) {
    // Force-destroy any stale instance first: the DS modal has no output for
    // closes it triggers itself (Escape, click outside), so movingWorkspace
    // can be left non-null after such a close, otherwise blocking reopening.
    this.movingWorkspace = null;
    setTimeout(() => (this.movingWorkspace = workspace));
  }

  editionBadge(action: AdminWorkspaceAction, workspace: WorkspaceAdmin): number {
    return this.editionBadges[action.id]?.()[workspace._id] ?? 0;
  }

  runEditionAction(action: AdminWorkspaceAction, workspace: WorkspaceAdmin) {
    runInInjectionContext(this.injector, () => action.run(workspace));
  }

  moveWorkspace(workspace: WorkspaceAdmin, targetOrganizationId: string) {
    this.movingWorkspace = null;
    const targetOrganization = this.organizations.find(org => org._id === targetOrganizationId);

    this.adminService
      .updateWorkspace(workspace._id, { organization_id: targetOrganizationId })
      .subscribe({
        next: () => {
          this.snackBar.open(
            this.translate.instant('adminOrganizations.moveWorkspace.success', {
              name: workspace.name,
              organization: targetOrganization?.name ?? '',
            }),
            this.translate.instant('common.close'),
            { duration: 3000 }
          );
          this.organizationIdToExpand = targetOrganizationId;
          this.loadWorkspaces();
        },
        error: error => {
          console.error('Error moving workspace:', error);
          const errorMessage =
            error.error?.detail || this.translate.instant('adminOrganizations.moveWorkspace.error');
          this.snackBar.open(errorMessage, this.translate.instant('common.close'), {
            duration: 3000,
          });
        },
      });
  }
}
