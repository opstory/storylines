import { Injectable, OnDestroy } from '@angular/core';
import { BehaviorSubject } from 'rxjs';
import { NotificationSettings } from '../models/notification';
import { WebsocketService } from './websocket.service';
import { ApiService } from './api.service';
import { Card } from '../models/card';
import { Router } from '@angular/router';
import { takeUntil } from 'rxjs/operators';
import { Subject } from 'rxjs';
import { OrganizationStoreService } from './organization-store.service';
import { CardsService } from './cards.service';
import { TranslateService } from '@ngx-translate/core';

@Injectable({
  providedIn: 'root',
})
export class NotificationService implements OnDestroy {
  private showPanelSubject = new BehaviorSubject<boolean>(false);
  public showPanel$ = this.showPanelSubject.asObservable();

  private remindersSubject = new BehaviorSubject<Card[]>([]);
  public reminders$ = this.remindersSubject.asObservable();

  private upcomingRemindersSubject = new BehaviorSubject<Card[]>([]);
  public upcomingReminders$ = this.upcomingRemindersSubject.asObservable();

  private toConsiderRemindersSubject = new BehaviorSubject<Card[]>([]);
  public toConsiderReminders$ = this.toConsiderRemindersSubject.asObservable();

  private passedRemindersSubject = new BehaviorSubject<Card[]>([]);
  public passedReminders$ = this.passedRemindersSubject.asObservable();

  private htmlNotificationSubject = new BehaviorSubject<Card[]>([]);
  public htmlNotification$ = this.htmlNotificationSubject.asObservable();

  private scheduledNotifications = new Map<string, number>();
  private destroy$ = new Subject<void>();

  private readonly STORAGE_KEY = 'notification-settings';
  private settings: NotificationSettings;
  private currentWorkspaceId: string | null = null;
  public snoozeDuration: number = 5; // Default 5 minutes

  constructor(
    private websocketService: WebsocketService,
    private apiService: ApiService,
    private router: Router,
    private organizationStore: OrganizationStoreService,
    private cardsService: CardsService,
    private translate: TranslateService
  ) {
    this.settings = this.loadSettings();
    this.initializeWebSocketHandlers();
    this.loadInitialReminders();
  }

  private initializeWebSocketHandlers(): void {
    // Handle card added events
    this.websocketService
      .onMessage('cardAdded')
      .pipe(takeUntil(this.destroy$))
      .subscribe((card: Card) => {
        this.handleCardChange(card);
      });

    // Handle card updated events
    this.websocketService
      .onMessage('cardUpdated')
      .pipe(takeUntil(this.destroy$))
      .subscribe((card: Card) => {
        this.handleCardChange(card);
      });

    // Handle card deleted events
    this.websocketService
      .onMessage('cardDeleted')
      .pipe(takeUntil(this.destroy$))
      .subscribe((cardData: { _id: string }) => {
        this.removeReminderForCard(cardData._id);
      });
  }

  private async handleCardChange(card: Card): Promise<void> {
    // Only handle cards from the current workspace
    if (!this.currentWorkspaceId || card.workspace_id !== this.currentWorkspaceId) return;

    // Update reminders list
    const currentReminders = this.remindersSubject.value;
    const existingIndex = currentReminders.findIndex(r => r._id === card._id);

    if (card.reminder_date) {
      // Card has a reminder
      // Update existing reminder
      if (existingIndex >= 0) currentReminders[existingIndex] = card;
      // Add new reminder
      else currentReminders.push(card);
      await this.scheduleReminderNotification(card);
    } else {
      // Card no longer has a reminder
      if (existingIndex >= 0) currentReminders.splice(existingIndex, 1);
      this.clearReminderNotification(card._id);
    }

    this.remindersSubject.next([...currentReminders]);
    this.updateReminderCategories();
  }

  private removeReminderForCard(cardId: string): void {
    const reminders = this.remindersSubject.value.filter(r => r._id !== cardId);
    this.remindersSubject.next(reminders);
    this.clearReminderNotification(cardId);
    this.updateReminderCategories();
  }

