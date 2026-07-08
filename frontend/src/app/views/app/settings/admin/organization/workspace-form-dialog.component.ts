import { Component, Inject, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormBuilder, FormGroup, Validators, ReactiveFormsModule } from '@angular/forms';
import { MatDialogModule, MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { TranslatePipe } from '@ngx-translate/core';
import { Organization } from '../../../../../services/admin.service';

export interface WorkspaceFormData {
  workspace?: {
    _id: string;
    name: string;
    organization_id: string;
    organization_name: string;
    nb_cards: number;
    nb_storylines: number;
  } | null;
  organizations: Organization[];
  isEdit: boolean;
  organizationId?: string;
  organizationName?: string;
}

@Component({
  selector: 'app-workspace-form-dialog',
  standalone: true,
  imports: [
    CommonModule,
    ReactiveFormsModule,
    MatDialogModule,
    MatFormFieldModule,
    MatInputModule,
    MatSelectModule,
    MatButtonModule,
    MatCardModule,
    TranslatePipe,
  ],
  template: `
    <h2 mat-dialog-title>
      {{
        (data.isEdit
          ? 'adminOrganizations.workspaceForm.editTitle'
          : 'adminOrganizations.workspaceForm.createTitle'
        ) | translate
      }}
    </h2>

    <mat-dialog-content>
      <form [formGroup]="form" (keydown.enter)="onSave()">
        <mat-form-field appearance="outline" class="full-width">
          <mat-label>{{ 'adminOrganizations.workspaceForm.nameLabel' | translate }}</mat-label>
          <input matInput formControlName="name" />
          <mat-error *ngIf="form.get('name')?.hasError('required')">
            {{ 'adminOrganizations.workspaceForm.nameRequired' | translate }}
          </mat-error>
        </mat-form-field>

        <!-- For creation: display organization name as text -->
        <div *ngIf="!data.isEdit && data.organizationName" class="organization-display">
          <label>{{ 'adminOrganizations.workspaceForm.organizationLabel' | translate }}</label>
          <div class="organization-value">{{ data.organizationName }}</div>
        </div>

        <!-- For edit: allow changing organization -->
        <mat-form-field *ngIf="data.isEdit" appearance="outline" class="full-width">
          <mat-label>{{
            'adminOrganizations.workspaceForm.organizationLabel' | translate
          }}</mat-label>
          <mat-select formControlName="organization_id">
            <mat-option [value]="''">{{
              'adminOrganizations.workspaceForm.selectOrganization' | translate
            }}</mat-option>
            <mat-option *ngFor="let org of data.organizations" [value]="org._id">
              {{ org.name }}
            </mat-option>
          </mat-select>
          <mat-error *ngIf="form.get('organization_id')?.hasError('required')">
            {{ 'adminOrganizations.workspaceForm.organizationRequired' | translate }}
          </mat-error>
        </mat-form-field>
      </form>
    </mat-dialog-content>

    <mat-dialog-actions align="end">
      <button mat-button (click)="onCancel()">{{ 'common.cancel' | translate }}</button>
      <button mat-raised-button color="primary" (click)="onSave()" [disabled]="form.invalid">
        {{ (data.isEdit ? 'adminOrganizations.form.save' : 'common.create') | translate }}
      </button>
    </mat-dialog-actions>
  `,
  styles: `
    .full-width {
      width: 100%;
      padding-top: 8px;
      padding-bottom: 18px;
    }

    .organization-display {
      display: flex;
      flex-direction: column;
      gap: 8px;

      label {
        font-size: 12px;
        font-weight: 500;
        text-transform: uppercase;
      }
    }

    .organization-value {
      padding: 12px;
      background-color: var(--mat-sys-surface-container);
      border-radius: 4px;
      font-size: 14px;
    }
  `,
})
export class WorkspaceFormDialogComponent implements OnInit {
  form: FormGroup;

  constructor(
    private fb: FormBuilder,
    public dialogRef: MatDialogRef<WorkspaceFormDialogComponent>,
    @Inject(MAT_DIALOG_DATA) public data: WorkspaceFormData
  ) {
    // For creation: only name field
    // For edit: name and organization_id fields
    if (data.isEdit) {
      this.form = this.fb.group({
        name: ['', Validators.required],
        organization_id: ['', Validators.required],
      });
    } else {
      this.form = this.fb.group({
        name: ['', Validators.required],
      });
    }
  }

  ngOnInit() {
    if (this.data.isEdit && this.data.workspace) {
      this.form.patchValue({
        name: this.data.workspace.name,
        organization_id: this.data.workspace.organization_id,
      });
    }
  }

  onSave() {
    if (this.form.valid) {
      const formValue = this.form.value;
      // For creation, add the organizationId from the data
      if (!this.data.isEdit) formValue.organization_id = this.data.organizationId;

      this.dialogRef.close(formValue);
    }
  }

  onCancel() {
    this.dialogRef.close();
  }
}
