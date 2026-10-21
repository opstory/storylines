import { Component, Input, Output, EventEmitter, inject, ViewChild } from '@angular/core';
import { CommonModule } from '@angular/common';
import { SharedMaterialModule } from '../../../shared/shared-material.module';
import { Card, CardStatus, CardType } from '../../../models/card';
import { Collection } from '../../../models/organizations';
import { Storyline } from '../../../models/storyline';
import { MatMenu } from '@angular/material/menu';
import { Observable, map } from 'rxjs';
import { StorylineBadgeComponent } from '../storyline-badge/storyline-badge.component';
import { ReminderMenuComponent } from '../reminder-menu/reminder-menu.component';
import {
  ItemSelectorComponent,
  ItemSelectorItem,
} from '../../item-selector/item-selector.component';

export interface CardMenuAction {
  editCard?: () => void;
  copyContent: () => void;
  copyUrl?: () => void;
  copyToWorkspace?: () => void;
  // Present just to gate the menu entry; the actual edit/remove happens in the
  // embedded reminder submenu, whose outputs the parent listens to directly
  editReminder?: () => void;
  toggleHighPriority?: () => void;
  setStatus?: (status: CardStatus) => void;
  setType?: (type: CardType) => void;
  editDeadline?: (event: MouseEvent) => void;
  toggleUnread?: () => void;
  toggleSticky?: () => void;
  editStorylines?: () => void;
  editCollection?: () => void;
  // Present just to gate the menu entry; the parent listens to tagsChanged
  editTags?: () => void;
  deleteCard: () => void;
}

