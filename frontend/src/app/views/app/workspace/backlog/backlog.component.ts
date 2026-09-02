import { SharedMaterialModule } from '../../../../shared/shared-material.module';
import {
  Component,
  Output,
  EventEmitter,
  inject,
  ViewChildren,
  QueryList,
  AfterViewInit,
  ElementRef,
  OnDestroy,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { ActivatedRoute, Router } from '@angular/router';
import { Observable, map, combineLatest, BehaviorSubject, Subscription } from 'rxjs';
import { take, skip, debounceTime } from 'rxjs/operators';
import { CardsService } from '../../../../services/cards.service';
import { Card, CardCreationWithAttachments } from '../../../../models/card';
import { CardComponent } from '../../../../components/card/card.component';
import { BacklogFilterComponent } from './backlog-filter/backlog-filter.component';
import { BacklogFilterService } from '../../../../services/backlog-filter.service';
import {
  NewCardDialogComponent,
  NewCardDialogData,
} from '../new-card-dialog/new-card-dialog.component';
import { DeletedCardsDialogComponent } from './deleted-cards-dialog/deleted-cards-dialog.component';
import {
  BacklogFilter,
  backlogFilterFromQueryParams,
  backlogFilterToQueryParams,
} from '../../../../models/backlog-filter';
import { MatDialog, MatDialogRef } from '@angular/material/dialog';
import { CollapsiblePanelComponent } from '../../../../components/collapsible-panel/collapsible-panel.component';
import { CardHoverService } from '../../../../services/card-hover.service';
import { WorkspacePanelsService } from '../../../../services/resizable-panels.service';
import { KeyboardNavigationService } from '../../../../services/keyboard-navigation.service';
import { StorylineService } from '../../../../services/storyline.service';
import { KeyboardShortcutService } from '../../../../services/keyboard-shortcut.service';
import { CardDetailDialogService } from '../../../../services/card-detail-dialog.service';
import { DragStateService } from '../../../../services/drag-state.service';
import { CardContentFormatterService } from '../../../../services/card-content-formatter.service';
import { CollectionService } from '../../../../services/collections.service';
import { IconButtonComponent as RteIconButtonComponent } from '@design-system-rte/angular';

@Component({
  selector: 'app-backlog',
  imports: [
    SharedMaterialModule,
    CommonModule,
    CardComponent,
    BacklogFilterComponent,
    CollapsiblePanelComponent,
    RteIconButtonComponent,
    NewCardDialogComponent,
  ],
  templateUrl: './backlog.component.html',
  styleUrl: './backlog.component.scss',
})
export class BacklogComponent implements AfterViewInit, OnDestroy {
  @ViewChildren('cardItem', { read: ElementRef }) cardElements!: QueryList<ElementRef>;

  allCards$: Observable<Card[]>;
  filteredCards$: Observable<Card[]>;
  loading = true;
  panelCollapsed = false;
  hoverEnabled = false;
  // Emits the source ID while dragging a card out of a storyline/collection so it can be dropped back to remove it
  // Emits null when not applicable
  showRemoveFromSourceDropZone$: Observable<string | null>;
  isRemoveDropZoneActive = false;
  selectedCardId$: Observable<string | null>;
  isNavigationActive$: Observable<boolean>;
  newCardDialogData: NewCardDialogData | null = null;
  private deletedCardsDialogRef: MatDialogRef<DeletedCardsDialogComponent> | null = null;

  // Filter state, seeded from the URL's query params so a shared link reopens
  // with the same filters. Exposed for the filter component to seed its form.
  initialFilter: BacklogFilter;
  private filterSubject: BehaviorSubject<BacklogFilter>;
  currentFilter$: Observable<BacklogFilter>;
  private filterUrlSyncSubscription?: Subscription;

  // Event emitters
  @Output() createCard = new EventEmitter<{
    content?: string;
  }>();
  @Output() collapseChange = new EventEmitter<boolean>();

  private cardHoverService = inject(CardHoverService);
  private keyboardNavigationService = inject(KeyboardNavigationService);
  private storylineService = inject(StorylineService);
  private keyboardShortcutService = inject(KeyboardShortcutService);
  private cardDetailDialogService = inject(CardDetailDialogService);
  private dragStateService = inject(DragStateService);
  private cardContentFormatterService = inject(CardContentFormatterService);
  private panelsService = inject(WorkspacePanelsService);
  private collectionService = inject(CollectionService);
  private panelStateSubscription?: Subscription;

  constructor(
    private cardsService: CardsService,
    private filterService: BacklogFilterService,
    private dialog: MatDialog,
    private router: Router,
    private route: ActivatedRoute
  ) {
    // Get all cards from the service
    this.allCards$ = this.cardsService.getBacklogCards();

    // Get selected card ID and navigation state from keyboard service
    this.selectedCardId$ = this.keyboardNavigationService.selectedCardId$;
    this.isNavigationActive$ = this.keyboardNavigationService.isNavigationActive$;

    this.initialFilter = backlogFilterFromQueryParams(this.route.snapshot.queryParamMap);
    this.filterSubject = new BehaviorSubject<BacklogFilter>(this.initialFilter);
    this.currentFilter$ = this.filterSubject.asObservable();

    // Keep the URL in sync with the filter so it can be copied and reopened later.
    // Skips the initial value (it came from the URL already) and debounces so
    // typing a search term doesn't fire a navigation on every keystroke.
    this.filterUrlSyncSubscription = this.currentFilter$
      .pipe(skip(1), debounceTime(300))
      .subscribe(filter => {
        this.router.navigate([], {
          relativeTo: this.route,
          queryParams: backlogFilterToQueryParams(filter),
          replaceUrl: true,
        });
      });

    // Combine cards with current filter to get filtered results
    this.filteredCards$ = combineLatest([this.allCards$, this.currentFilter$]).pipe(
      map(([cards, filter]) => this.filterService.filterCards(cards, filter))
    );

    // Update keyboard navigation service with current cards
    this.filteredCards$.subscribe(cards => {
      this.keyboardNavigationService.setCurrentCards(cards);
    });

    // Subscribe to the cards service's authoritative loading state
    this.cardsService.loading$.subscribe(loading => {
      this.loading = loading;
    });

    // Emit the source ID to remove from while dragging at least one
    // card that was picked up from a storyline/collection (a group may mix several sources)
    this.showRemoveFromSourceDropZone$ = combineLatest([
      this.dragStateService.isDragging$,
      this.dragStateService.draggedCardSources$,
      this.collectionService.collections$,
    ]).pipe(
      map(([isDragging, sources, collections]) => {
        if (!isDragging) return null;

        for (const source of Array.from(sources.values())) {
          if (source.type === 'storyline') return source.type;

          if (source.type === 'collection') {
            const targetCollection = collections.find(collection => collection._id === source.id);
            if (targetCollection && targetCollection.is_dynamic) continue;
            return source.type;
          }
        }

        return null;
      })
    );
  }

  ngAfterViewInit(): void {
    // Subscribe to panel state changes
    this.panelStateSubscription = this.panelsService.panelState$.subscribe(state => {
      const panelState = state['backlog'];
      if (panelState && this.panelCollapsed !== panelState.isCollapsed)
        this.panelCollapsed = panelState.isCollapsed;
    });

    // Scroll to selected card when it changes
    this.selectedCardId$.subscribe(selectedId => {
      if (selectedId) {
        setTimeout(() => {
          this.scrollToSelectedCard(selectedId);
        }, 0);
      }
    });

    // Register keyboard shortcuts
    this.registerKeyboardShortcuts();
  }

  ngOnDestroy(): void {
    // Unregister all keyboard shortcuts
    this.unregisterKeyboardShortcuts();
    this.panelStateSubscription?.unsubscribe();
    this.filterUrlSyncSubscription?.unsubscribe();
  }

  private registerKeyboardShortcuts(): void {
    // Arrow Down - Select first card or move to next
    this.keyboardShortcutService.registerShortcut('down', (event: KeyboardEvent) => {
      if (this.isDialogOpen()) return;
      if (!this.keyboardNavigationService.getSelectedCardId()) {
        this.keyboardNavigationService.selectFirstCard();
      } else {
        this.keyboardNavigationService.selectNextCard();
      }
    });

    // Arrow Up - Move to previous card
    this.keyboardShortcutService.registerShortcut('up', (event: KeyboardEvent) => {
      if (this.isDialogOpen()) return;
      this.keyboardNavigationService.selectPreviousCard();
    });

    // Escape - Clear selection and groups
    this.keyboardShortcutService.registerShortcut('esc', (event: KeyboardEvent) => {
      if (this.isDialogOpen()) return;
      this.keyboardNavigationService.clearSelection();
      this.dragStateService.clearGroup();
    });

    // Enter - Open selected card details
    this.keyboardShortcutService.registerShortcut('enter', (event: KeyboardEvent) => {
      if (this.isDialogOpen()) return;
      const selectedCard = this.keyboardNavigationService.getSelectedCard();
      if (selectedCard) {
        this.openCardDetailsForCard(selectedCard);
      }
    });

    // Delete - Delete selected card
    this.keyboardShortcutService.registerShortcut('del', (event: KeyboardEvent) => {
      if (this.isDialogOpen()) return;
      const cardToDelete = this.keyboardNavigationService.getSelectedCard();
      if (cardToDelete) {
        this.deleteCardKeyboard(cardToDelete);
      }
    });

    // Shift + 0-9 - Assign to storyline by index
    for (let i = 0; i <= 9; i++) {
      this.keyboardShortcutService.registerShortcut(`shift+${i}`, (event: KeyboardEvent) => {
        if (this.isDialogOpen()) return;
        const selectedCard = this.keyboardNavigationService.getSelectedCard();
        if (selectedCard) {
          const index = parseInt(event.key, 10);
          this.assignCardToStorylineByIndex(selectedCard, index);
        }
      });
    }

    // Ctrl+C - Copy grouped card(s) content. Only intercepted when cards are actually
    // grouped, so a plain text selection still copies normally via the browser.
    this.keyboardShortcutService.registerShortcut(
      'ctrl+c',
      async () => {
        const selectedCardsIds = this.dragStateService.getGroupedCardIds();
        const cards = this.cardsService.getCardsByIds(selectedCardsIds);
        if (cards.length > 0) this.cardContentFormatterService.copyMultipleCards(cards);
      },
      () => !this.isDialogOpen() && this.dragStateService.getGroupedCardIds().length > 0
    );
  }

  private unregisterKeyboardShortcuts(): void {
    this.keyboardShortcutService.unregisterShortcut('down');
    this.keyboardShortcutService.unregisterShortcut('up');
    this.keyboardShortcutService.unregisterShortcut('esc');
    this.keyboardShortcutService.unregisterShortcut('enter');
    this.keyboardShortcutService.unregisterShortcut('del');
    this.keyboardShortcutService.unregisterShortcut('ctrl+c');
    for (let i = 0; i <= 9; i++) {
      this.keyboardShortcutService.unregisterShortcut(`shift+${i}`);
    }
  }

  private isDialogOpen(): boolean {
    return (
      this.newCardDialogData !== null ||
      (this.deletedCardsDialogRef !== null && this.deletedCardsDialogRef.getState() !== 2)
    );
  }

  // TrackBy function to prevent unnecessary re-rendering of cards
  trackByCardId(index: number, card: Card): string {
    return card._id;
  }

  // Separate sticky and regular cards
  getStickyCards(cards: Card[]): Card[] {
    return cards.filter(card => card.is_sticky);
  }

  getRegularCards(cards: Card[]): Card[] {
    return cards.filter(card => !card.is_sticky);
  }

  // Filter handling
  onFilterChange(filter: BacklogFilter): void {
    this.filterSubject.next(filter);
  }

  // Get current cards for filter component
  getCurrentCards(): Observable<Card[]> {
    return this.allCards$;
  }

  // Controls
  openAddCardModal(content: string = ''): void {
    // Force-destroy any stale instance first: the DS modal has no output for
    // closes it triggers itself (Escape, click outside), so newCardDialogData
    // can be left non-null after such a close, otherwise blocking reopening.
    this.newCardDialogData = null;
    setTimeout(() => {
      this.newCardDialogData = { title: content };
    });
  }

  onNewCardConfirm(result: CardCreationWithAttachments): void {
    this.newCardDialogData = null;
    this.cardsService.addCardWithAttachments(result);
  }

  onNewCardDialogCancel(): void {
    this.newCardDialogData = null;
  }

  onCollapseChanged(event: boolean) {
    this.collapseChange.emit(event);
    this.panelCollapsed = event;
  }

  openDeletedCardsModal(): void {
    if (this.deletedCardsDialogRef && this.deletedCardsDialogRef.getState() !== 2) return;

    this.deletedCardsDialogRef = this.dialog.open(DeletedCardsDialogComponent, {
      width: '700px',
      maxWidth: '90vw',
      maxHeight: '80vh',
      data: { cardsService: this.cardsService },
    });

    this.deletedCardsDialogRef.afterClosed().subscribe(result => {
      this.deletedCardsDialogRef = null;
    });
  }

  selectAllCards(): void {
    this.dragStateService.clearGroup();
    this.filteredCards$.pipe(take(1)).subscribe(cards => {
      cards.forEach(card => this.dragStateService.addToGroup(card._id, null));
    });
  }

  toggleHoverEffect(): void {
    this.cardHoverService.toggleHoverEffect();
    this.hoverEnabled = this.cardHoverService.isHoverEnabled();
  }

  // Remove dragged cards from their originating storyline/collection when they are
  // dropped back onto the backlog. Grouped drags can mix sources, so we split by
  // source type once and then apply the matching backend action for each group.
  onRemoveFromSourceDropZoneDragOver(event: DragEvent): void {
    event.preventDefault();
    if (event.dataTransfer) event.dataTransfer.dropEffect = 'move';
  }

  onRemoveFromSourceDropZoneDragEnter(event: DragEvent): void {
    event.preventDefault();
    this.isRemoveDropZoneActive = true;
  }

  onRemoveFromSourceDropZoneDragLeave(event: DragEvent): void {
    event.preventDefault();
    this.isRemoveDropZoneActive = false;
  }

  onRemoveFromSourceDropZoneDrop(event: DragEvent): void {
    event.preventDefault();
    this.isRemoveDropZoneActive = false;

    this.removeDraggedCardsFromTheirSources(this.dragStateService.getDraggedCardSources());
    this.dragStateService.stopDragging();
  }

  private removeDraggedCardsFromTheirSources(
    sources: Map<string, { type: string; id: string }>
  ): void {
    const cardIdsByStoryline = new Map<string, string[]>();
    const collectionCardIds: string[] = [];

    const dynamicCollectionIds = new Set(
      this.collectionService
        .getCollections()
        .filter(collection => collection.is_dynamic)
        .map(collection => collection._id)
    );

    sources.forEach((source, cardId) => {
      if (source.type === 'storyline') {
        const cardIds = cardIdsByStoryline.get(source.id) ?? [];
        cardIds.push(cardId);
        cardIdsByStoryline.set(source.id, cardIds);
        return;
      }

      if (source.type === 'collection' && !dynamicCollectionIds.has(source.id)) {
        collectionCardIds.push(cardId);
      }
    });

    cardIdsByStoryline.forEach((cardIds, storylineId) => {
      this.storylineService.removeCardsFromStoryline(storylineId, cardIds);
    });

    if (collectionCardIds.length > 0) {
      this.cardsService.setCardsCollection(collectionCardIds, null);
    }
  }

  private scrollToSelectedCard(cardId: string): void {
    const element = document.getElementById(`card-${cardId}`);

    if (element) {
      element.scrollIntoView({
        behavior: 'smooth',
        block: 'nearest',
        inline: 'nearest',
      });
    }
  }

  private openCardDetailsForCard(card: Card): void {
    this.cardDetailDialogService.openCardDetailDialog(
      card,
      this.cardsService,
      this.storylineService
    );
  }

  private deleteCardKeyboard(card: Card): void {
    this.keyboardNavigationService.selectNextCard();
    this.cardsService.deleteCard(card._id);
  }

  private assignCardToStorylineByIndex(card: Card, index: number): void {
    // Get all available storylines and toggle the card in the one at the given index
    this.storylineService
      .getAllStorylines()
      .pipe(take(1))
      .subscribe(storylines => {
        if (index > 0 && index <= storylines.length) {
          const storylineId = storylines[index - 1].id;
          const storyline = storylines[index - 1];

          // Check if card is already in this storyline
          const isInStoryline = storyline.cards.some(c => c._id === card._id);

          if (isInStoryline) {
            // Remove card from storyline
            this.storylineService.removeCardFromStoryline(storylineId, card._id);
          } else {
            // Add card to storyline
            this.storylineService.addCardToStoryline(storylineId, card, this.cardsService);
          }
        }
      });
  }
}
