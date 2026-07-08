import { Component, Inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule, ReactiveFormsModule } from '@angular/forms';
import { MatDialogRef, MAT_DIALOG_DATA } from '@angular/material/dialog';
import { MatDatepickerModule } from '@angular/material/datepicker';
import { MatNativeDateModule } from '@angular/material/core';
import { MatInputModule } from '@angular/material/input';
import { SharedMaterialModule } from '../../../../../../shared/shared-material.module';

export interface TimelineAdjustmentData {
  date: Date;
  isEndDate: boolean;
  getCurrentShiftTimes: () => { fromDate: Date; toDate: Date };
}

@Component({
  selector: 'app-timeline-adjustment-dialog',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    ReactiveFormsModule,
    SharedMaterialModule,
    MatDatepickerModule,
    MatNativeDateModule,
    MatInputModule,
  ],
  template: `
    <h2 mat-dialog-title>
      {{
        (data.isEndDate ? 'timelineAdjustment.titleEnd' : 'timelineAdjustment.titleStart')
          | translate
      }}
    </h2>
    <mat-dialog-content>
      <div class="time-adjustment-container">
        <!-- Current time display - clickable -->
        <div class="current-time">
          <p class="label">{{ 'timelineAdjustment.currentDateTime' | translate }}</p>
          <p class="value" style="cursor: pointer;" (click)="toggleDatePicker()">
            {{ formatCurrentDate() }}
            <button mat-icon-button>
              <mat-icon class="edit-icon">edit</mat-icon>
            </button>
          </p>

          <!-- Date and Time Picker (hidden by default, shown when clicking date) -->
          <div class="date-time-picker" *ngIf="showDateTimePicker">
            <div class="picker-group">
              <mat-form-field appearance="fill" class="full-width" subscriptSizing="dynamic">
                <mat-label>{{ 'timelineAdjustment.selectDate' | translate }}</mat-label>
                <input
                  matInput
                  [matDatepicker]="picker"
                  [(ngModel)]="currentDate"
                  (dateChange)="onDateChange($event)"
                />
                <mat-datepicker-toggle matIconSuffix [for]="picker"></mat-datepicker-toggle>
                <mat-datepicker #picker></mat-datepicker>
              </mat-form-field>
            </div>

            <div class="picker-group">
              <mat-form-field appearance="fill" class="full-width" subscriptSizing="dynamic">
                <mat-label>{{ 'timelineAdjustment.hour' | translate }}</mat-label>
                <mat-select [(ngModel)]="selectedHour" (selectionChange)="onHourChange()">
                  <mat-option *ngFor="let hour of hours" [value]="hour">
                    {{ formatHour(hour) }}
                  </mat-option>
                </mat-select>
              </mat-form-field>
            </div>

            <button mat-button (click)="toggleDatePicker()" class="close-picker-btn">
              {{ 'timelineAdjustment.closePicker' | translate }}
            </button>
          </div>
        </div>

        <!-- Quick action buttons -->
        <div class="quick-actions">
          <div class="button-group">
            <!-- Hour adjustments -->
            <button mat-stroked-button (click)="adjustTime(-1, 'hour')" class="adjust-btn">
              <mat-icon>remove</mat-icon>
              1h
            </button>
            <button mat-stroked-button (click)="adjustTime(1, 'hour')" class="adjust-btn">
              <mat-icon>add</mat-icon>
              1h
            </button>

            <!-- 5-hour adjustments -->
            <button mat-stroked-button (click)="adjustTime(-5, 'hour')" class="adjust-btn">
              <mat-icon>remove</mat-icon>
              5h
            </button>
            <button mat-stroked-button (click)="adjustTime(5, 'hour')" class="adjust-btn">
              <mat-icon>add</mat-icon>
              5h
            </button>

            <!-- Day adjustments -->
            <button mat-stroked-button (click)="adjustTime(-1, 'day')" class="adjust-btn">
              <mat-icon>remove</mat-icon>
              1j
            </button>
            <button mat-stroked-button (click)="adjustTime(1, 'day')" class="adjust-btn">
              <mat-icon>add</mat-icon>
              1j
            </button>
          </div>
        </div>
      </div>
    </mat-dialog-content>
    <mat-dialog-actions align="end">
      <button mat-button (click)="onCancel()">{{ 'timelineAdjustment.cancel' | translate }}</button>
      <button mat-button (click)="resetToNow()">
        {{ 'timelineAdjustment.reset' | translate }}
      </button>
      <button mat-raised-button color="primary" (click)="onConfirm()">
        {{ 'timelineAdjustment.confirm' | translate }}
      </button>
    </mat-dialog-actions>
  `,
  styles: [
    `
      .time-adjustment-container {
        display: flex;
        flex-direction: column;
        gap: 20px;
        min-width: 400px;
      }

      .current-time {
        background-color: var(--mat-sys-surface-container-low);
        padding: 16px;
        border-radius: 8px;
        transition: all 0.2s ease;

        .label {
          margin: 0;
          font-size: 12px;
          font-weight: 600;
          color: var(--mat-sys-on-surface-variant);
          text-transform: uppercase;
          letter-spacing: 0.5px;
        }

        .value {
          margin: 8px 0 0 0;
          font-size: 18px;
          font-weight: 600;
          color: var(--mat-sys-on-surface);
          display: flex;
          align-items: center;
          gap: 8px;

          .edit-icon {
            color: var(--mat-sys-primary);
          }
        }
      }

      .date-time-picker {
        padding-top: 26px;
        border-radius: 8px;
        display: flex;
        flex-direction: column;
        gap: 12px;
        animation: slideDown 0.3s ease;
      }

      @keyframes slideDown {
        from {
          opacity: 0;
          transform: translateY(-10px);
        }
        to {
          opacity: 1;
          transform: translateY(0);
        }
      }

      .picker-group {
        width: 100%;
      }

      .full-width {
        width: 100%;
      }

      .close-picker-btn {
        align-self: flex-end;
      }

      .quick-actions {
        display: flex;
        flex-direction: column;
        gap: 12px;

        .label {
          margin: 0;
          font-size: 12px;
          font-weight: 600;
          color: var(--mat-sys-on-surface-variant);
          text-transform: uppercase;
          letter-spacing: 0.5px;
        }

        .button-group {
          display: grid;
          grid-template-columns: repeat(2, 1fr);
          gap: 8px;
        }

        .adjust-btn {
          display: flex;
          align-items: center;
          justify-content: center;
          gap: 6px;
          font-weight: 600;
          font-size: 12px;

          mat-icon {
            font-size: 16px;
            width: 16px;
            height: 16px;
          }
        }
      }

      mat-dialog-actions {
        justify-content: flex-end;
      }

      .mat-mdc-dialog-content {
        padding-top: 16px !important;
        overflow: auto;
      }
    `,
  ],
})
export class TimelineAdjustmentDialogComponent {
  currentDate: Date;
  selectedHour: number;
  hours: number[] = Array.from({ length: 24 }, (_, i) => i);
  showDateTimePicker = false;

