import { Component, Inject } from '@angular/core';
import { MatDialogRef, MAT_DIALOG_DATA } from '@angular/material/dialog';
import { FormControl, Validators, ReactiveFormsModule } from '@angular/forms';
import { CommonModule } from '@angular/common';
import { SharedMaterialModule } from '../../shared/shared-material.module';
import { Collection } from '../../models/organizations';

@Component({
  selector: 'app-rename-collection-dialog',
  imports: [CommonModule, SharedMaterialModule, ReactiveFormsModule],
  template: `
    <h2 mat-dialog-title>{{ 'collectionDialogs.renameTitle' | translate }}</h2>
    <mat-dialog-content>
      <mat-form-field class="full-width">
        <mat-label>{{ 'collectionDialogs.nameLabel' | translate }}</mat-label>
        <input
          matInput
          [formControl]="collectionNameControl"
          [placeholder]="'collectionDialogs.renamePlaceholder' | translate"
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
        {{ 'collectionDialogs.renameAction' | translate }}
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
export class RenameCollectionDialogComponent {
  collectionNameControl = new FormControl('', [Validators.required]);

  constructor(
    public dialogRef: MatDialogRef<RenameCollectionDialogComponent>,
    @Inject(MAT_DIALOG_DATA)
    public data: {
      collection: Collection;
      existingCollections: Collection[];
    }
  ) {
    // Set the current collection name as the initial value
    this.collectionNameControl.setValue(this.data.collection.name);

    // Add custom validator to check for duplicates (excluding the current collection)
    this.collectionNameControl.addValidators(control => {
      const value = control.value?.trim().toLowerCase();
      if (
        value &&
        value !== this.data.collection.name.toLowerCase() &&
        this.data.existingCollections.some(col => col.name.toLowerCase() === value)
      ) {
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
      if (collectionName && collectionName !== this.data.collection.name) {
        this.dialogRef.close(collectionName);
      } else if (collectionName === this.data.collection.name) {
        // If name hasn't changed, just close the dialog
        this.dialogRef.close();
      }
    }
  }
}