@Component({
  selector: 'app-card-menu',
  standalone: true,
  imports: [
    CommonModule,
    SharedMaterialModule,
    StorylineBadgeComponent,
    ReminderMenuComponent,
    ItemSelectorComponent,
  ],
  template: `
    <mat-menu #menu="matMenu" [hasBackdrop]="true" xPosition="after" yPosition="below">
      <!-- Edit card (only shown when not in modal) -->
      <button mat-menu-item (click)="actions.editCard!()" *ngIf="actions.editCard && !isInModal">
        <mat-icon>open_in_new</mat-icon>
        <span>{{ 'cards.menu.openCard' | translate }}</span>
      </button>

      <!-- Copy content -->
      <button mat-menu-item (click)="actions.copyContent()">
        <mat-icon>content_copy</mat-icon>
        <span>{{ 'cards.menu.copyContent' | translate }}</span>
        <span class="keyboard-shortcut" *ngIf="showKeyboardShortcuts">[Ctrl+C]</span>
      </button>

      <!-- Copy URL -->
      <button mat-menu-item (click)="actions.copyUrl!()" *ngIf="actions.copyUrl">
        <mat-icon>link</mat-icon>
        <span>{{ 'cards.menu.copyUrl' | translate }}</span>
      </button>

      <!-- Reminder: opens a submenu to change or remove it without leaving the menu -->
      <button mat-menu-item [matMenuTriggerFor]="reminderMenu.menu" *ngIf="actions.editReminder">
        <mat-icon>{{
          card.hasActiveReminder() ? 'notifications_active' : 'notifications'
        }}</mat-icon>
        <span>{{
          (card.hasActiveReminder() ? 'cards.menu.editReminder' : 'cards.menu.addReminder')
            | translate
        }}</span>
      </button>

      <!-- High Priority -->
      <button
        mat-menu-item
        (click)="actions.toggleHighPriority!()"
        *ngIf="actions.toggleHighPriority"
      >
        <mat-icon>priority_high</mat-icon>
        <span>{{
          (card.high_priority ? 'cards.menu.removePriority' : 'cards.menu.addPriority') | translate
        }}</span>
      </button>

      <!-- Card type -->
      <button mat-menu-item (click)="actions.setType!(otherType)" *ngIf="actions.setType">
        <mat-icon>{{ card.isTodo() ? 'info' : 'checklist' }}</mat-icon>
        <span>{{
          (card.isTodo() ? 'cards.menu.convertToInfo' : 'cards.menu.convertToTodo') | translate
        }}</span>
      </button>

      <!-- Status & deadline are specific to todo cards -->
      <ng-container *ngIf="card.isTodo()">
        <!-- Status -->
        <button mat-menu-item [matMenuTriggerFor]="statusMenu" *ngIf="actions.setStatus">
          <mat-icon *ngIf="card.status === 'ongoing'">play_circle</mat-icon>
          <mat-icon *ngIf="card.status === 'done'">check_circle</mat-icon>
          <mat-icon *ngIf="card.status === 'expired'">hourglass_bottom</mat-icon>
          <span>{{ 'cards.menu.status' | translate }}</span>
        </button>

        <!-- Deadline -->
        <button mat-menu-item (click)="actions.editDeadline!($event)" *ngIf="actions.editDeadline">
          <mat-icon>event</mat-icon>
          <span>{{
            (card.deadline ? 'deadlines.editDeadline' : 'deadlines.setDeadline') | translate
          }}</span>
        </button>
      </ng-container>

      <!-- Mark as Unread -->
      <button mat-menu-item (click)="actions.toggleUnread!()" *ngIf="actions.toggleUnread">
        <mat-icon>{{ card.is_unread ? 'drafts' : 'mail' }}</mat-icon>
        <span>{{
          (card.is_unread ? 'cards.menu.markRead' : 'cards.menu.markUnread') | translate
        }}</span>
      </button>

      <!-- Sticky -->
      <button mat-menu-item (click)="actions.toggleSticky!()" *ngIf="actions.toggleSticky">
        <mat-icon>push_pin</mat-icon>
        <span>{{ (card.is_sticky ? 'cards.menu.unpin' : 'cards.menu.pin') | translate }}</span>
      </button>

      <!-- Edit Collection -->
      <mat-divider></mat-divider>
      <button mat-menu-item [matMenuTriggerFor]="collectionMenu" *ngIf="actions.editCollection">
        <mat-icon>category</mat-icon>
        <span>{{ 'cards.menu.assignCollection' | translate }}</span>
      </button>

      <!-- Edit Storylines -->
      <button mat-menu-item [matMenuTriggerFor]="storylineMenu" *ngIf="actions.editStorylines">
        <mat-icon>timeline</mat-icon>
        <span>{{ 'cards.menu.assignStoryline' | translate }}</span>
      </button>

      <!-- Edit Tags -->
      <button
        mat-menu-item
        [matMenuTriggerFor]="tagMenu"
        (menuOpened)="tagSelectedIds = getCardTagIds()"
        *ngIf="actions.editTags"
      >
        <mat-icon>label</mat-icon>
        <span>{{ 'cards.menu.assignTags' | translate }}</span>
      </button>

      <!-- Copy to another workspace -->
      <button mat-menu-item (click)="actions.copyToWorkspace!()" *ngIf="actions.copyToWorkspace">
        <mat-icon>drive_file_move</mat-icon>
        <span>{{ 'cards.menu.copyToWorkspace' | translate }}</span>
      </button>

      <!-- Delete card -->
      <mat-divider></mat-divider>
      <button mat-menu-item (click)="actions.deleteCard()" [disabled]="isDeleting">
        <mat-icon>delete</mat-icon>
        <span>{{ 'cards.menu.deleteCard' | translate }}</span>
        <span class="keyboard-shortcut" *ngIf="showKeyboardShortcuts">[Del]</span>
      </button>
    </mat-menu>

    <!-- Collection selection submenu -->
    <mat-menu #collectionMenu="matMenu">
      <button mat-menu-item (click)="selectCollection(null)" *ngIf="(collections$ | async)?.length">
        <span>{{ 'cards.menu.noCollection' | translate }}</span>
      </button>
      <mat-divider *ngIf="(collections$ | async)?.length"></mat-divider>
      <button
        mat-menu-item
        *ngFor="let collection of collections$ | async"
        (click)="selectCollection(collection._id)"
      >
        <mat-icon *ngIf="card.collection_id === collection._id">check</mat-icon>
        <mat-icon *ngIf="card.collection_id !== collection._id" class="invisible-icon"></mat-icon>
        <span>{{ collection.name }}</span>
      </button>
      <div *ngIf="!(collections$ | async)?.length" class="empty-message">
        <span>{{ 'cards.menu.noCollectionAvailable' | translate }}</span>
      </div>
    </mat-menu>

    <!-- Storyline selection submenu -->
    <mat-menu #storylineMenu="matMenu">
      <button
        mat-menu-item
        (click)="deselectAllStorylines(); $event.stopPropagation()"
        *ngIf="(storylines$ | async)?.length"
      >
        <span>{{ 'cards.menu.noStoryline' | translate }}</span>
      </button>
      <mat-divider *ngIf="(storylines$ | async)?.length"></mat-divider>
      <button
        mat-menu-item
        *ngFor="let storyline of storylines$ | async"
        (click)="selectStoryline(storyline.id); $event.stopPropagation()"
      >
        <mat-icon *ngIf="isStorylineSelected(storyline.id)">check_box</mat-icon>
        <mat-icon *ngIf="!isStorylineSelected(storyline.id)">check_box_outline_blank</mat-icon>
        <app-storyline-badge [storyline]="storyline" /> - {{ storyline.name }}
      </button>
      <div *ngIf="!(storylines$ | async)?.length" class="empty-message">
        <span>{{ 'cards.menu.noStorylineAvailable' | translate }}</span>
      </div>
    </mat-menu>

    <!-- Tag selection submenu (rendered lazily, only while open) -->
    <mat-menu #tagMenu="matMenu">
      <ng-template matMenuContent>
        <!-- Keep the menu from closing on click and from hijacking typing in the search field -->
        <div (click)="$event.stopPropagation()" (keydown)="stopMenuKeydown($event)">
          <app-item-selector
            [items]="(tagItems$ | async) || []"
            [selectedIds]="tagSelectedIds"
            [itemType]="'tag'"
            [allowMultiple]="true"
            [allowCreate]="true"
            [createItemLabel]="'cards.detail.createTag' | translate"
            [selectorTitle]="'cards.detail.selectTags' | translate"
            (selectionChanged)="onTagsSelected($event)"
            (itemCreated)="onTagCreated($event)"
          ></app-item-selector>
        </div>
      </ng-template>
    </mat-menu>

    <!-- Reminder submenu: change or remove without leaving the menu -->
    <app-reminder-menu
      #reminderMenu
      [card]="card"
      (reminderSet)="reminderSet.emit($event)"
      (reminderCleared)="reminderCleared.emit()"
    ></app-reminder-menu>

    <!-- Status selection submenu -->
    <mat-menu #statusMenu="matMenu">
      <button mat-menu-item (click)="actions.setStatus!('ongoing')">
        <mat-icon *ngIf="card.status === 'ongoing'">check</mat-icon>
        <mat-icon *ngIf="card.status !== 'ongoing'" class="invisible-icon"></mat-icon>
        <span>{{ 'cards.menu.statusOngoing' | translate }}</span>
      </button>
      <button mat-menu-item (click)="actions.setStatus!('done')">
        <mat-icon *ngIf="card.status === 'done'">check</mat-icon>
        <mat-icon *ngIf="card.status !== 'done'" class="invisible-icon"></mat-icon>
        <span>{{ 'cards.menu.statusDone' | translate }}</span>
      </button>
    </mat-menu>
  `,
  styles: [
    `
      .invisible-icon {
        visibility: hidden;
      }
      .empty-message {
        padding: 16px;
        color: var(--mat-sys-on-surface);
      }
      .keyboard-shortcut {
        margin-left: auto;
        padding-left: 16px;
        font-size: 0.8em;
        color: var(--mat-sys-on-surface-variant);
        font-family: monospace;
        font-weight: 500;
      }
    `,
  ],
})
export class CardMenuComponent {
  @Input() card!: Card;
  @Input() actions!: CardMenuAction;
  @Input() isDeleting: boolean = false;
  @Input() showKeyboardShortcuts: boolean = false;
  @Input() isInModal: boolean = false;
  @Input() collections$!: Observable<Collection[]>;
  @Input() storylines$!: Observable<Storyline[]>;
  @Input() cardStorylines$!: Observable<Storyline[]>;
  @Input() availableTags$?: Observable<string[]>;

