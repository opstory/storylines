import { Component, Input, Output, EventEmitter, ViewChild, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { SharedMaterialModule } from '../../../shared/shared-material.module';
import { FormsModule } from '@angular/forms';
import { Card } from '../../../models/card';
import { MatMenu } from '@angular/material/menu';
import { NotificationService } from '../../../services/notification.service';
import { LanguageService } from '../../../services/language.service';
import { TranslateService } from '@ngx-translate/core';

export interface ReminderOption {
  label: string;
  minutes: number;
  time: Date;
}

@Component({
  selector: 'app-reminder-menu',
  standalone: true,
  imports: [CommonModule, SharedMaterialModule, FormsModule],
  templateUrl: './reminder-menu.component.html',
  styleUrls: ['./reminder-menu.component.scss'],
})
export class ReminderMenuComponent implements OnInit {
  @Input() card!: Card;
  @Output() reminderSet = new EventEmitter<Date>();
  @Output() reminderCleared = new EventEmitter<void>();

  @ViewChild('menu', { static: true }) menu!: MatMenu;

  reminderOptions: ReminderOption[] = [];
  customHours = 0;
  customMinutes = 0;
  customSeconds = 0;

  constructor(
    private notificationService: NotificationService,
    private languageService: LanguageService,
    private translate: TranslateService
  ) {}

  ngOnInit() {
    this.updateReminderOptions();
  }

  private updateReminderOptions() {
    const now = new Date();
    const options = [
      { label: '10 min', minutes: 10 },
      { label: '30 min', minutes: 30 },
      { label: '1h', minutes: 60 },
      { label: '2h', minutes: 120 },
      { label: '3h', minutes: 180 },
    ];

    this.reminderOptions = options.map(option => {
      return {
        ...option,
        time: new Date(now.getTime() + option.minutes * 60 * 1000),
      };
    });
  }

  private formatTime(date: Date): string {
    return this.languageService.formatDate(date, {
      day: '2-digit',
      month: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    });
  }

  formatReminderDate(date: Date): string {
    const now = new Date();
    const isToday = date.toDateString() === now.toDateString();

    if (isToday) {
      return this.translate.instant('reminders.todayAt', { time: this.formatTime(date) });
    } else {
      return this.languageService.formatDate(date, {
        day: '2-digit',
        month: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
      });
    }
  }

  async onSetReminder(option: ReminderOption) {
    // Request notification permission when user sets a reminder
    await this.notificationService.requestNotificationPermission();

    const now = new Date();
    const reminderTime = new Date(now.getTime() + option.minutes * 60 * 1000);
    this.reminderSet.emit(reminderTime);
  }

  onClearReminder() {
    this.reminderCleared.emit();
  }

  async onSetCustomReminder() {
    const totalSeconds = this.customHours * 3600 + this.customMinutes * 60 + this.customSeconds;
    if (totalSeconds > 0) {
      // Request notification permission when user sets a custom reminder
      await this.notificationService.requestNotificationPermission();

      const now = new Date();
      const reminderTime = new Date(now.getTime() + totalSeconds * 1000);
      this.reminderSet.emit(reminderTime);
    }
  }

  getCustomTimePreview(): Date {
    const totalSeconds = this.customHours * 3600 + this.customMinutes * 60 + this.customSeconds;
    if (totalSeconds === 0) return new Date();

    const now = new Date();
    return new Date(now.getTime() + totalSeconds * 1000);
  }
}
