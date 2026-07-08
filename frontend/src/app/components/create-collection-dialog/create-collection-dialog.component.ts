import { Component, Inject } from '@angular/core';
import { MatDialogRef, MAT_DIALOG_DATA } from '@angular/material/dialog';
import { FormControl, Validators, ReactiveFormsModule } from '@angular/forms';
import { CommonModule } from '@angular/common';
import { SharedMaterialModule } from '../../shared/shared-material.module';

@Component({
  selector: 'app-create-collection-dialog',
  imports: [CommonModule, SharedMaterialModule, ReactiveFormsModule],
  template: `
    <h2 mat-dialog-title>{{ 'collectionDialogs.createTitle' | translate }}</h2>
    <mat-dialog-content>
      <mat-form-field class="full-width">
        <mat-label>{{ 'collectionDialogs.nameLabel' | translate }}</mat-label>
        <input
          matInput
          [formControl]="collectionNameControl"
          [placeholder]="'collectionDialogs.createPlaceholder' | translate"
          (keydown.enter)="onConfirm()"
        />
        <mat-error *ngIf="collectionNameControl.hasError('required')">
          {{ 'collectionDialogs.nameRequired' | translate }}
        </mat-error>
        <mat-error *ngIf="collectionNameControl.hasError('duplicate')">
          {{ 'collectionDialogs.nameDuplicate' | translate }}
        </mat-error>
      </mat-form-field>
    </mat-dialog-content>
    <mat-dialog-actions>
      <button mat-button (click)="onCancel()">{{ 'common.cancel' | translate }}</button>
      <button
        mat-raised-button
        color="primary"
        (click)="onConfirm()"
        [disabled]="collectionNameControl.invalid"
      >
        {{ 'common.create' | translate }}
      </button>
    </mat-dialog-actions>
  `,
  styles: [
    `
      .full-width {
        width: 100%;
      }

      mat-dialog-content {
        min-width: 300px;
      }
    `,
  ],
})
export class CreateCollectionDialogComponent {
  collectionNameControl = new FormControl('', [Validators.required]);

  constructor(
    public dialogRef: MatDialogRef<CreateCollectionDialogComponent>,
    @Inject(MAT_DIALOG_DATA) public data: { existingCollections: { name: string }[] }
  ) {
    // Add custom validator to check for duplicates
    this.collectionNameControl.addValidators(control => {
      const value = control.value?.trim().toLowerCase();
      if (value && this.data.existingCollections.some(col => col.name.toLowerCase() === value)) {
        return { duplicate: true };
      }
      return null;
    });
  }

  onCancel(): void {
    this.dialogRef.close();
  }

  onConfirm(): void {
    if (this.collectionNameControl.valid) {
      const collectionName = this.collectionNameControl.value?.trim();
      if (collectionName) {
        this.dialogRef.close(collectionName);
      }
    }
  }
}
