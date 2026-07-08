import { Component, Inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { MAT_DIALOG_DATA, MatDialogRef, MatDialogModule } from '@angular/material/dialog';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MatSelectModule } from '@angular/material/select';
import { MatFormFieldModule } from '@angular/material/form-field';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { KpiConfig } from '../../models/kpi-config';
import { KpiService } from '../../services/kpi.service';

export interface KpiConfigDialogData {
  configs: KpiConfig[];
  availableTags: string[];
  tagCounts: Map<string, number>;
}

@Component({
  selector: 'app-kpi-config-dialog',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    MatDialogModule,
    MatButtonModule,
    MatIconModule,
    MatCheckboxModule,
    MatSelectModule,
    MatFormFieldModule,
    TranslatePipe,
  ],
  template: `
    <h2 mat-dialog-title>{{ 'kpiConfig.title' | translate }}</h2>
    <mat-dialog-content>
      <div class="kpi-list">
        <div *ngFor="let config of configs" class="kpi-item">
          <mat-checkbox [(ngModel)]="config.enabled" [disabled]="config.type === 'tag'">
            <div class="kpi-label-wrapper">
              <mat-icon class="kpi-icon">{{ config.icon }}</mat-icon>
              <span>{{ config.label }}</span>
            </div>
          </mat-checkbox>
          <button
            *ngIf="config.type === 'tag'"
            mat-icon-button
            color="warn"
            (click)="removeTagKpi(config.id)"
            class="remove-btn"
          >
            <mat-icon>delete</mat-icon>
          </button>
        </div>
      </div>

      <div class="add-tag-section">
        <h3>{{ 'kpiConfig.addTagTitle' | translate }}</h3>
        <div *ngIf="data.availableTags.length > 0; else noTagsTemplate" class="tag-input-wrapper">
          <mat-form-field appearance="outline" class="tag-select" subscriptSizing="dynamic">
            <mat-label>{{ 'kpiConfig.selectTag' | translate }}</mat-label>
            <mat-select [(ngModel)]="selectedTag">
              <mat-option *ngFor="let tag of data.availableTags" [value]="tag">
                {{ tag }} ({{ data.tagCounts.get(tag) || 0 }})
              </mat-option>
            </mat-select>
          </mat-form-field>
          <button
            mat-raised-button
            color="primary"
            (click)="addTagKpi()"
            [disabled]="!selectedTag || isTagAlreadyAdded(selectedTag)"
            class="add-tag-btn"
          >
            <mat-icon>add</mat-icon>
            {{ 'kpiConfig.addTag' | translate }}
          </button>
        </div>
        <ng-template #noTagsTemplate>
          <div class="no-tags-message">
            <mat-icon class="no-tags-icon">info</mat-icon>
            <p>{{ 'kpiConfig.noTags' | translate }}</p>
          </div>
        </ng-template>
      </div>
    </mat-dialog-content>

    <mat-dialog-actions align="end">
      <button mat-button (click)="resetToDefaults()">{{ 'kpiConfig.reset' | translate }}</button>
      <button mat-button (click)="cancel()">{{ 'common.cancel' | translate }}</button>
      <button mat-raised-button color="primary" (click)="save()">
        {{ 'kpiConfig.save' | translate }}
      </button>
    </mat-dialog-actions>
  `,
  styles: [
    `
      mat-dialog-content {
        min-width: 400px;
        padding: 20px;
      }

      .kpi-list {
        display: flex;
        flex-wrap: wrap;
        gap: 12px;
        margin-bottom: 24px;
        max-height: 300px;
        overflow-y: auto;
      }

      .kpi-item {
        display: flex;
        align-items: center;
        justify-content: space-between;
        padding-right: 8px;
        border-radius: 4px;
        transition: background-color 0.2s ease;

        &:hover {
          background-color: var(--mat-sys-surface);
        }
      }

      .kpi-label-wrapper {
        display: flex;
        align-items: center;
        gap: 8px;
      }

      .kpi-icon {
        font-size: 20px;
        width: 20px;
        height: 20px;
        color: var(--mat-sys-on-surface-variant);
        opacity: 0.7;
      }

      .remove-btn {
        margin-left: 8px;
      }

      .add-tag-section {
        border-top: 1px solid var(--mat-sys-outline);
        padding-top: 16px;

        h3 {
          margin-top: 0;
          margin-bottom: 12px;
          font-size: 14px;
          font-weight: 500;
          text-transform: uppercase;
          color: var(--mat-sys-on-surface-variant);
        }

        display: flex;
        flex-direction: column;
        gap: 12px;
      }

      .tag-input-wrapper {
        display: flex;
        gap: 12px;
        align-items: center;
      }

      .tag-select {
        width: 100%;
        flex: 1;
      }

      .add-tag-btn {
        flex-shrink: 0;
        height: 56px;
      }

      .no-tags-message {
        display: flex;
        align-items: center;
        gap: 8px;
        padding: 16px;
        background-color: var(--mat-sys-surface-dim);
        border-radius: 4px;
        color: var(--mat-sys-on-surface-variant);

        p {
          margin: 0;
          font-style: italic;
        }
      }

      .no-tags-icon {
        color: var(--mat-sys-on-surface-variant);
        opacity: 0.7;
      }

      mat-dialog-actions {
        padding: 16px 24px;
      }
    `,
  ],
})
export class KpiConfigDialogComponent {
  configs: KpiConfig[];
  selectedTag: string = '';

  constructor(
    public dialogRef: MatDialogRef<KpiConfigDialogComponent>,
    @Inject(MAT_DIALOG_DATA) public data: KpiConfigDialogData,
    private kpiService: KpiService,
    private translate: TranslateService
  ) {
    // Create a copy of configs to work with
    this.configs = JSON.parse(JSON.stringify(data.configs));
  }

  addTagKpi(): void {
    if (this.selectedTag && !this.isTagAlreadyAdded(this.selectedTag)) {
      const newConfig: KpiConfig = {
        id: `tag-${this.selectedTag}-${Date.now()}`,
        type: 'tag',
        label: this.selectedTag,
        icon: 'label',
        enabled: true,
        tagName: this.selectedTag,
      };
      this.configs.push(newConfig);
      this.selectedTag = '';
    }
  }

  removeTagKpi(configId: string): void {
    this.configs = this.configs.filter(c => c.id !== configId);
  }

  isTagAlreadyAdded(tagName: string): boolean {
    return this.configs.some(c => c.type === 'tag' && c.tagName === tagName);
  }

  resetToDefaults(): void {
    if (confirm(this.translate.instant('kpiConfig.resetConfirm'))) {
      this.kpiService.resetToDefaults();
      this.dialogRef.close();
    }
  }

  save(): void {
    this.dialogRef.close(this.configs);
  }

  cancel(): void {
    this.dialogRef.close();
  }
}
