import {
  Component,
  ElementRef,
  Input,
  OnChanges,
  SimpleChanges,
  ViewChild,
  inject,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { MatDialog } from '@angular/material/dialog';
import { MatMenu, MatMenuTrigger } from '@angular/material/menu';
import { MatSnackBar } from '@angular/material/snack-bar';
import { TranslateService } from '@ngx-translate/core';
import { Observable } from 'rxjs';
import { take } from 'rxjs/operators';
import { SharedMaterialModule } from '../../../shared/shared-material.module';
import { Card, CardStatus, CardType } from '../../../models/card';
import { Collection } from '../../../models/organizations';
import { Storyline } from '../../../models/storyline';
import { CardsService } from '../../../services/cards.service';
import { StorylineService } from '../../../services/storyline.service';
import { CollectionService } from '../../../services/collections.service';
import { CardDetailDialogService } from '../../../services/card-detail-dialog.service';
import { CardContentFormatterService } from '../../../services/card-content-formatter.service';
import { moveTriggerToCursor } from '../../../utils/menu-trigger';
import { CardMenuComponent, CardMenuAction } from '../card-menu/card-menu.component';
import { DeadlineMenuComponent } from '../deadline-menu/deadline-menu.component';
import {
  CopyToWorkspaceDialogComponent,
  CopyToWorkspaceDialogResult,
} from '../../copy-to-workspace-dialog/copy-to-workspace-dialog.component';

// The single-card menu wired to its actions, opened at the cursor with open().
// Shared by cards and by places that only show a card's handle, like the timeline.
@Component({
  selector: 'app-card-context-menu',
  standalone: true,
  imports: [CommonModule, SharedMaterialModule, CardMenuComponent, DeadlineMenuComponent],
  template: `
    <app-card-menu
      #cardMenu
      [card]="card"
      [actions]="actions"
      [showKeyboardShortcuts]="false"
      [collections$]="collections$"
      [storylines$]="allStorylines$"
      [cardStorylines$]="cardStorylines$"
      [availableTags$]="availableTags$"
      (collectionSelected)="editCardCollection($event)"
      (storylineSelected)="editCardStoryline($event)"
      (unselectAllStorylines)="removeCardFromAllStorylines()"
      (tagsChanged)="editCardTags($event)"
      (reminderSet)="onReminderSet($event)"
      (reminderCleared)="onReminderCleared()"
    ></app-card-menu>

    <!-- Deadline Menu (todo cards only) -->
    <ng-container *ngIf="card.isTodo()">
      <app-deadline-menu
        #deadlineMenu
        [card]="card"
        (deadlineSet)="onDeadlineSet($event)"
        (deadlineCleared)="onDeadlineCleared()"
      >
      </app-deadline-menu>

      <!-- Hidden trigger for deadline menu positioned at cursor -->
      <div
        #deadlineMenuTrigger="matMenuTrigger"
        [matMenuTriggerFor]="deadlineMenu.menu"
        class="hidden-menu-trigger"
        [style.left.px]="deadlineMenuPosition.x"
        [style.top.px]="deadlineMenuPosition.y"
      ></div>
    </ng-container>

    <!-- Hidden trigger for context menu positioned at cursor -->
    <div
      #menuTrigger="matMenuTrigger"
      [matMenuTriggerFor]="cardMenu.menu"
      class="hidden-menu-trigger"
      [style.left.px]="contextMenuPosition.x"
      [style.top.px]="contextMenuPosition.y"
    ></div>
  `,
  styles: `
    .hidden-menu-trigger {
      position: fixed;
      width: 1px;
      height: 1px;
      visibility: hidden;
    }
  `,
})
export class CardContextMenuComponent implements OnChanges {
  @Input() card!: Card;

  @ViewChild('cardMenu', { static: true }) cardMenu!: CardMenuComponent;
  @ViewChild('menuTrigger', { read: MatMenuTrigger, static: true })
  menuTrigger!: MatMenuTrigger;
  @ViewChild('menuTrigger', { read: ElementRef, static: true })
  menuTriggerElement!: ElementRef<HTMLElement>;
  @ViewChild('deadlineMenuTrigger', { read: MatMenuTrigger })
  deadlineMenuTrigger!: MatMenuTrigger;
  @ViewChild('deadlineMenuTrigger', { read: ElementRef })
  deadlineMenuTriggerElement!: ElementRef<HTMLElement>;
  public contextMenuPosition = { x: 0, y: 0 };
  public deadlineMenuPosition = { x: 0, y: 0 };

  private cardsService = inject(CardsService);
  private storylineService = inject(StorylineService);
  private cardDetailDialogService = inject(CardDetailDialogService);
  private cardContentFormatterService = inject(CardContentFormatterService);
  private dialog = inject(MatDialog);
  private snackBar = inject(MatSnackBar);
  private translate = inject(TranslateService);

  public cardStorylines$: Observable<Storyline[]> = new Observable<Storyline[]>();
  public collections$: Observable<Collection[]> = inject(CollectionService).manualCollections$;
  public allStorylines$: Observable<Storyline[]> = this.storylineService.getAllStorylines();
  public availableTags$: Observable<string[]> = this.cardsService.availableTags$;

  public actions: CardMenuAction = {
    copyContent: () => this.cardContentFormatterService.copySingleCard(this.card),
    // Just gates the menu entry; the reminder submenu's own outputs (wired on
    // <app-card-menu>) handle the actual edit/remove
    editReminder: () => {},
    setStatus: (status: CardStatus) => this.cardsService.setCardStatus(this.card._id, status),
    setType: (type: CardType) => this.cardsService.setCardType(this.card._id, type),
    editDeadline: (event: MouseEvent) => this.openDeadlineMenu(event),
    toggleHighPriority: () =>
      this.cardsService.setCardsHighPriority([this.card._id], !this.card.high_priority),
    toggleUnread: () => this.cardsService.toggleCardUnread(this.card._id),
    toggleSticky: () => this.cardsService.toggleCardSticky(this.card._id),
    copyUrl: async () => {
      const success = await this.card.copyUrl();
      this.snackBar.open(
        this.translate.instant(success ? 'cards.urlCopied' : 'common.copyError'),
        this.translate.instant('common.close'),
        { duration: success ? 2000 : 3000 }
      );
    },
    deleteCard: () => this.cardsService.deleteCard(this.card._id),
    editCollection: () => {},
    editCard: () =>
      this.cardDetailDialogService.openCardDetailDialog(
        this.card,
        this.cardsService,
        this.storylineService
      ),
    editStorylines: () => {},
    editTags: () => {},
    copyToWorkspace: () => this.openCopyToWorkspaceDialog(),
  };

  // The menu itself, for components that open it from their own trigger
  get menu(): MatMenu {
    return this.cardMenu.menu;
  }

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['card'] && this.card) {
      this.cardStorylines$ = this.storylineService.getCardStorylines(this.card._id);
    }
  }

  open(event: MouseEvent): void {
    moveTriggerToCursor(this.menuTriggerElement, this.contextMenuPosition, event);
    this.menuTrigger.openMenu();
  }

  editCardCollection(collectionId: string | null): void {
    this.cardsService.updateCard(this.card._id, { collection_id: collectionId });
  }

  editCardTags(tags: string[]): void {
    this.cardsService.updateCard(this.card._id, { tags });
  }

  editCardStoryline(storylineId: string): void {
    // Use take(1) to get only the current value and unsubscribe immediately
    this.cardStorylines$.pipe(take(1)).subscribe(storylines => {
      const isInStoryline = storylines.some(s => s.id === storylineId);
      if (isInStoryline) this.storylineService.removeCardFromStoryline(storylineId, this.card._id);
      else this.storylineService.addCardToStoryline(storylineId, this.card, this.cardsService);
    });
  }

  removeCardFromAllStorylines(): void {
    // Use take(1) to get only the current value and unsubscribe immediately
    this.cardStorylines$.pipe(take(1)).subscribe(storylines => {
      storylines.forEach(storyline => {
        this.storylineService.removeCardFromStoryline(storyline.id, this.card._id);
      });
    });
  }

  onReminderSet(reminder_date: Date): void {
    this.cardsService.setCardReminder(this.card._id, reminder_date);
  }

  onReminderCleared(): void {
    this.cardsService.setCardReminder(this.card._id, null);
  }

  openDeadlineMenu(event: MouseEvent): void {
    event.stopPropagation();

    // Capture cursor position so the menu opens where the click happened
    moveTriggerToCursor(this.deadlineMenuTriggerElement, this.deadlineMenuPosition, event);

    setTimeout(() => {
      this.deadlineMenuTrigger.openMenu();
    });
  }

  onDeadlineSet(deadline: Date): void {
    this.deadlineMenuTrigger.closeMenu();
    this.cardsService.setCardDeadline(this.card._id, deadline);
  }

  onDeadlineCleared(): void {
    this.deadlineMenuTrigger.closeMenu();
    this.cardsService.setCardDeadline(this.card._id, null);
  }

  private openCopyToWorkspaceDialog(): void {
    const cardIds = [this.card._id];
    const dialogRef = this.dialog.open(CopyToWorkspaceDialogComponent, {
      data: { cardCount: cardIds.length },
      width: '520px',
    });

    dialogRef.afterClosed().subscribe((result?: CopyToWorkspaceDialogResult) => {
      if (!result) return;
      this.cardsService.copyCardsToWorkspace(cardIds, result.organizationId, result.workspaceId);
    });
  }
}
