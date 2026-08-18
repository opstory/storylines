import { Component, Inject, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { MatDialogRef, MAT_DIALOG_DATA } from '@angular/material/dialog';
import { SharedMaterialModule } from '../../shared/shared-material.module';
import { OrganizationStoreService } from '../../services/organization-store.service';
import { ApiService } from '../../services/api.service';
import { Organization, Workspace } from '../../models/organizations';

export interface CopyToWorkspaceDialogData {
  cardCount: number;
}

export interface CopyToWorkspaceDialogResult {
  organizationId: string;
  workspaceId: string;
}

@Component({
  selector: 'app-copy-to-workspace-dialog',
  standalone: true,
  imports: [CommonModule, SharedMaterialModule],
  template: `
    <h2 mat-dialog-title>
      {{
        (data.cardCount === 1
          ? 'copyToWorkspaceDialog.titleSingular'
          : 'copyToWorkspaceDialog.titlePlural'
        ) | translate: { count: data.cardCount }
      }}
    </h2>

    <mat-dialog-content>
      <div class="section">
        <label class="section-label">{{
          'copyToWorkspaceDialog.selectOrganization' | translate
        }}</label>
        <mat-selection-list [multiple]="false" class="option-list">
          <mat-list-option
            *ngFor="let organization of organizations"
            [selected]="organization._id === selectedOrganizationId"
            (click)="selectOrganization(organization._id)"
          >
            {{ organization.name }}
          </mat-list-option>
        </mat-selection-list>
      </div>

      <div class="section">
        <label class="section-label">{{
          'copyToWorkspaceDialog.selectWorkspace' | translate
        }}</label>

        <div class="loading-row" *ngIf="loadingWorkspaces">
          <mat-spinner diameter="20"></mat-spinner>
        </div>

        <mat-selection-list
          *ngIf="!loadingWorkspaces"
          [multiple]="false"
          class="option-list"
        >
          <mat-list-option
            *ngFor="let workspace of workspaces"
            [selected]="workspace._id === selectedWorkspaceId"
            (click)="selectedWorkspaceId = workspace._id"
          >
            {{ workspace.name }}
          </mat-list-option>
        </mat-selection-list>

        <div class="empty-message" *ngIf="!loadingWorkspaces && workspaces.length === 0">
          {{ 'copyToWorkspaceDialog.noWorkspaces' | translate }}
        </div>
      </div>
    </mat-dialog-content>

    <mat-dialog-actions align="end">
      <button mat-button (click)="onCancel()">{{ 'common.cancel' | translate }}</button>
      <button
        mat-raised-button
        color="primary"
        [disabled]="!selectedOrganizationId || !selectedWorkspaceId"
        (click)="onCopy()"
      >
        {{ 'copyToWorkspaceDialog.copyAction' | translate }}
      </button>
    </mat-dialog-actions>
  `,
  styles: [
    `
      .mat-mdc-dialog-content {
        min-width: 360px;
        height: 400px;
      }
      .section {
        margin-bottom: 16px;
      }
      .section-label {
        display: block;
        font-size: 12px;
        color: var(--mat-sys-on-surface-variant);
        margin-bottom: 4px;
      }
      .option-list {
        max-height: 180px;
        overflow-y: auto;
        border: 1px solid var(--mat-sys-outline-variant);
        border-radius: 4px;
      }
      .loading-row {
        display: flex;
        justify-content: center;
        padding: 16px;
      }
      .empty-message {
        padding: 12px;
        font-size: 0.9em;
        color: var(--mat-sys-on-surface-variant);
      }
    `,
  ],
})
export class CopyToWorkspaceDialogComponent implements OnInit {
  organizations: Organization[] = [];
  workspaces: Workspace[] = [];
  selectedOrganizationId: string | null = null;
  selectedWorkspaceId: string | null = null;
  loadingWorkspaces = false;

  constructor(
    public dialogRef: MatDialogRef<CopyToWorkspaceDialogComponent>,
    @Inject(MAT_DIALOG_DATA) public data: CopyToWorkspaceDialogData,
    private organizationStore: OrganizationStoreService,
    private apiService: ApiService
  ) {}

  async ngOnInit(): Promise<void> {
    this.organizationStore.getUserOrganizations().then(organizations => {
      this.organizations = organizations;
    });

    const currentOrganizationId = await this.organizationStore.getUserOrganizationId();
    if (currentOrganizationId) this.selectOrganization(currentOrganizationId);
  }

  selectOrganization(organizationId: string): void {
    if (this.selectedOrganizationId === organizationId) return;

    this.selectedOrganizationId = organizationId;
    this.selectedWorkspaceId = null;
    this.loadWorkspaces(organizationId);
  }

  private loadWorkspaces(organizationId: string): void {
    this.loadingWorkspaces = true;
    this.workspaces = [];

    this.apiService.getWorkspaces(organizationId).subscribe({
      next: workspaces => {
        this.workspaces = workspaces;
        this.loadingWorkspaces = false;
      },
      error: error => {
        console.error('Error fetching workspaces:', error);
        this.loadingWorkspaces = false;
      },
    });
  }

  onCancel(): void {
    this.dialogRef.close();
  }

  onCopy(): void {
    if (!this.selectedOrganizationId || !this.selectedWorkspaceId) return;

    const result: CopyToWorkspaceDialogResult = {
      organizationId: this.selectedOrganizationId,
      workspaceId: this.selectedWorkspaceId,
    };
    this.dialogRef.close(result);
  }
}
