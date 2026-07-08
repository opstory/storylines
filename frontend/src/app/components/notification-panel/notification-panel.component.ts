import { Component, OnInit, OnDestroy, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { SharedMaterialModule } from '../../shared/shared-material.module';
import { Router } from '@angular/router';
import { ApiService } from '../../services/api.service';
import { NotificationService } from '../../services/notification.service';
import { Card } from '../../models/card';
import { Subscription } from 'rxjs';
import { LanguageService } from '../../services/language.service';

@Component({
  selector: 'app-notification-panel',
  standalone: true,
  imports: [CommonModule, SharedMaterialModule],
  templateUrl: './notification-panel.component.html',
  styleUrls: ['./notification-panel.component.scss'],
})
export class NotificationPanelComponent implements OnInit, OnDestroy {
  upcomingReminders: Card[] = [];
  toConsiderReminders: Card[] = [];
  passedReminders: Card[] = [];
  isLoading = false;
  notificationsEnabled = true;
  notificationPermissionStatus: NotificationPermission = 'default';

  private upcomingRemindersSubscription?: Subscription;
  private toConsiderRemindersSubscription?: Subscription;
  private passedRemindersSubscription?: Subscription;
  private panelSubscription?: Subscription;
  private timeUpdateTimer?: number;
  private apiService = inject(ApiService);
  private router = inject(Router);
  private notificationService = inject(NotificationService);
  private languageService = inject(LanguageService);

  ngOnInit(): void {
    this.loadReminders();
    this.loadNotificationSettings();
  }

  ngOnDestroy(): void {
    this.upcomingRemindersSubscription?.unsubscribe();
    this.toConsiderRemindersSubscription?.unsubscribe();
    this.passedRemindersSubscription?.unsubscribe();
    this.panelSubscription?.unsubscribe();
    if (this.timeUpdateTimer) clearInterval(this.timeUpdateTimer);
  }

  loadReminders(): void {
    // Subscribe to upcoming reminders from notification service
    this.upcomingRemindersSubscription = this.notificationService.upcomingReminders$.subscribe(
      reminders => {
        this.upcomingReminders = reminders;
        this.isLoading = false;
      }
    );

    // Subscribe to toConsider reminders from notification service
    this.toConsiderRemindersSubscription = this.notificationService.toConsiderReminders$.subscribe(
      reminders => {
        this.toConsiderReminders = reminders;
      }
    );

    // Subscribe to passed reminders from notification service
    this.passedRemindersSubscription = this.notificationService.passedReminders$.subscribe(
      reminders => {
        this.passedReminders = reminders;
      }
    );

    // Subscribe to panel visibility to refresh reminders when opened
    this.panelSubscription = this.notificationService.showPanel$.subscribe(isVisible => {
      if (isVisible) {
        this.refreshReminders();
        this.startTimeUpdateTimer();
      } else this.stopTimeUpdateTimer();
    });
  }

  private startTimeUpdateTimer(): void {
    this.stopTimeUpdateTimer(); // Clear any existing timer
    // Update display every second to show countdown for imminent reminders
    this.timeUpdateTimer = setInterval(() => {
      // Force change detection by triggering formatReminderTime calls
      // Angular's change detection will handle the rest
    }, 1000) as unknown as number;
  }

  private stopTimeUpdateTimer(): void {
    if (this.timeUpdateTimer) {
      clearInterval(this.timeUpdateTimer);
      this.timeUpdateTimer = undefined;
    }
  }

  formatReminderTime(card: Card): string {
    const timeInfo = this.notificationService.getTimeUntilReminder(card);
    return timeInfo.displayText;
  }

  formatReminderDateTime(card: Card): string {
    if (!card.reminder_date) return '';

    const reminderDate = new Date(card.reminder_date);
    return this.languageService.formatDate(reminderDate, {
      weekday: 'short',
      day: '2-digit',
      month: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    });
  }

  openCard(card: Card): void {
    // Use router.navigateByUrl with absolute path to ensure route change detection
    const url = `/workspaces/${card.workspace_id}/cards/${card._id}`;
    this.router.navigateByUrl(url);
    this.closePanel();
  }

  loadNotificationSettings(): void {
    const settings = this.notificationService.getSettings();
    this.notificationsEnabled = settings.enabled;
    this.notificationPermissionStatus = this.notificationService.getNotificationPermission();
  }

  refreshReminders(): void {
    // Clear current reminders and set loading state
    this.isLoading = true;
    this.upcomingReminders = [];
    this.toConsiderReminders = [];
    this.passedReminders = [];

    // Trigger reload in notification service
    this.notificationService.reloadReminders();
  }

  goToSettings(): void {
    this.router.navigate(['/settings']);
    this.closePanel();
  }

  closePanel(): void {
    this.notificationService.hidePanel();
  }

  async removeReminder(card: Card, event: Event): Promise<void> {
    event.stopPropagation(); // Prevent opening the card
    await this.notificationService.removeReminderFromCard(card._id);
  }

  async considerReminder(card: Card, event: Event): Promise<void> {
    event.stopPropagation(); // Prevent opening the card
    await this.notificationService.acknowledgeReminder(card);
  }

  snoozeReminder(card: Card, event: Event): void {
    event.stopPropagation(); // Prevent opening the card
    this.notificationService.snoozeReminder(card);
  }

  getSnoozeDuration(): number {
    return this.notificationService.getSnoozeDuration();
  }
}