  // Load initial reminders from API
  private async loadInitialReminders(workspaceId: string | null = null): Promise<void> {
    try {
      // If no workspace ID is provided, skip loading reminders
      if (!workspaceId) {
        this.remindersSubject.next([]);
        this.updateReminderCategories();
        this.clearScheduledNotifications();
        return;
      }

      // Check if user has an organization assigned
      const userOrganizationId = await this.organizationStore.getUserOrganizationId();

      if (!userOrganizationId) {
        // User has no organization, skip loading reminders
        console.warn('User has no organization assigned, skipping reminder loading');
        return;
      }

      const remindersObservable = await this.apiService.getUpcomingReminders();
      remindersObservable.subscribe({
        next: async (cardsData: any[]) => {
          // Filter reminders to only include cards from the current workspace
          const reminders = cardsData
            .map(cardData => new Card(cardData))
            .filter(card => card.workspace_id === workspaceId);
          this.remindersSubject.next(reminders);
          this.updateReminderCategories();
          await this.scheduleReminders(reminders);
        },
        error: error => {
          console.error('Error loading initial reminders:', error);
        },
      });
    } catch (error) {
      console.error('Error loading initial reminders:', error);
    }
  }

  // Reminder scheduling
  private async scheduleReminders(reminders: Card[]): Promise<void> {
    for (const reminder of reminders) await this.scheduleReminderNotification(reminder);
  }

  private async scheduleReminderNotification(card: Card): Promise<void> {
    if (!(await this.shouldScheduleReminder(card))) return;

    const now = new Date();
    const reminderTime = new Date(card.reminder_date!);

    // Clear existing schedule for this card
    this.clearReminderNotification(card._id);

    // Schedule notification
    const timeUntilReminder = reminderTime.getTime() - now.getTime();

    if (timeUntilReminder <= 0) {
      // Reminder time has already passed
      return;
    }

    const timeoutId = setTimeout(() => {
      this.showReminderNotification(card);
      this.scheduledNotifications.delete(card._id);
    }, timeUntilReminder) as unknown as number;

    this.scheduledNotifications.set(card._id, timeoutId);
  }

  private clearReminderNotification(cardId: string): void {
    if (this.scheduledNotifications.has(cardId)) {
      clearTimeout(this.scheduledNotifications.get(cardId)!);
      this.scheduledNotifications.delete(cardId);
    }
  }

  private async shouldScheduleReminder(card: Card): Promise<boolean> {
    if (!this.settings.enabled || !card.reminder_date) return false;

    // Only schedule reminders for cards in the current workspace
    if (!this.currentWorkspaceId || card.workspace_id !== this.currentWorkspaceId) return false;

    return true;
  }

  private showReminderNotification(card: Card): void {
    // Always show HTML notification
    this.showHtmlNotification(card);

    // Show browser notification if permission granted
    if (this.getNotificationPermission() === 'granted') this.showBrowserNotification(card);
  }

  private showHtmlNotification(card: Card): void {
    // Add the card to the notification list
    const currentNotifications = this.htmlNotificationSubject.value;
    const alreadyExists = currentNotifications.some(n => n._id === card._id);
    if (!alreadyExists) this.htmlNotificationSubject.next([...currentNotifications, card]);
  }

  private showBrowserNotification(card: Card): void {
    const pushNotification = new Notification(
      this.translate.instant('notificationContainer.title', { title: card.title }),
      {
        body: this.translate.instant('notificationContainer.message', {
          workspace: card.workspace_name,
        }),
        icon: '/assets/logo.png',
        badge: '/assets/logo.png',
        tag: card._id,
        requireInteraction: true,
      }
    );

    pushNotification.onclick = () => {
      window.focus();
      this.showPanel();
      pushNotification.close();
      const url = `/workspaces/${card.workspace_id}/cards/${card._id}`;
      this.router.navigateByUrl(url);
    };

    // Auto-close after 10 seconds if not clicked
    setTimeout(() => pushNotification.close(), 10000);
  }

  private clearScheduledNotifications(): void {
    this.scheduledNotifications.forEach(timeoutId => {
      clearTimeout(timeoutId);
    });
    this.scheduledNotifications.clear();
  }