  @ViewChild('menu', { static: true }) menu!: MatMenu;
  @ViewChild('storylineMenu', { static: true }) storylineMenu!: MatMenu;
  @Output() collectionSelected = new EventEmitter<string | null>();
  @Output() storylineSelected = new EventEmitter<string>();
  @Output() unselectAllStorylines = new EventEmitter<void>();
  @Output() tagsChanged = new EventEmitter<string[]>();
  @Output() reminderSet = new EventEmitter<Date>();
  @Output() reminderCleared = new EventEmitter<void>();

  cardStorylineIds: Set<string> = new Set();
  tagItems$?: Observable<ItemSelectorItem[]>;
  tagSelectedIds: Set<string> = new Set();

  // The type the "convert" entry switches to
  get otherType(): CardType {
    return this.card.isTodo() ? 'info' : 'todo';
  }

  ngOnInit(): void {
    // Subscribe to card storylines to track which ones it belongs to
    if (this.cardStorylines$) {
      this.cardStorylines$.subscribe((storylines: Storyline[]) => {
        this.cardStorylineIds = new Set(storylines.map(s => s.id));
      });
    }

    // Only subscribed (through the async pipe) while the tag submenu is open
    this.tagItems$ = this.availableTags$?.pipe(
      map(tags => tags.map(tag => ({ id: tag, name: tag, displayValue: tag })))
    );
  }

  getCardTagIds(): Set<string> {
    return new Set(this.card.tags);
  }

  onTagsSelected(selectedIds: Set<string>): void {
    this.tagSelectedIds = selectedIds;
    this.tagsChanged.emit(Array.from(selectedIds).sort());
  }

  onTagCreated(tagName: string): void {
    if (this.tagSelectedIds.has(tagName)) return;
    this.onTagsSelected(new Set([...this.tagSelectedIds, tagName]));
  }

  // Mat-menu's keyboard handling (type-ahead, left arrow closing the submenu)
  // would steal keys typed in the tag search field; only let Escape through
  stopMenuKeydown(event: KeyboardEvent): void {
    if (event.key !== 'Escape') event.stopPropagation();
  }

  selectCollection(collectionId: string | null): void {
    this.collectionSelected.emit(collectionId);
  }

  selectStoryline(storylineId: string): void {
    this.storylineSelected.emit(storylineId);
  }

  deselectAllStorylines(): void {
    this.unselectAllStorylines.emit();
  }

  isStorylineSelected(storylineId: string): boolean {
    return this.cardStorylineIds.has(storylineId);
  }
}
