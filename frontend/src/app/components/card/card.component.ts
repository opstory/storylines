import {
  ChangeDetectorRef,
  Component,
  OnInit,
  OnDestroy,
  OnChanges,
  SimpleChanges,
  inject,
  Output,
  EventEmitter,
  ViewChild,
  ElementRef,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { SharedMaterialModule } from '../../shared/shared-material.module';
import { Input } from '@angular/core';
import { Subscription, Observable, combineLatest } from 'rxjs';
import { map, take } from 'rxjs/operators';
import { CardsService } from '../../services/cards.service';
import { AttachmentService, Attachment } from '../../services/attachment.service';
import { AttachmentViewerDialogComponent } from '../attachment-viewer-dialog/attachment-viewer-dialog.component';
import { DragStateService, DragSource } from '../../services/drag-state.service';
import { Card, CardStatus, CardType } from '../../models/card';
import { Storyline } from '../../models/storyline';
import { Collection } from '../../models/organizations';
import { MatDialog } from '@angular/material/dialog';
import { CardDetailDialogService } from '../../services/card-detail-dialog.service';
import { MatMenuTrigger } from '@angular/material/menu';
import { ApiService } from '../../services/api.service';
import { CardHoverService } from '../../services/card-hover.service';
import { OrganizationStoreService } from '../../services/organization-store.service';
import { MatSnackBar } from '@angular/material/snack-bar';
import { StorylineService } from '../../services/storyline.service';
import { CollectionService } from '../../services/collections.service';
import { CardMenuComponent, CardMenuAction } from './card-menu/card-menu.component';
import { CardsMenuComponent, CardsMenuAction } from './cards-menu/cards-menu.component';
import {
  CopyToWorkspaceDialogComponent,
  CopyToWorkspaceDialogResult,
} from '../copy-to-workspace-dialog/copy-to-workspace-dialog.component';
import { DeadlineMenuComponent } from './deadline-menu/deadline-menu.component';
import { Router } from '@angular/router';
import { StorylineBadgeComponent } from './storyline-badge/storyline-badge.component';
import { TagBadgeComponent } from './tag-badge/tag-badge.component';
// import { OngoingBadgeComponent } from './ongoing-badge/ongoing-badge.component';
// import { ExpiredBadgeComponent } from './expired-badge/expired-badge.component';
import { DeadlineBadgeComponent } from './deadline-badge/deadline-badge.component';
import { TodoStatusToggleComponent } from './todo-status-toggle/todo-status-toggle.component';
import { KeyboardNavigationService } from '../../services/keyboard-navigation.service';
import { CardContentFormatterService } from '../../services/card-content-formatter.service';
import { CardComponent as RteCardComponent } from '@design-system-rte/angular';
import { IconComponent as RteIconComponent } from '@design-system-rte/angular';
import { IconButtonComponent as RteIconButtonComponent } from '@design-system-rte/angular';
import { BadgeDirective as RteBadgeDirective } from '@design-system-rte/angular';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { MentionHighlightPipe } from '../../shared/mention/mention-highlight.pipe';

@Component({
  selector: 'app-card',
  imports: [
    SharedMaterialModule,
    CommonModule,
    CardMenuComponent,
    CardsMenuComponent,
    DeadlineMenuComponent,
    StorylineBadgeComponent,
    TagBadgeComponent,
    // OngoingBadgeComponent,
    // ExpiredBadgeComponent,
    DeadlineBadgeComponent,
    TodoStatusToggleComponent,
    RteCardComponent,
    RteIconComponent,
    RteIconButtonComponent,
    TranslateModule,
    MentionHighlightPipe,
  ],
  templateUrl: './card.component.html',
  styleUrl: './card.component.scss',
})
export class CardComponent implements OnInit, OnDestroy, OnChanges {
  @Input() public card!: Card;
  @Input() public isListView: boolean = false;
  @Input() public discreteIfPlaced: boolean = false;
  @Input() public isBacklogCard: boolean = false;
  @Input() public noMargin: boolean = false;
  @Input() public sourceStorylineId: string | null = null;
  @Input() public sourceCollectionId: string | null = null;
  public isHovered: boolean = false;
  public featuredAttachment: Attachment | null = null;
  public featuredThumbnailUrl: string | null = null;
  private loadedFeaturedAttachmentId: string | null = null;
  public cardStorylines$: Observable<Storyline[]>;
  public collections$: Observable<Collection[]>;
  public allStorylines$: Observable<Storyline[]>;
  public isSelected$: Observable<boolean>;
  public isGrouped$: Observable<boolean>;
  public groupedCardsCount$: Observable<number>;
  public groupedCardsStorylines$: Observable<Storyline[]>;
  public availableTags$: Observable<string[]>;
  public groupedCardsTags$: Observable<string[]>;
  public isNewCard: boolean = true;

  // Context menu properties
  @ViewChild('cardMenu') cardMenuComponent!: CardMenuComponent;
  @ViewChild('cardsMenu') groupedCardsMenuComponent!: CardsMenuComponent;
  @ViewChild('deadlineMenu') deadlineMenu!: DeadlineMenuComponent;
  @ViewChild('menuTrigger', { read: MatMenuTrigger })
  menuTrigger!: MatMenuTrigger;
  @ViewChild('groupedMenuTrigger', { read: MatMenuTrigger })
  groupedMenuTrigger!: MatMenuTrigger;
  @ViewChild('deadlineMenuTrigger', { read: MatMenuTrigger })
  deadlineMenuTrigger!: MatMenuTrigger;
  @ViewChild('menuTrigger', { read: ElementRef })
  menuTriggerElement!: ElementRef<HTMLElement>;
  @ViewChild('deadlineMenuTrigger', { read: ElementRef })
  deadlineMenuTriggerElement!: ElementRef<HTMLElement>;
  public contextMenuPosition = { x: 0, y: 0 };
  public deadlineMenuPosition = { x: 0, y: 0 };

  // Card menu actions
  public cardMenuActions: CardMenuAction = {
    copyContent: () => this.copyCardContent(),
    // Just gates the menu entry; the reminder submenu's own outputs (wired on
    // <app-card-menu>) handle the actual edit/remove
    editReminder: () => {},
    setStatus: (status: CardStatus) => this.setStatus(status),
    setType: (type: CardType) => this.setType(type),
    editDeadline: (event: MouseEvent) => this.openDeadlineMenu(event),
    toggleHighPriority: () => this.toggleHighPriority(),
    toggleUnread: () => this.toggleUnread(),
    toggleSticky: () => this.toggleSticky(),
    copyUrl: async () => {
      const success = await this.card.copyUrl();
      this.snackBar.open(
        this.translate.instant(success ? 'cards.urlCopied' : 'common.copyError'),
        this.translate.instant('common.close'),
        { duration: success ? 2000 : 3000 }
      );
    },
    deleteCard: () => this.deleteCard(),
    editCollection: () => {},
    editCard: () => this.openCardDetails(),
    editStorylines: () => {},
    editTags: () => {},
    copyToWorkspace: () => this.openCopyToWorkspaceDialog([this.card._id]),
  };

  // Grouped cards menu actions
  public groupedCardsMenuActions: CardsMenuAction = {
    setHighPriority: (value: boolean) => this.setGroupedCardsHighPriority(value),
    markAsRead: () => this.markGroupedCardsAsRead(),
    markAsUnread: () => this.markGroupedCardsAsUnread(),
    setSticky: (value: boolean) => this.setGroupedCardsSticky(value),
    setStatus: (status: CardStatus) => this.setGroupedCardsStatus(status),
    setType: (type: CardType) => this.setGroupedCardsType(type),
    setCollection: () => {},
    addToStorylines: () => {},
    editTags: () => {},
    copyCards: () => this.copyGroupedCards(),
    deleteCards: () => this.deleteGroupedCards(),
    clearSelection: () => this.dragStateService.clearGroup(),
    copyToWorkspace: () =>
      this.openCopyToWorkspaceDialog(this.dragStateService.getGroupedCardIds()),
  };

  // Event emitters for drag operations
  @Output() cardDragged = new EventEmitter<Card>();

  private hoverSubscription?: Subscription;
  private CardsService = inject(CardsService);
  private attachmentService = inject(AttachmentService);
  private dragStateService = inject(DragStateService);
  private dialog = inject(MatDialog);
  private apiService = inject(ApiService);
  private organizationStore = inject(OrganizationStoreService);
  private snackBar = inject(MatSnackBar);
  private cardHoverService = inject(CardHoverService);
  private cdr = inject(ChangeDetectorRef);
  private storylineService = inject(StorylineService);
  private collectionService = inject(CollectionService);
  private router = inject(Router);
  private cardDetailDialogService = inject(CardDetailDialogService);
  private keyboardNavigationService = inject(KeyboardNavigationService);
  private cardContentFormatterService = inject(CardContentFormatterService);
  private translate = inject(TranslateService);

  constructor() {
    this.cardStorylines$ = new Observable<Storyline[]>();
    this.collections$ = this.collectionService.manualCollections$;
    this.allStorylines$ = this.storylineService.getAllStorylines();
    this.isSelected$ = new Observable<boolean>();
    this.isGrouped$ = new Observable<boolean>();
    this.groupedCardsCount$ = this.dragStateService.groupedCards$.pipe(
      map(groupedIds => groupedIds.size)
    );
    // Storylines that ALL currently grouped cards already belong to,
    // so the bulk menu can toggle them off instead of no-op'ing an add
    this.groupedCardsStorylines$ = combineLatest([
      this.dragStateService.groupedCards$,
      this.storylineService.storylines$,
    ]).pipe(
      map(([groupedCardIds, storylines]) =>
        groupedCardIds.size === 0
          ? []
          : storylines.filter(storyline =>
              Array.from(groupedCardIds).every(cardId =>
                storyline.cards.some(c => c._id === cardId)
              )
            )
      )
    );
    this.availableTags$ = this.CardsService.availableTags$;
    // Tags that ALL currently grouped cards carry, so the bulk menu can show
    // them as selected and toggle them off
    this.groupedCardsTags$ = combineLatest([
      this.dragStateService.groupedCards$,
      this.CardsService.cards$,
    ]).pipe(
      map(([groupedCardIds, cards]) => {
        const groupedCards = cards.filter(card => groupedCardIds.has(card._id));
        if (groupedCards.length === 0) return [];
        return groupedCards[0].tags.filter(tag =>
          groupedCards.every(card => card.tags.includes(tag))
        );
      })
    );
  }

  ngOnInit(): void {
    // Initialize cardStorylines$ now that card input is available
    this.cardStorylines$ = this.storylineService.getCardStorylines(this.card._id);

    // Initialize isSelected$ based on keyboard navigation service
    // Only show selection if this is a backlog card
    this.isSelected$ = this.keyboardNavigationService.selectedCardId$.pipe(
      map(selectedId => this.isBacklogCard && selectedId === this.card._id)
    );

    // Initialize isGrouped$ based on drag state service
    this.isGrouped$ = this.dragStateService.groupedCards$.pipe(
      map(groupedIds => groupedIds.has(this.card._id))
    );

    // Subscribe to hovered card changes
    // Cards inside an OnPush parent (storylines) aren't re-checked on their own,
    // so mark the view dirty when this card's hover state changes
    this.hoverSubscription = this.cardHoverService.hoveredCardId$.subscribe(hoveredCardId => {
      const isHovered = hoveredCardId === this.card._id;
      if (isHovered === this.isHovered) return;
      this.isHovered = isHovered;
      this.cdr.markForCheck();
    });

    // Remove the new card animation class after animation completes (0.6s)
    setTimeout(() => {
      this.isNewCard = false;
    }, 600);
  }

  ngOnDestroy(): void {
    this.hoverSubscription?.unsubscribe();
    if (this.featuredThumbnailUrl) URL.revokeObjectURL(this.featuredThumbnailUrl);
  }

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['card']) this.loadFeaturedAttachment();
  }

  private loadFeaturedAttachment(): void {
    const attachmentId = this.card.featured_attachment_id;
    if (attachmentId === this.loadedFeaturedAttachmentId) return;
    this.loadedFeaturedAttachmentId = attachmentId;

    if (this.featuredThumbnailUrl) {
      URL.revokeObjectURL(this.featuredThumbnailUrl);
      this.featuredThumbnailUrl = null;
    }
    this.featuredAttachment = null;

    if (!attachmentId) return;

    this.attachmentService.getAttachment(attachmentId).subscribe({
      next: attachment => {
        this.featuredAttachment = attachment;
        if (attachment.is_image && attachment.has_thumbnail)
          this.loadFeaturedThumbnail(attachment.id);
      },
      error: () => (this.featuredAttachment = null),
    });
  }

  private loadFeaturedThumbnail(attachmentId: string): void {
    this.attachmentService.getThumbnailBlob(attachmentId).subscribe({
      next: blob => (this.featuredThumbnailUrl = URL.createObjectURL(blob)),
    });
  }

  openFeaturedAttachment(event: MouseEvent): void {
    event.stopPropagation();

    // Ctrl/Cmd+click on the thumbnail should toggle group selection like
    // clicking anywhere else on the card, not open the attachment viewer
    if (event.ctrlKey || event.metaKey) {
      event.preventDefault();
      this.dragStateService.toggleGroupMembership(this.card._id, this.getOwnSource());
      return;
    }

    if (!this.featuredAttachment) return;

    this.dialog.open(AttachmentViewerDialogComponent, {
      data: { attachment: this.featuredAttachment },
      maxWidth: '90vw',
      maxHeight: '90vh',
      panelClass: 'attachment-viewer-dialog-container',
    });
  }

  getFeaturedFileIcon(): string {
    return this.featuredAttachment
      ? this.attachmentService.getFileIcon(this.featuredAttachment.content_type)
      : '';
  }

  openCardDetails(edit = false): void {
    this.cardDetailDialogService.openCardDetailDialog(
      this.card,
      this.CardsService,
      this.storylineService
    );
  }

  hasCollection(): boolean {
    return this.card.collection_id !== null;
  }

  hasStoryline(): Observable<boolean> {
    return this.cardStorylines$.pipe(map(storylines => storylines.length > 0));
  }

  // Drag events
  onDragStart(event: DragEvent): void {
    if (!event.dataTransfer) return;

    // Get grouped cards and determine what to transfer
    const groupedCardIds = this.dragStateService.getGroupedCardIds();
    const ownSource = this.getOwnSource();
    const allCardIds = [...groupedCardIds];
    if (!allCardIds.includes(this.card._id)) allCardIds.push(this.card._id);

    if (groupedCardIds.length > 0) {
      // If there are grouped cards, transfer the list of IDs
      event.dataTransfer.setData('application/json', JSON.stringify(allCardIds));
    } else {
      // Single card - transfer the card object
      event.dataTransfer.setData('application/json', JSON.stringify(this.card));
    }

    event.dataTransfer.effectAllowed = 'move';

    // Use the drag state service to manage global state. Each dragged card keeps
    // its own source (if any), so a group can mix cards from different storylines.
    const sources = new Map<string, DragSource>();
    for (const cardId of groupedCardIds) {
      const source = this.dragStateService.getGroupedCardSource(cardId);
      if (source) sources.set(cardId, source);
    }
    if (ownSource) sources.set(this.card._id, ownSource);
    this.dragStateService.startDragging(this.card, sources, allCardIds);

    // Create custom drag ghost with card count if multiple cards are grouped
    let cardCount = groupedCardIds.length;

    // If the current card is not in the group, count it as well
    if (!groupedCardIds.includes(this.card._id)) cardCount += 1;

    if (cardCount > 1) {
      // Create a custom drag ghost element that looks like a pile of cards
      const dragGhost = document.createElement('div');
      dragGhost.className = 'drag-ghost';
      dragGhost.style.cssText = `
      position: fixed;
      top: -9999px;
      left: -9999px;
      z-index: 10000;
      `;

      // Create stacked card layers (show up to 5 layers for visual effect)
      const layersToShow = Math.min(cardCount, 5);
      const cardWidth = 120;
      const cardHeight = 40;
      const offsetStep = 4;

      for (let i = layersToShow - 1; i >= 0; i--) {
        const layer = document.createElement('div');
        layer.style.cssText = `
        position: absolute;
        width: ${cardWidth}px;
        height: ${cardHeight}px;
        background: var(--mat-sys-secondary-container, #e8def8);
        border: 2px solid var(--mat-sys-secondary);
        border-radius: 6px;
        box-shadow: 0 2px 4px rgba(0, 0, 0, 0.1);
        top: ${i * offsetStep * 2}px;
        left: ${i * offsetStep}px;
        transform: rotate(${i === 0 ? 0 : i * 4}deg);
      `;

        // Add text only to the top card
        if (i === 0) {
          layer.style.display = 'flex';
          layer.style.alignItems = 'center';
          layer.style.justifyContent = 'center';
          layer.style.fontWeight = '900';
          layer.style.color = 'var(--mat-sys-on-secondary-container)';
          layer.style.fontFamily = 'Arial, sans-serif';
          layer.style.fontSize = '16px';
          layer.textContent = `${cardCount} cartes`;
        }

        dragGhost.appendChild(layer);
      }

      // Set container size to accommodate all layers
      dragGhost.style.width = `${cardWidth + (layersToShow - 1) * offsetStep}px`;
      dragGhost.style.height = `${cardHeight + (layersToShow - 1) * offsetStep}px`;

      document.body.appendChild(dragGhost);
      event.dataTransfer.setDragImage(dragGhost, 0, 0);

      // Clean up the ghost element after drag starts
      setTimeout(() => {
        document.body.removeChild(dragGhost);
      }, 0);
    }

    // Add dragging class to the current card being dragged
    if (event.target && event.target instanceof HTMLElement) {
      const cardElement = event.target.closest('app-card');
      if (cardElement) {
        cardElement.classList.add('dragging-card');
      }
    }

    // Emit the cardDragged event
    this.cardDragged.emit(this.card);
  }

  onDragEnd(event: DragEvent): void {
    // Use the drag state service to clean up global state
    this.dragStateService.stopDragging();
  }

  getTimeAgo(timestamp: Date): string {
    const now = new Date();
    const diffMs = now.getTime() - timestamp.getTime();
    const diffSeconds = Math.floor(diffMs / 1000);
    const diffMinutes = Math.floor(diffSeconds / 60);
    const diffHours = Math.floor(diffMinutes / 60);
    const diffDays = Math.floor(diffHours / 24);

    if (diffDays > 0) return `${diffDays}d ago`;
    else if (diffHours > 0) return `${diffHours}h ago`;
    else if (diffMinutes > 0) return `${diffMinutes}m ago`;
    else if (diffSeconds < 20) return 'just now';
    return `${diffSeconds}s ago`;
  }

  getTypeIcon(card: Card): string {
    return CardsService.getTypeIcon(card);
  }

  getTypeTooltip(card: Card): string {
    return CardsService.getTypeLabel(card.source.type);
  }

  // Context menu methods
  onRightClick(event: MouseEvent): void {
    event.preventDefault();
    event.stopPropagation();

    this.moveTriggerToCursor(this.menuTriggerElement, this.contextMenuPosition, event);

    // Check if there are grouped cards
    let groupedCardIds = this.dragStateService.getGroupedCardIds();
    // Add this card to the group if not already present
    if (groupedCardIds.length > 0)
      this.dragStateService.addToGroup(this.card._id, this.getOwnSource());
    groupedCardIds = this.dragStateService.getGroupedCardIds();
    if (groupedCardIds.length > 1) this.groupedMenuTrigger.openMenu();
    else this.menuTrigger.openMenu();
  }

  removeCollectionFromCard(): void {
    if (!this.hasCollection()) return;

    // Update card locally first for immediate UI feedback
    this.card.collection_id = null;

    // Use the workspace cards service method to update the global state
    this.CardsService.removeCardCollection(this.card._id);
  }

  editCardCollection(collectionId: string | null): void {
    this.CardsService.updateCard(this.card._id, { collection_id: collectionId });
  }
  editCardTags(tags: string[]): void {
    this.CardsService.updateCard(this.card._id, { tags });
  }
  editCardStoryline(storylineId: string): void {
    // Use take(1) to get only the current value and unsubscribe immediately
    this.cardStorylines$.pipe(take(1)).subscribe(storylines => {
      const isInStoryline = storylines.some(s => s.id === storylineId);
      if (isInStoryline) this.storylineService.removeCardFromStoryline(storylineId, this.card._id);
      else this.storylineService.addCardToStoryline(storylineId, this.card, this.CardsService);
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

  async deleteCard(): Promise<void> {
    await this.CardsService.deleteCard(this.card._id);
  }

  onReminderSet(reminder_date: Date): void {
    this.CardsService.setCardReminder(this.card._id, reminder_date);
  }

  onReminderCleared(): void {
    this.CardsService.setCardReminder(this.card._id, null);
  }

  toggleHighPriority(): void {
    this.CardsService.setCardsHighPriority([this.card._id], !this.card.high_priority);
  }

  setStatus(status: CardStatus): void {
    this.CardsService.setCardStatus(this.card._id, status);
  }

  setType(type: CardType): void {
    this.CardsService.setCardType(this.card._id, type);
  }

  openDeadlineMenu(event: MouseEvent): void {
    event.stopPropagation();

    // Capture cursor position so the menu opens where the click happened
    this.moveTriggerToCursor(this.deadlineMenuTriggerElement, this.deadlineMenuPosition, event);

    setTimeout(() => {
      this.deadlineMenuTrigger.openMenu();
    });
  }

  // The hidden menu triggers are position: fixed, but a transformed ancestor (the storylines
  // panel flips its scroll container with rotateX to put the scrollbar on top) turns fixed into
  // relative-to-that-ancestor. Offset the cursor by where the trigger's origin really renders.
  private moveTriggerToCursor(
    trigger: ElementRef<HTMLElement>,
    position: { x: number; y: number },
    event: MouseEvent
  ): void {
    const rect = trigger.nativeElement.getBoundingClientRect();
    position.x = event.clientX - (rect.left - position.x);
    position.y = event.clientY - (rect.top - position.y);
  }

  onDeadlineSet(deadline: Date): void {
    this.deadlineMenuTrigger.closeMenu();
    this.CardsService.setCardDeadline(this.card._id, deadline);
  }

  onDeadlineCleared(): void {
    this.deadlineMenuTrigger.closeMenu();
    this.CardsService.setCardDeadline(this.card._id, null);
  }

  toggleUnread(): void {
    // Call the service method to toggle unread state
    this.CardsService.toggleCardUnread(this.card._id);
  }

  toggleSticky(): void {
    // Call the service method to toggle sticky state
    this.CardsService.toggleCardSticky(this.card._id);
  }

  copyCardContent(): void {
    if (!this.card) return;

    this.cardContentFormatterService.copySingleCard(this.card);
  }

  openCopyToWorkspaceDialog(cardIds: string[]): void {
    if (cardIds.length === 0) return;

    const dialogRef = this.dialog.open(CopyToWorkspaceDialogComponent, {
      data: { cardCount: cardIds.length },
      width: '520px',
    });

    dialogRef.afterClosed().subscribe((result?: CopyToWorkspaceDialogResult) => {
      if (!result) return;
      this.CardsService.copyCardsToWorkspace(cardIds, result.organizationId, result.workspaceId);
    });
  }

  // Mouse hover event handlers
  onMouseEnter(): void {
    this.cardHoverService.setHoveredCard(this.card._id);
  }

  onMouseLeave(): void {
    this.cardHoverService.clearHover();
  }

  // Group management
  setGroupedCardsHighPriority(value: boolean): void {
    const groupedCardIds = this.dragStateService.getGroupedCardIds();
    if (groupedCardIds.length > 0) {
      this.CardsService.setCardsHighPriority(groupedCardIds, value);
    }
  }

  markGroupedCardsAsRead(): void {
    const groupedCardIds = this.dragStateService.getGroupedCardIds();
    if (groupedCardIds.length > 0) {
      this.CardsService.setCardsReadState(groupedCardIds, false);
    }
  }

  markGroupedCardsAsUnread(): void {
    const groupedCardIds = this.dragStateService.getGroupedCardIds();
    if (groupedCardIds.length > 0) {
      this.CardsService.setCardsReadState(groupedCardIds, true);
    }
  }

  setGroupedCardsSticky(sticky: boolean): void {
    const groupedCardIds = this.dragStateService.getGroupedCardIds();
    if (groupedCardIds.length > 0) {
      this.CardsService.setCardsSticky(groupedCardIds, sticky);
    }
  }

  setGroupedCardsStatus(status: CardStatus): void {
    const groupedCardIds = this.dragStateService.getGroupedCardIds();
    if (groupedCardIds.length > 0) {
      this.CardsService.setCardsStatus(groupedCardIds, status);
    }
  }

  setGroupedCardsType(type: CardType): void {
    const groupedCardIds = this.dragStateService.getGroupedCardIds();
    if (groupedCardIds.length > 0) {
      this.CardsService.setCardsType(groupedCardIds, type);
    }
  }

  setGroupedCardsCollection(collectionId: string | null): void {
    const groupedCardIds = this.dragStateService.getGroupedCardIds();
    if (groupedCardIds.length > 0) {
      this.CardsService.setCardsCollection(groupedCardIds, collectionId);
      this.dragStateService.clearGroup();
    }
  }

  addGroupedCardsToStorylines(storylineIds: string[]): void {
    const groupedCardIds = this.dragStateService.getGroupedCardIds();
    if (groupedCardIds.length > 0) {
      this.CardsService.addCardsToStorylines(groupedCardIds, storylineIds, this.storylineService);
    }
  }

  removeGroupedCardsFromStorylines(storylineIds: string[]): void {
    const groupedCardIds = this.dragStateService.getGroupedCardIds();
    if (groupedCardIds.length > 0) {
      this.CardsService.removeCardsFromStorylines(
        groupedCardIds,
        storylineIds,
        this.storylineService
      );
    }
  }

  addTagsToGroupedCards(tags: string[]): void {
    const groupedCardIds = this.dragStateService.getGroupedCardIds();
    if (groupedCardIds.length > 0) {
      this.CardsService.addTagsToCards(groupedCardIds, tags);
    }
  }

  removeTagsFromGroupedCards(tags: string[]): void {
    const groupedCardIds = this.dragStateService.getGroupedCardIds();
    if (groupedCardIds.length > 0) {
      this.CardsService.removeTagsFromCards(groupedCardIds, tags);
    }
  }

  removeGroupedCardsFromAllStorylines(): void {
    const groupedCardIds = this.dragStateService.getGroupedCardIds();
    if (groupedCardIds.length > 0) {
      this.storylineService.removeCardsFromAllStorylines(groupedCardIds);
    }
  }

  copyGroupedCards(): void {
    const groupedCardIds = this.dragStateService.getGroupedCardIds();
    const cards = this.CardsService.getCardsByIds(groupedCardIds);
    if (cards.length > 0) this.cardContentFormatterService.copyMultipleCards(cards);
  }

  async deleteGroupedCards(): Promise<void> {
    const groupedCardIds = this.dragStateService.getGroupedCardIds();
    if (groupedCardIds.length > 0) {
      await this.CardsService.deleteCards(groupedCardIds);
      this.dragStateService.clearGroup();
    }
  }

  // Where this card instance was rendered from, if anywhere in particular
  private getOwnSource(): DragSource | null {
    if (this.sourceStorylineId) return { type: 'storyline', id: this.sourceStorylineId };
    if (this.sourceCollectionId) return { type: 'collection', id: this.sourceCollectionId };

    return null;
  }

  // Group selection management
  onCardClick(event: MouseEvent): void {
    // Handle Ctrl+click for grouping
    if (event.ctrlKey || event.metaKey) {
      event.preventDefault();
      event.stopPropagation();
      this.dragStateService.toggleGroupMembership(this.card._id, this.getOwnSource());
    } else {
      // Normal click behavior
      this.openCardDetails();
    }
  }
}