  // Get upcoming reminders
  getUpcomingReminders(): Card[] {
    return this.remindersSubject.value;
  }

  // Get reminder count
  getReminderCount(): number {
    return this.remindersSubject.value.length;
  }

  // Set workspace ID and refresh reminders
  setWorkspaceId(workspaceId: string | null): void {
    this.currentWorkspaceId = workspaceId;
    this.clearScheduledNotifications();
    this.loadInitialReminders(workspaceId);
  }

  // Force reload reminders (useful for manual refresh)
  async reloadReminders(): Promise<void> {
    await this.loadInitialReminders(this.currentWorkspaceId);
  }

  // HTML notification management
  dismissNotification(cardId: string): void {
    const currentNotifications = this.htmlNotificationSubject.value;
    const filtered = currentNotifications.filter(card => card._id !== cardId);
    this.htmlNotificationSubject.next(filtered);
  }
  dismissAllNotifications(): void {
    this.htmlNotificationSubject.next([]);
  }

  navigateToCard(card: Card): void {
    this.dismissNotification(card._id);
    this.acknowledgeReminder(card);
    const url = `/workspaces/${card.workspace_id}/cards/${card._id}`;
    this.router.navigateByUrl(url);
  }

  // Snooze reminder by adding configured minutes
  snoozeReminder(card: Card): void {
    if (!card.reminder_date) return;

    const currentReminderDate = new Date(card.reminder_date);
    const now = new Date();

    // If reminder is in the past, snooze from now; otherwise snooze from current reminder date
    const baseDate = currentReminderDate < now ? now : currentReminderDate;
    const newReminderDate = new Date(baseDate.getTime() + this.snoozeDuration * 60 * 1000);

    this.cardsService.updateCard(card._id, {
      reminder_date: newReminderDate as any, // Convert to backend format
    });

    this.dismissNotification(card._id);
  }

  // Acknowledge a reminder (mark as taken into consideration)
  async acknowledgeReminder(card: Card): Promise<void> {
    console.log('acknowledgeReminder');

    try {
      if (!card.reminder_date) return;
      console.log('1');

      // Update the card to mark reminder as acknowledged
      const updateObservable = await this.apiService.updateCard(card.workspace_id, card._id, {
        reminder_acknowledged: true,
      });
      console.log('2');

      // Subscribe to complete the request
      updateObservable.subscribe({
        next: () => {
          console.log('3');
          // Update local state
          const reminders = this.remindersSubject.value;
          const cardIndex = reminders.findIndex(c => c._id === card._id);
          if (cardIndex >= 0) {
            reminders[cardIndex].reminder_acknowledged = true;
            this.remindersSubject.next([...reminders]);
            this.updateReminderCategories();
          }
        },
        error: error => {
          console.error('Error acknowledging reminder:', error);
        },
      });
    } catch (error) {
      console.error('Error acknowledging reminder:', error);
    }
  }

  // Remove reminder from a card
  async removeReminderFromCard(cardId: string): Promise<void> {
    try {
      // Find the card to get its workspace_id
      const allReminders = this.remindersSubject.value;
      const card = allReminders.find(c => c._id === cardId);

      if (!card) throw new Error('Card not found in reminders');

      // Update the card to remove the reminder_date
      const updateObservable = await this.apiService.updateCard(card.workspace_id, cardId, {
        reminder_date: null,
      });

      // Subscribe to complete the request
      updateObservable.subscribe({
        error: error => {
          console.error('Error removing reminder on server:', error);
          throw error;
        },
      });
    } catch (error) {
      console.error('Error removing reminder:', error);
      throw error;
    }
  }

  // Separate reminders into upcoming, to consider and passed
  private updateReminderCategories(): void {
    const now = new Date();
    const allReminders = this.remindersSubject.value;

    const upcoming = allReminders.filter(
      card =>
        card.reminder_date && new Date(card.reminder_date) > now && !card.reminder_acknowledged
    );
    const toConsider = allReminders.filter(
      card =>
        card.reminder_date && new Date(card.reminder_date) <= now && !card.reminder_acknowledged
    );
    const passed = allReminders.filter(card => card.reminder_date && card.reminder_acknowledged);

    this.upcomingRemindersSubject.next(upcoming);
    this.toConsiderRemindersSubject.next(toConsider);
    this.passedRemindersSubject.next(passed);
  }

