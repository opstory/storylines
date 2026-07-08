import { Component, OnInit, OnDestroy } from '@angular/core';
import { CommonModule } from '@angular/common';
import { SharedMaterialModule } from '../../shared/shared-material.module';
import { Subscription } from 'rxjs';
import { NotificationService } from '../../services/notification.service';
import { Card } from '../../models/card';

@Component({
  selector: 'app-notification-container',
  standalone: true,
  imports: [CommonModule, SharedMaterialModule],
  templateUrl: './notification-container.component.html',
  styleUrls: ['./notification-container.component.scss'],
})
export class NotificationContainerComponent implements OnInit, OnDestroy {
  currentNotifications: Card[] = [];
  private notificationSubscription?: Subscription;

  constructor(private notificationService: NotificationService) {}

  ngOnInit(): void {
    this.notificationSubscription = this.notificationService.htmlNotification$.subscribe(cards => {
      this.currentNotifications = cards;
    });
  }

  ngOnDestroy(): void {
    this.notificationSubscription?.unsubscribe();
  }

  onNotificationDismissed(card: Card): void {
    this.notificationService.dismissNotification(card._id);
  }

  onCardClicked(card: Card): void {
    this.notificationService.navigateToCard(card);
  }

  onSnoozeReminder(card: Card): void {
    this.notificationService.snoozeReminder(card);
  }

  onMarkAsRead(card: Card): void {
    this.notificationService.acknowledgeReminder(card);
    this.onNotificationDismissed(card);
  }

  getReminderTimeDisplay(card: Card): string {
    return this.notificationService.getTimeUntilReminder(card).displayText;
  }

  getSnoozeDuration(): number {
    return this.notificationService.getSnoozeDuration();
  }
}
