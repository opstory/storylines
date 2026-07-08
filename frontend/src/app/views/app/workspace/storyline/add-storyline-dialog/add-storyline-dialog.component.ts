import { Component, Inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { MatDialogRef, MAT_DIALOG_DATA } from '@angular/material/dialog';
import { SharedMaterialModule } from '../../../../../shared/shared-material.module';
import { TranslatePipe } from '@ngx-translate/core';

@Component({
  selector: 'app-add-storyline-dialog',
  standalone: true,
  imports: [CommonModule, FormsModule, SharedMaterialModule, TranslatePipe],
  template: `
    <h2 mat-dialog-title>{{ 'storylinePanel.addDialogTitle' | translate }}</h2>
    <mat-dialog-content>
      <mat-form-field appearance="outline" class="full-width">
        <mat-label>{{ 'storylinePanel.addDialogLabel' | translate }}</mat-label>
        <input
          matInput
          [(ngModel)]="storylineName"
          [placeholder]="'storylinePanel.addDialogPlaceholder' | translate"
          #nameInput
          (keydown.enter)="onAdd()"
          maxlength="50"
        />
        <mat-hint>{{ storylineName.length }}/50</mat-hint>
      </mat-form-field>
    </mat-dialog-content>
    <mat-dialog-actions align="end">
      <button mat-button (click)="onCancel()">{{ 'common.cancel' | translate }}</button>
      <button
        mat-raised-button
        color="primary"
        (click)="onAdd()"
        [disabled]="!storylineName.trim()"
      >
        {{ 'storylinePanel.addAction' | translate }}
      </button>
    </mat-dialog-actions>
  `,
  styles: [
    `
      h2 {
      }
      .full-width {
        width: 100%;
      }
      .mat-mdc-dialog-content {
        padding-top: 10px !important;
        min-width: 300px;
        overflow: none;
      }
    `,
  ],
})
export class AddStorylineDialogComponent {
  storylineName = '';

  constructor(
    public dialogRef: MatDialogRef<AddStorylineDialogComponent>,
    @Inject(MAT_DIALOG_DATA) public data: any
  ) {}

  onCancel(): void {
    this.dialogRef.close();
  }

  onAdd(): void {
    if (this.storylineName.trim()) {
      this.dialogRef.close(this.storylineName.trim());
    }
  }
}
