import { Component, Inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { MatDialogRef, MAT_DIALOG_DATA } from '@angular/material/dialog';
import { SharedMaterialModule } from '../../../../../shared/shared-material.module';
import { TranslatePipe } from '@ngx-translate/core';
import { colors } from '../../../../../models/storyline';
import { StorylineService } from '../../../../../services/storyline.service';
import { IconComponent } from '@design-system-rte/angular';

export interface AddStorylineDialogResult {
  name: string;
  colorIndex?: number;
}

@Component({
  selector: 'app-add-storyline-dialog',
  standalone: true,
  imports: [CommonModule, FormsModule, SharedMaterialModule, TranslatePipe, IconComponent],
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
        <mat-hint *ngIf="!isDuplicateName">{{ storylineName.length }}/50</mat-hint>
        <mat-hint *ngIf="isDuplicateName" class="duplicate-hint">
          {{ 'storylineDialogs.nameDuplicate' | translate }}
        </mat-hint>
      </mat-form-field>

      <div class="color-section" *ngIf="availableColors.length > 0">
        <label class="color-label">{{ 'storylinePanel.addDialogColorLabel' | translate }}</label>
        <div class="color-swatches">
          <button
            type="button"
            class="color-swatch"
            *ngFor="let colorIndex of availableColors"
            [style.backgroundColor]="colors[colorIndex]"
            [class.selected]="selectedColorIndex === colorIndex"
            [attr.aria-pressed]="selectedColorIndex === colorIndex"
            [attr.aria-label]="
              'storylinePanel.addDialogColorOption' | translate: { index: colorIndex + 1 }
            "
            (click)="selectedColorIndex = colorIndex"
          >
            <rte-icon *ngIf="selectedColorIndex === colorIndex" name="check" [size]="16"></rte-icon>
          </button>
        </div>
      </div>
    </mat-dialog-content>
    <mat-dialog-actions align="end">
      <button mat-button (click)="onCancel()">{{ 'common.cancel' | translate }}</button>
      <button
        mat-raised-button
        color="primary"
        (click)="onAdd()"
        [disabled]="!storylineName.trim() || isDuplicateName"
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
      .duplicate-hint {
        color: var(--mat-sys-error, #d32f2f);
      }
      .color-section {
        margin-top: 8px;
      }
      .color-label {
        display: block;
        font-size: 12px;
        color: var(--text-secondary, rgba(0, 0, 0, 0.6));
        margin-bottom: 8px;
      }
      .color-swatches {
        display: flex;
        flex-wrap: wrap;
        gap: 8px;
      }
      .color-swatch {
        width: 28px;
        height: 28px;
        border-radius: 50%;
        border: 2px solid transparent;
        cursor: pointer;
        display: flex;
        align-items: center;
        justify-content: center;
        color: white;
        padding: 0;
      }
      .color-swatch.selected {
        border-color: var(--text-primary, rgba(0, 0, 0, 0.87));
      }
    `,
  ],
})
export class AddStorylineDialogComponent {
  storylineName = '';
  colors = colors;
  availableColors: number[];
  selectedColorIndex: number | null;

  constructor(
    public dialogRef: MatDialogRef<AddStorylineDialogComponent>,
    @Inject(MAT_DIALOG_DATA) public data: any,
    private storylineService: StorylineService
  ) {
    this.availableColors = this.storylineService.getAvailableColorIndices();
    this.selectedColorIndex = this.storylineService.getNextAvailableColorIndex();
  }

  get isDuplicateName(): boolean {
    return !!this.storylineName.trim() && this.storylineService.hasStorylineNamed(this.storylineName);
  }

  onCancel(): void {
    this.dialogRef.close();
  }

  onAdd(): void {
    if (this.storylineName.trim() && !this.isDuplicateName) {
      const result: AddStorylineDialogResult = { name: this.storylineName.trim() };
      if (this.selectedColorIndex !== null) result.colorIndex = this.selectedColorIndex;
      this.dialogRef.close(result);
    }
  }
}
