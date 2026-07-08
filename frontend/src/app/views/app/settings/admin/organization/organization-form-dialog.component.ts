import { Component, Inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormBuilder, FormGroup, Validators, ReactiveFormsModule } from '@angular/forms';
import { MatDialogModule, MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatButtonModule } from '@angular/material/button';
import { TranslatePipe } from '@ngx-translate/core';

export interface OrganizationFormData {
  organization?: {
    _id: string;
    name: string;
  } | null;
  isEdit: boolean;
}

@Component({
  selector: 'app-organization-form-dialog',
  standalone: true,
  imports: [
    CommonModule,
    ReactiveFormsModule,
    MatDialogModule,
    MatFormFieldModule,
    MatInputModule,
    MatButtonModule,
    TranslatePipe,
  ],
  template: `
    <h2 mat-dialog-title>
      {{
        (data.isEdit ? 'adminOrganizations.form.editTitle' : 'adminOrganizations.form.createTitle')
          | translate
      }}
    </h2>

    <mat-dialog-content>
      <form [formGroup]="form" (keydown.enter)="onSave()">
        <mat-form-field appearance="outline" class="full-width">
          <mat-label>{{ 'adminOrganizations.form.nameLabel' | translate }}</mat-label>
          <input matInput formControlName="name" />
          <mat-error *ngIf="form.get('name')?.hasError('required')">
            {{ 'adminOrganizations.form.nameRequired' | translate }}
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
  `,
})
export class OrganizationFormDialogComponent {
  form: FormGroup;

  constructor(
    private fb: FormBuilder,
    public dialogRef: MatDialogRef<OrganizationFormDialogComponent>,
    @Inject(MAT_DIALOG_DATA) public data: OrganizationFormData
  ) {
    this.form = this.fb.group({
      name: ['', Validators.required],
    });
  }

  ngOnInit() {
    if (this.data.isEdit && this.data.organization) {
      this.form.patchValue({
        name: this.data.organization.name,
      });
    }
  }

  onSave() {
    if (this.form.valid) {
      this.dialogRef.close(this.form.value);
    }
  }

  onCancel() {
    this.dialogRef.close();
  }
}
