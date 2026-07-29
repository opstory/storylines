import { Component } from '@angular/core';
import { MatDialogRef } from '@angular/material/dialog';
import { SharedMaterialModule } from '../../shared/shared-material.module';
import { CommonModule } from '@angular/common';

@Component({
  selector: 'app-help-dialog',
  standalone: true,
  imports: [CommonModule, SharedMaterialModule],
  template: `
    <h2 mat-dialog-title>{{ 'helpDialog.title' | translate }}</h2>
    <mat-dialog-content>
      <div class="shortcuts-container">
        <div class="shortcut-item">
          <span class="shortcut-keys">{{ 'helpDialog.spaceShortcut' | translate }} / C / Q</span>
          <span class="shortcut-description">{{ 'helpDialog.createCard' | translate }}</span>
        </div>
        <div class="shortcut-item">
          <span class="shortcut-keys">[Ctrl+V]</span>
          <span class="shortcut-description">
            {{ 'helpDialog.createFromClipboard' | translate }}
          </span>
        </div>
        <div class="shortcut-item">
          <span class="shortcut-keys">[Ctrl+B]</span>
          <span class="shortcut-description">{{ 'helpDialog.toggleGuide' | translate }}</span>
        </div>
        <div class="shortcut-item">
          <span class="shortcut-keys">[Ctrl+F]</span>
          <span class="shortcut-description">{{ 'helpDialog.focusSearch' | translate }}</span>
        </div>
        <mat-divider class="shortcut-divider"></mat-divider>
        <b>{{ 'helpDialog.quickNavigation' | translate }}</b>
        <div class="shortcut-item">
          <span class="shortcut-keys">[↑] [↓]</span>
          <span class="shortcut-description">{{ 'helpDialog.navigateCards' | translate }}</span>
        </div>
        <div class="shortcut-item">
          <span class="shortcut-keys">[Entrée]</span>
          <span class="shortcut-description">{{ 'helpDialog.openSelected' | translate }}</span>
        </div>
        <div class="shortcut-item">
          <span class="shortcut-keys">[Suppr]</span>
          <span class="shortcut-description">{{ 'helpDialog.deleteSelected' | translate }}</span>
        </div>
        <div class="shortcut-item">
          <span class="shortcut-keys">[Maj+1-9]</span>
          <span class="shortcut-description">{{ 'helpDialog.toggleStoryline' | translate }}</span>
        </div>
        <mat-divider class="shortcut-divider"></mat-divider>
        <b>{{ 'helpDialog.groupedCards' | translate }}</b>
        <div class="shortcut-item">
          <span class="shortcut-keys">{{ 'helpDialog.ctrlClickShortcut' | translate }}</span>
          <span class="shortcut-description">{{ 'helpDialog.selectMultiple' | translate }}</span>
        </div>
        <div class="shortcut-item">
          <span class="shortcut-keys">[Ctrl+C]</span>
          <span class="shortcut-description">{{ 'helpDialog.copySelected' | translate }}</span>
        </div>
        <div class="shortcut-item">
          <span class="shortcut-keys">[Delete]</span>
          <span class="shortcut-description">{{ 'helpDialog.deleteGrouped' | translate }}</span>
        </div>
        <div class="shortcut-item">
          <span class="shortcut-keys">[Escape]</span>
          <span class="shortcut-description">{{ 'helpDialog.clearGrouped' | translate }}</span>
        </div>
        <mat-divider class="shortcut-divider"></mat-divider>
        <b>{{ 'helpDialog.timeline' | translate }}</b>
        <div class="shortcut-item">
          <span class="shortcut-keys">{{ 'helpDialog.wheelShortcut' | translate }}</span>
          <span class="shortcut-description">{{ 'helpDialog.timelineShift' | translate }}</span>
        </div>
        <div class="shortcut-item">
          <span class="shortcut-keys">{{ 'helpDialog.shiftWheelShortcut' | translate }}</span>
          <span class="shortcut-description">{{ 'helpDialog.timelineZoom' | translate }}</span>
        </div>
      </div>
    </mat-dialog-content>
    <mat-dialog-actions align="end">
      <button mat-button mat-dialog-close>{{ 'common.close' | translate }}</button>
    </mat-dialog-actions>
  `,
  styles: [
    `
      .shortcuts-container {
        display: flex;
        flex-direction: column;
        gap: 12px;
      }
      .shortcut-item {
        display: flex;
        justify-content: space-between;
        align-items: center;
      }
      .shortcut-keys {
        font-weight: 500;
        background-color: var(--mat-sys-surface-container);
        padding: 4px 8px;
        margin-right: 16px;
        border-radius: 4px;
        font-family: monospace;
      }
      .shortcut-divider {
        margin: 8px 0;
      }
    `,
  ],
})
export class HelpDialogComponent {
  constructor(public dialogRef: MatDialogRef<HelpDialogComponent>) {}
}