  // Get time until reminder in different formats
  getTimeUntilReminder(card: Card): {
    minutes: number;
    seconds: number;
    isPassed: boolean;
    displayText: string;
  } {
    if (!card.reminder_date) {
      return { minutes: 0, seconds: 0, isPassed: true, displayText: '' };
    }

    const now = new Date();
    const reminderDate = new Date(card.reminder_date);
    const diffMs = reminderDate.getTime() - now.getTime();
    const absDiffMs = Math.abs(diffMs);
    const diffMinutes = Math.floor(absDiffMs / (1000 * 60));
    const diffSeconds = Math.floor(absDiffMs / 1000);
    const diffHours = Math.floor(diffMinutes / 60);
    const diffDays = Math.floor(diffHours / 24);

    const isPassed = diffMs < 0;

    const relative = (key: string, count?: number) =>
      this.translate.instant(`reminders.relative.${key}`, { count });

    let displayText: string;
    if (isPassed) {
      if (diffSeconds < 20) {
        displayText = relative('now');
      } else if (diffMinutes < 1) {
        displayText = relative('secondsAgo', diffSeconds);
      } else if (diffMinutes < 60) {
        displayText = relative('minutesAgo', diffMinutes);
      } else if (diffHours < 24) {
        displayText = relative('hoursAgo', diffHours);
      } else {
        displayText = relative('daysAgo', diffDays);
      }
    } else {
      if (diffMinutes < 1) {
        displayText = relative('inSeconds', diffSeconds);
      } else if (diffMinutes < 60) {
        displayText = relative('inMinutes', diffMinutes);
      } else if (diffHours < 24) {
        displayText = relative('inHours', diffHours);
      } else {
        displayText = relative('inDays', diffDays);
      }
    }

    return {
      minutes: diffMinutes,
      seconds: diffSeconds,
      isPassed,
      displayText,
    };
  }

  // Panel management
  togglePanel(): void {
    this.showPanelSubject.next(!this.showPanelSubject.value);
  }

  showPanel(): void {
    this.showPanelSubject.next(true);
  }

  hidePanel(): void {
    this.showPanelSubject.next(false);
  }

  // Notification permission management
  async requestNotificationPermission(): Promise<boolean> {
    if (!('Notification' in window)) {
      console.warn('This browser does not support notifications');
      return false;
    }

    if (Notification.permission === 'granted') return true;
    if (Notification.permission === 'denied') return false;

    const permission = await Notification.requestPermission();
    return permission === 'granted';
  }

  getNotificationPermission(): NotificationPermission {
    if (!('Notification' in window)) return 'denied';
    return Notification.permission;
  }

  // Settings management
  getSettings(): NotificationSettings {
    return { ...this.settings };
  }

  updateSettings(newSettings: NotificationSettings): void {
    this.settings = { ...newSettings };
    localStorage.setItem(this.STORAGE_KEY, JSON.stringify(this.settings));

    if (!this.settings.enabled) this.clearScheduledNotifications();
    else {
      // Reschedule reminders with new settings
      const reminders = this.remindersSubject.value;
      this.scheduleReminders(reminders); // Fire and forget async call
    }
  }

  isNotificationsEnabled(): boolean {
    return this.settings.enabled;
  }

  setSnoozeDuration(minutes: number): void {
    if (minutes < 1 || minutes > 180) return;
    this.snoozeDuration = minutes;
  }

  getSnoozeDuration(): number {
    return this.snoozeDuration;
  }

  private loadSettings(): NotificationSettings {
    const stored = localStorage.getItem(this.STORAGE_KEY);
    if (stored) return JSON.parse(stored);

    // Default settings
    return {
      enabled: true,
    };
  }

  // Cleanup
  ngOnDestroy(): void {
    this.destroy();
  }

  destroy(): void {
    this.clearScheduledNotifications();
    this.destroy$.next();
    this.destroy$.complete();
  }
}