  constructor(
    public dialogRef: MatDialogRef<TimelineAdjustmentDialogComponent>,
    @Inject(MAT_DIALOG_DATA) public data: TimelineAdjustmentData
  ) {
    this.currentDate = new Date(data.date);
    this.selectedHour = this.currentDate.getHours();
  }

  formatCurrentDate(): string {
    const day = this.currentDate.getDate().toString().padStart(2, '0');
    const month = (this.currentDate.getMonth() + 1).toString().padStart(2, '0');
    const year = this.currentDate.getFullYear().toString().slice(-2);
    const hour = this.currentDate.getHours().toString().padStart(2, '0');
    const minute = this.currentDate.getMinutes().toString().padStart(2, '0');

    return `${day}/${month}/${year}, ${hour}:${minute}`;
  }

  formatHour(hour: number): string {
    return `${hour.toString().padStart(2, '0')}:00`;
  }

  toggleDatePicker(): void {
    this.showDateTimePicker = !this.showDateTimePicker;
  }

  onDateChange(event: any): void {
    // Date is already updated via ngModel binding
    // Just update the selectedHour in case the date changed
    this.selectedHour = this.currentDate.getHours();
  }

  onHourChange(): void {
    // Hour is already updated via ngModel binding
    this.currentDate.setHours(this.selectedHour, 0, 0, 0);
  }

  adjustTime(value: number, unit: 'hour' | 'day'): void {
    const newDate = new Date(this.currentDate);

    if (unit === 'hour') {
      newDate.setHours(newDate.getHours() + value);
    } else if (unit === 'day') {
      newDate.setDate(newDate.getDate() + value);
    }

    this.currentDate = newDate;
    this.selectedHour = this.currentDate.getHours();
  }

  onCancel(): void {
    this.dialogRef.close(null);
  }

  onConfirm(): void {
    const confirmedDate = new Date(this.currentDate);
    confirmedDate.setHours(this.selectedHour, 0, 0, 0);
    this.dialogRef.close(confirmedDate);
  }

  resetToNow(): void {
    // Use the provided getCurrentShiftTimes function to calculate the reset date
    const { fromDate, toDate } = this.data.getCurrentShiftTimes();
    const resetDate = this.data.isEndDate ? toDate : fromDate;

    this.currentDate = resetDate;
    this.selectedHour = resetDate.getHours();
    this.showDateTimePicker = false;

    // Emit the reset event by closing the dialog with the reset date
    this.dialogRef.close(resetDate);
  }
}
