import { Component, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { MatSnackBar } from '@angular/material/snack-bar';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { ReactiveFormsModule } from '@angular/forms';
import { AdminService } from '../../../../../services/admin.service';

@Component({
  selector: 'app-admin-data',
  standalone: true,
  imports: [
    CommonModule,
    MatButtonModule,
    MatCardModule,
    MatIconModule,
    MatProgressBarModule,
    MatProgressSpinnerModule,
    MatFormFieldModule,
    MatInputModule,
    ReactiveFormsModule,
  ],
  template: `
    <div class="admin-data-section">
      <mat-card appearance="outlined">
        <mat-card-header>
          <mat-card-title>Export and Import Data</mat-card-title>
        </mat-card-header>

        <mat-card-content>
          <div class="action-buttons">
            <button mat-raised-button (click)="exportData()" [disabled]="isExporting">
              <mat-icon>download</mat-icon>
              Export data
            </button>

            <button mat-raised-button (click)="triggerFileInput()" [disabled]="isImporting">
              <mat-icon>upload</mat-icon>
              Import data
            </button>

            <input
              #fileInput
              type="file"
              accept=".json"
              (change)="onFileSelected($event)"
              style="display: none"
            />
          </div>

          <mat-progress-bar
            *ngIf="isExporting || isImporting"
            mode="indeterminate"
            color="primary"
          ></mat-progress-bar>

          <div *ngIf="importMessage" class="import-message">
            <mat-card>
              <mat-card-header>
                <mat-card-title>Import result</mat-card-title>
              </mat-card-header>
              <pre>{{ importMessage }}</pre>
            </mat-card>
          </div>
        </mat-card-content>
      </mat-card>
    </div>
  `,
  styles: [
    `
      .admin-data-section {
        display: flex;
        flex-direction: column;
        gap: 24px;

        mat-card {
          margin-bottom: 0;

          mat-card-header {
            margin-bottom: 16px;

            mat-card-title {
              font-size: 18px;
            }
          }

          .action-buttons {
            display: flex;
            gap: 12px;

            button {
              display: flex;
              align-items: center;
              gap: 8px;
            }

            .success-button {
              background-color: #4caf50;
              color: white;

              &:hover:not(:disabled) {
                background-color: #45a049;
              }
            }
          }

          .import-message {
            margin-top: 24px;

            mat-card {
              background-color: var(--mat-sys-surface);

              mat-card-header {
                margin-bottom: 12px;

                mat-card-title {
                  font-size: 16px;
                }
              }

              pre {
                background-color: var(--background-default);
                padding: 16px;
                border-radius: 4px;
                overflow-x: auto;
                margin: 0;
                font-size: 12px;
                line-height: 1.5;
                white-space: pre-wrap;
                word-wrap: break-word;
              }
            }
          }
        }
      }
    `,
  ],
})
export class AdminDataComponent {
  private adminService = inject(AdminService);
  private snackBar = inject(MatSnackBar);

  importMessage: string = '';
  isExporting = false;
  isImporting = false;

  exportData() {
    this.isExporting = true;
    this.adminService.exportData().subscribe({
      next: data => {
        const dataStr = JSON.stringify(data, null, 2);
        const dataBlob = new Blob([dataStr], { type: 'application/json' });
        const url = URL.createObjectURL(dataBlob);
        const link = document.createElement('a');
        link.href = url;
        link.download = `storylines-export-${new Date().toISOString().split('T')[0]}.json`;
        link.click();
        URL.revokeObjectURL(url);
        this.snackBar.open('Data exported', 'Close', { duration: 3000 });
        this.isExporting = false;
      },
      error: error => {
        console.error('Error during export', error);
        this.snackBar.open('Export failed', 'Close', { duration: 3000 });
        this.isExporting = false;
      },
    });
  }

  triggerFileInput() {
    const fileInput = document.querySelector('input[type="file"]') as HTMLInputElement;
    fileInput?.click();
  }

  onFileSelected(event: Event) {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    if (file) {
      this.importData(file);
    }
  }

  importData(file: File) {
    this.isImporting = true;
    const reader = new FileReader();
    reader.onload = e => {
      try {
        const jsonData = JSON.parse(e.target?.result as string);
        this.adminService.importData(jsonData).subscribe({
          next: result => {
            this.importMessage = JSON.stringify(result, null, 2);
            this.snackBar.open('Data imported', 'Close', { duration: 3000 });
            this.isImporting = false;
          },
          error: error => {
            console.error('Error during import', error);
            this.snackBar.open('Import failed', 'Close', { duration: 3000 });
            this.isImporting = false;
          },
        });
      } catch (error) {
        console.error('Error reading file', error);
        this.snackBar.open('Invalid JSON file', 'Close', { duration: 3000 });
        this.isImporting = false;
      }
    };
    reader.readAsText(file);
  }
}
