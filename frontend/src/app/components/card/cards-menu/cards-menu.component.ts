import { Component, Input, Output, EventEmitter, ViewChild, inject, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { SharedMaterialModule } from '../../../shared/shared-material.module';
import { Collection } from '../../../models/organizations';
import { Storyline } from '../../../models/storyline';
import { CardStatus, CardType } from '../../../models/card';
import { MatMenu } from '@angular/material/menu';
import { Observable, map } from 'rxjs';
import { StorylineBadgeComponent } from '../storyline-badge/storyline-badge.component';
import { TranslateService } from '@ngx-translate/core';
import {
  ItemSelectorComponent,
  ItemSelectorItem,
} from '../../item-selector/item-selector.component';

export interface CardsMenuAction {
  setHighPriority?: (value: boolean) => void;
  markAsRead?: () => void;
  markAsUnread?: () => void;
  setSticky?: (value: boolean) => void;
  setStatus?: (status: CardStatus) => void;
  setType?: (type: CardType) => void;
  setCollection?: (collectionId: string | null) => void;
  addToStorylines?: (storylineIds: string[]) => void;
  // Present just to gate the menu entry; the parent listens to tagsAdded/tagsRemoved
  editTags?: () => void;
  copyCards?: () => void;
  copyToWorkspace?: () => void;
  deleteCards?: () => void;
  clearSelection?: () => void;
}

@Component({
  selector: 'app-cards-menu',
  standalone: true,
  imports: [CommonModule, SharedMaterialModule, StorylineBadgeComponent, ItemSelectorComponent],
  template: `
    <mat-menu #menu="matMenu" [hasBackdrop]="true" xPosition="after" yPosition="below">
      <!-- Header with card count -->
      <div class="menu-header">
        <span class="card-count">{{ getSelectionCountLabel() }}</span>
      </div>

      <!-- Unselect all option -->
      <button mat-menu-item (click)="actions.clearSelection!()" class="unselect-btn">
        <mat-icon>close</mat-icon>
        <span>{{ 'cards.menu.clearSelection' | translate }}</span>
      </button>

      <mat-divider></mat-divider>
      <!-- Copy cards -->
      <button mat-menu-item (click)="actions.copyCards!()" *ngIf="actions.copyCards">
        <mat-icon>content_copy</mat-icon>
        <span>{{ 'cards.menu.copyCards' | translate }}</span>
      </button>

      <!-- Priority -->
      <button mat-menu-item [matMenuTriggerFor]="priorityMenu" *ngIf="actions.setHighPriority">
        <mat-icon>priority_high</mat-icon>
        <span>{{ 'cards.menu.priority' | translate }}</span>
      </button>

      <!-- Read status -->
      <button
        mat-menu-item
        [matMenuTriggerFor]="readStatusMenu"
        *ngIf="actions.markAsRead || actions.markAsUnread"
      >
        <mat-icon>mail</mat-icon>
        <span>{{ 'cards.menu.readStatus' | translate }}</span>
      </button>

      <!-- Pin -->
      <button mat-menu-item [matMenuTriggerFor]="pinMenu" *ngIf="actions.setSticky">
        <mat-icon>push_pin</mat-icon>
        <span>{{ 'cards.menu.pin' | translate }}</span>
      </button>

      <!-- Card type -->
      <button mat-menu-item [matMenuTriggerFor]="typeMenu" *ngIf="actions.setType">
        <mat-icon>checklist</mat-icon>
        <span>{{ 'cards.menu.type' | translate }}</span>
      </button>

      <!-- Status (only applies to the selected todo cards) -->
      <button mat-menu-item [matMenuTriggerFor]="statusMenu" *ngIf="actions.setStatus">
        <mat-icon>task_alt</mat-icon>
        <span>{{ 'cards.menu.status' | translate }}</span>
      </button>

      <!-- Collections -->
      <mat-divider></mat-divider>
      <button mat-menu-item [matMenuTriggerFor]="collectionMenu" *ngIf="actions.setCollection">
        <mat-icon>category</mat-icon>
        <span>{{ 'cards.menu.assignCollection' | translate }}</span>
      </button>

      <!-- Storylines -->
      <button mat-menu-item [matMenuTriggerFor]="storylineMenu" *ngIf="actions.addToStorylines">
        <mat-icon>timeline</mat-icon>
        <span>{{ 'cards.menu.assignStoryline' | translate }}</span>
      </button>

      <!-- Tags -->
      <button mat-menu-item [matMenuTriggerFor]="tagMenu" *ngIf="actions.editTags">
        <mat-icon>label</mat-icon>
        <span>{{ 'cards.menu.assignTags' | translate }}</span>
      </button>

      <!-- Copy to another workspace -->
      <button mat-menu-item (click)="actions.copyToWorkspace!()" *ngIf="actions.copyToWorkspace">
        <mat-icon>drive_file_move</mat-icon>
        <span>{{ 'cards.menu.copyToWorkspace' | translate }}</span>
      </button>

      <!-- Delete cards -->
      <mat-divider></mat-divider>
      <button
        mat-menu-item
        (click)="actions.deleteCards!()"
        *ngIf="actions.deleteCards"
        [disabled]="isDeleting"
      >
        <mat-icon>delete</mat-icon>
        <span>{{ 'cards.menu.deleteCards' | translate }}</span>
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
        (click)="toggleStoryline(storyline.id); $event.stopPropagation()"
      >
        <mat-icon *ngIf="isStorylineSelected(storyline.id)">check_box</mat-icon>
        <mat-icon *ngIf="!isStorylineSelected(storyline.id)">check_box_outline_blank</mat-icon>
        <app-storyline-badge [storyline]="storyline" /> - {{ storyline.name }}
      </button>
      <div *ngIf="!(storylines$ | async)?.length" class="empty-message">
        <span>{{ 'cards.menu.noStorylineAvailable' | translate }}</span>
      </div>
    </mat-menu>

    <!-- Tag selection submenu (rendered lazily, only while open). A tag shows as
         selected when ALL grouped cards carry it; toggling adds/removes it on all of them -->
    <mat-menu #tagMenu="matMenu">
      <ng-template matMenuContent>
        <!-- Keep the menu from closing on click and from hijacking typing in the search field -->
        <div (click)="$event.stopPropagation()" (keydown)="stopMenuKeydown($event)">
          <app-item-selector
            [items]="(tagItems$ | async) || []"
            [selectedIds]="(groupedCardsTagIds$ | async) || emptyTagIds"
            [itemType]="'tag'"
            [allowMultiple]="true"
            [allowCreate]="true"
            [createItemLabel]="'cards.detail.createTag' | translate"
            [selectorTitle]="'cards.detail.selectTags' | translate"
            (selectionChanged)="onTagsSelected($event)"
            (itemCreated)="tagsAdded.emit([$event])"
          ></app-item-selector>
        </div>
      </ng-template>
    </mat-menu>

    <!-- Priority submenu -->
    <mat-menu #priorityMenu="matMenu">
      <button mat-menu-item (click)="actions.setHighPriority!(true)">
        <mat-icon>priority_high</mat-icon>
        <span>{{ 'cards.menu.addPriorityBulk' | translate }}</span>
      </button>
      <button mat-menu-item (click)="actions.setHighPriority!(false)">
        <mat-icon>priority_high</mat-icon>
        <span>{{ 'cards.menu.removePriorityBulk' | translate }}</span>
      </button>
    </mat-menu>

    <!-- Read status submenu -->
    <mat-menu #readStatusMenu="matMenu">
      <button mat-menu-item (click)="actions.markAsRead!()" *ngIf="actions.markAsRead">
        <mat-icon>drafts</mat-icon>
        <span>{{ 'cards.menu.markRead' | translate }}</span>
      </button>
      <button mat-menu-item (click)="actions.markAsUnread!()" *ngIf="actions.markAsUnread">
        <mat-icon>mail</mat-icon>
        <span>{{ 'cards.menu.markUnread' | translate }}</span>
      </button>
    </mat-menu>

    <!-- Pin submenu -->
    <mat-menu #pinMenu="matMenu">
      <button mat-menu-item (click)="actions.setSticky!(true)">
        <mat-icon>push_pin</mat-icon>
        <span>{{ 'cards.menu.pinBulk' | translate }}</span>
      </button>
      <button mat-menu-item (click)="actions.setSticky!(false)">
        <mat-icon>push_pin</mat-icon>
        <span>{{ 'cards.menu.unpinBulk' | translate }}</span>
      </button>
    </mat-menu>

    <!-- Status submenu -->
    <mat-menu #statusMenu="matMenu">
      <button mat-menu-item (click)="actions.setStatus!('ongoing')">
        <mat-icon>play_circle</mat-icon>
        <span>{{ 'cards.menu.statusOngoing' | translate }}</span>
      </button>
      <button mat-menu-item (click)="actions.setStatus!('done')">
        <mat-icon>check_circle</mat-icon>
        <span>{{ 'cards.menu.statusDone' | translate }}</span>
      </button>
      <div class="empty-message hint">
        <span>{{ 'cards.menu.statusTodoOnlyHint' | translate }}</span>
      </div>
    </mat-menu>

    <!-- Card type submenu -->
    <mat-menu #typeMenu="matMenu">
      <button mat-menu-item (click)="actions.setType!('info')">
        <mat-icon>info</mat-icon>
        <span>{{ 'cards.menu.typeInfo' | translate }}</span>
      </button>
      <button mat-menu-item (click)="actions.setType!('todo')">
        <mat-icon>checklist</mat-icon>
        <span>{{ 'cards.menu.typeTodo' | translate }}</span>
      </button>
    </mat-menu>
  `,
  styles: [
    `
      .menu-header {
        padding: 12px 16px 8px 16px;
        font-weight: 500;
        font-size: 0.9em;
        color: var(--mat-sys-on-surface-variant);
        border-bottom: 1px solid var(--mat-sys-outline);
      }
      .card-count {
        display: block;
      }
      .empty-message {
        padding: 16px;
        color: var(--mat-sys-on-surface);
      }
      .empty-message.hint {
        max-width: 220px;
        padding: 8px 16px 12px 16px;
        font-size: 0.8em;
        color: var(--mat-sys-on-surface-variant);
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
export class CardsMenuComponent implements OnInit {
  @Input() actions!: CardsMenuAction;
  @Input() isDeleting: boolean = false;
  @Input() collections$!: Observable<Collection[]>;
  @Input() storylines$!: Observable<Storyline[]>;
  @Input() groupedCardsStorylines$!: Observable<Storyline[]>;
  @Input() cardCount: number = 0;
  @Input() availableTags$?: Observable<string[]>;
  @Input() groupedCardsTags$?: Observable<string[]>;

  @ViewChild('menu', { static: true }) menu!: MatMenu;
  @Output() collectionSelected = new EventEmitter<string | null>();
  @Output() storylinesSelected = new EventEmitter<string[]>();
  @Output() storylinesRemoved = new EventEmitter<string[]>();
  @Output() unselectAllStorylines = new EventEmitter<void>();
  @Output() tagsAdded = new EventEmitter<string[]>();
  @Output() tagsRemoved = new EventEmitter<string[]>();
  private readonly translate = inject(TranslateService);

  groupedCardsStorylineIds: Set<string> = new Set();
  // Both only subscribed (through the async pipe) while the tag submenu is open
  tagItems$?: Observable<ItemSelectorItem[]>;
  groupedCardsTagIds$?: Observable<Set<string>>;
  readonly emptyTagIds: Set<string> = new Set();
  private groupedCardsTagIds: Set<string> = new Set();

  ngOnInit(): void {
    this.tagItems$ = this.availableTags$?.pipe(
      map(tags => tags.map(tag => ({ id: tag, name: tag, displayValue: tag })))
    );
    this.groupedCardsTagIds$ = this.groupedCardsTags$?.pipe(
      map(tags => (this.groupedCardsTagIds = new Set(tags)))
    );

    // Track which storylines ALL currently grouped cards already belong to,
    // so clicking one of them toggles into a removal instead of a no-op add
    if (this.groupedCardsStorylines$) {
      this.groupedCardsStorylines$.subscribe((storylines: Storyline[]) => {
        this.groupedCardsStorylineIds = new Set(storylines.map(s => s.id));
      });
    }
  }

  getSelectionCountLabel(): string {
    return this.cardCount === 1
      ? this.translate.instant('cards.menu.selectionCountSingular')
      : this.translate.instant('cards.menu.selectionCountPlural', { count: this.cardCount });
  }

  selectCollection(collectionId: string | null): void {
    this.collectionSelected.emit(collectionId);
  }

  addToStorylines(storylineIds: string[]): void {
    this.storylinesSelected.emit(storylineIds);
  }

  deselectAllStorylines(): void {
    this.unselectAllStorylines.emit();
  }

  isStorylineSelected(storylineId: string): boolean {
    return this.groupedCardsStorylineIds.has(storylineId);
  }

  toggleStoryline(storylineId: string): void {
    if (this.isStorylineSelected(storylineId)) this.storylinesRemoved.emit([storylineId]);
    else this.addToStorylines([storylineId]);
  }

  // The selector reports the whole new selection; diff it against the tags
  // all grouped cards share to know what was toggled on or off
  onTagsSelected(selectedIds: Set<string>): void {
    const added = Array.from(selectedIds).filter(tag => !this.groupedCardsTagIds.has(tag));
    const removed = Array.from(this.groupedCardsTagIds).filter(tag => !selectedIds.has(tag));
    if (added.length > 0) this.tagsAdded.emit(added);
    if (removed.length > 0) this.tagsRemoved.emit(removed);
  }

  // Mat-menu's keyboard handling (type-ahead, left arrow closing the submenu)
  // would steal keys typed in the tag search field; only let Escape through
  stopMenuKeydown(event: KeyboardEvent): void {
    if (event.key !== 'Escape') event.stopPropagation();
  }
}
