import { CommonModule } from '@angular/common';
import { SharedMaterialModule } from '../../../../shared/shared-material.module';
import {
  OnInit,
  OnDestroy,
  Component,
  inject,
  model,
  signal,
  HostListener,
  Output,
  EventEmitter,
} from '@angular/core';
import { combineLatest, Observable } from 'rxjs';
import { map } from 'rxjs/operators';
import { MatDialog } from '@angular/material/dialog';
import { MatSnackBar } from '@angular/material/snack-bar';
import { KeyboardShortcutService } from '../../../../services/keyboard-shortcut.service';
import { DragStateService } from '../../../../services/drag-state.service';
import { CollectionService } from '../../../../services/collections.service';
import { CardsService } from '../../../../services/cards.service';
import { BacklogFilterService } from '../../../../services/backlog-filter.service';
import { Card } from '../../../../models/card';
import { DynamicCollectionFilters } from '../../../../models/backlog-filter';
import { CounterComponent } from '../../../../components/counter/counter.component';
import { CardComponent } from '../../../../components/card/card.component';
import {
  CreateCollectionDialogComponent,
  CreateCollectionDialogResult,
} from '../../../../components/create-collection-dialog/create-collection-dialog.component';
import { RenameCollectionDialogComponent } from '../../../../components/rename-collection-dialog/rename-collection-dialog.component';
import { EditCollectionFiltersDialogComponent } from '../../../../components/edit-collection-filters-dialog/edit-collection-filters-dialog.component';
import { ConfirmDialogComponent } from '../../../../shared/components/confirm-dialog/confirm-dialog.component';
import { Collection } from '../../../../models/organizations';
import { CollapsiblePanelComponent } from '../../../../components/collapsible-panel/collapsible-panel.component';
import { TranslateService } from '@ngx-translate/core';
import {
  IconButtonComponent,
  DropdownDirective,
  DropdownTriggerDirective,
  DropdownMenuComponent,
  DropdownItemConfig,
} from '@design-system-rte/angular';

@Component({
  selector: 'app-collections',
  imports: [
    SharedMaterialModule,
    CommonModule,
    CardComponent,
    CounterComponent,
    CollapsiblePanelComponent,
    IconButtonComponent,
    DropdownDirective,
    DropdownTriggerDirective,
    DropdownMenuComponent,
  ],
  templateUrl: './collections.component.html',
  styleUrl: './collections.component.scss',
})
export class CollectionsComponent implements OnInit, OnDestroy {
  // Cards data
  cards: Card[] = [];

  // Form data
  collections: Collection[] = [];

  // Drag and drop state
  dragOverPosition: string | null = null;
  isDragging$: Observable<boolean>;
  draggedCardDynamicCollectionIds$: Observable<Set<string>>;

  // Individually folded collections
  collapsedCollectionIds: Set<string> = new Set();

  // Id of the collection whose kebab menu is currently open. The dropdown is
  // driven in controlled mode (rteDropdownAutoOpen="false") so that clicking
  // the trigger again toggles it closed instead of just reopening it.
  openCollectionMenuId: string | null = null;

  // Cache for menu items to prevent infinite change detection
  private menuItemsCache = new Map<string, DropdownItemConfig[]>();

  // Event emitters
  @Output() createCard = new EventEmitter<{
    content: string;
  }>();
  @Output() collapseChange = new EventEmitter<boolean>();

  private newCardShortcut = 'ctrl+n, command+n, c, q, space';

  // Constructor and functions
  constructor(
    private collectionService: CollectionService,
    private CardsService: CardsService,
    private keyboardShortcutService: KeyboardShortcutService,
    private dialog: MatDialog,
    private snackBar: MatSnackBar,
    private dragStateService: DragStateService,
    private translate: TranslateService,
    private backlogFilterService: BacklogFilterService
  ) {
    this.isDragging$ = this.dragStateService.isDragging$;

    // Subscribe to cards changes
    this.CardsService.cards$.subscribe(cards => {
      this.cards = cards;
    });

    // Subscribe to collections changes
    this.collectionService.collections$.subscribe(collections => {
      this.collections = collections;
    });

    this.draggedCardDynamicCollectionIds$ = combineLatest([
      this.collectionService.collections$,
      this.dragStateService.draggedCardIds$,
      this.CardsService.cards$,
    ]).pipe(
      map(([collections, draggedCardIds, allCards]) => {
        const collectionIds = new Set<string>();
        if (draggedCardIds.size === 0) return collectionIds;

        collections.forEach(collection => {
          if (!collection.is_dynamic || !collection.filters) return;

          const matchingCardIds = new Set(
            this.backlogFilterService
              .dynamicCollectionCards(allCards, collection.filters)
              .map(card => card._id)
          );

          const allDraggedCardsAlreadyInCollection = Array.from(draggedCardIds).every(cardId =>
            matchingCardIds.has(cardId)
          );

          if (allDraggedCardsAlreadyInCollection) {
            collectionIds.add(collection._id);
          }
        });

        return collectionIds;
      })
    );
  }

  ngOnInit() {
    this.collections = this.collectionService.getCollections();

    // Register shortcuts to open the new card dialog
    this.keyboardShortcutService.registerShortcut(this.newCardShortcut, () =>
      this.openAddCardModal()
    );
  }

  ngOnDestroy() {
    // Clean up shortcuts when component is destroyed
    this.keyboardShortcutService.unregisterShortcut(this.newCardShortcut);
    this.menuItemsCache.clear();
  }

  // TrackBy function to prevent unnecessary re-rendering of cards
  trackByCardId(index: number, card: Card): string {
    return card._id;
  }

  getCardFromCollection(collection: Collection): Card[] {
    if (collection.is_dynamic) return this.getDynamicCollectionCards(collection);

    return this.cards
      .filter(card => card.collection_id === collection._id)
      .sort((a, b) => {
        // Sort by position first, then by timestamp (newest first) for cards with same position
        if (a.position !== b.position) return a.position - b.position;

        return new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime();
      });
  }

  // Cards displayed in a dynamic collection are computed from its filters, not from
  // an explicit collection_id, so they move in and out automatically as cards change.
  // The filters also carry the display order (e.g. most urgent deadline first).
  private getDynamicCollectionCards(collection: Collection): Card[] {
    if (!collection.filters) return [];
    return this.backlogFilterService.dynamicCollectionCards(this.cards, collection.filters);
  }

  // Handle drag
  onDragEnter(event: DragEvent, collection: Collection): void {
    if (collection.is_dynamic) return;
    event.preventDefault();
    (event.target as HTMLElement).classList.add('drag-over');
  }

  onDragOver(event: DragEvent, collection: Collection) {
    if (collection.is_dynamic) return;
    event.preventDefault();
    event.stopPropagation();
    if (event.dataTransfer) event.dataTransfer.dropEffect = 'move';
  }

  onDragOverPosition(event: DragEvent, collection: Collection, position: number): void {
    if (collection.is_dynamic) return;
    event.preventDefault();
    event.stopPropagation();

    if (event.dataTransfer) event.dataTransfer.dropEffect = 'move';

    this.dragOverPosition = `${collection._id}-${position}`;
  }

  onDropInCollection(event: DragEvent, collection: Collection): void {
    if (collection.is_dynamic) return;
    event.preventDefault();
    event.stopPropagation();
    this.dragOverPosition = null;

    if (event.dataTransfer) {
      const cardData = event.dataTransfer.getData('application/json');

      if (!cardData) return;

      try {
        const data = JSON.parse(cardData);
        const collectionCards = this.getCardFromCollection(collection);
        let newPosition = collectionCards.length; // Add to end

        // Check if it's a list of card IDs (grouped selection) or a single card
        if (Array.isArray(data)) {
          // Multiple cards: use batch move
          this.CardsService.moveCardsToPosition(data, collection, newPosition);
        } else if (data._id) {
          // Single card object
          this.CardsService.moveCardToPosition(data._id, collection, newPosition);
        }
      } catch (e) {
        console.error('Error parsing card data:', e);
      }
    }

    this.onDragLeave(event);
    this.dragStateService.stopDragging();
  }

  onDropAtPosition(event: DragEvent, collection: Collection, position: number): void {
    if (collection.is_dynamic) return;
    event.preventDefault();
    event.stopPropagation();
    this.dragOverPosition = null;

    if (event.dataTransfer) {
      const cardData = event.dataTransfer.getData('application/json');
      if (!cardData) return;

      try {
        const data = JSON.parse(cardData);

        // Check if it's a list of card IDs (grouped selection) or a single card
        if (Array.isArray(data)) {
          // Multiple cards: use batch move
          this.CardsService.moveCardsToPosition(data, collection, position);
        } else if (data._id) {
          // Single card object
          this.CardsService.moveCardToPosition(data._id, collection, position);
        }
      } catch (e) {
        console.error('Error parsing card data:', e);
      }
    }

    this.onDragLeave(event);
    this.dragStateService.stopDragging();
  }

  // Handle drag leave event to remove visual feedback
  @HostListener('dragleave', ['$event'])
  onDragLeave(event: DragEvent): void {
    if (event.target && event.target instanceof HTMLElement) {
      // Clear drag over position when leaving the component
      this.dragOverPosition = null;

      const target = event.target.closest('.card-list') as HTMLElement;
      if (target) target.classList.remove('drag-over');
    }
  }

  openAddCardModal(content: string = ''): void {
    // Emit event to parent component
    this.createCard.emit({ content });
  }

  // Context menu methods
  getCollectionMenuItems(collection: Collection): DropdownItemConfig[] {
    const cardCount = this.getCardFromCollection(collection).length;
    const cacheKey = `${collection._id}:${collection.is_dynamic}:${cardCount > 0}`;

    // Return cached items if available
    if (this.menuItemsCache.has(cacheKey)) {
      return this.menuItemsCache.get(cacheKey)!;
    }

    const items: DropdownItemConfig[] = [
      {
        id: `rename-${collection._id}`,
        label: this.translate.instant('collections.renameAction'),
        leftIcon: 'edit',
      },
    ];

    if (collection.is_dynamic) {
      items.push({
        id: `edit-filters-${collection._id}`,
        label: this.translate.instant('collections.editFiltersAction'),
        leftIcon: 'tune',
      });
    }

    if (cardCount > 0) {
      items.push({
        id: `select-all-${collection._id}`,
        label: this.translate.instant('collections.selectAllAction'),
        leftIcon: 'checkbox',
      });
    }

    // Separate the destructive delete action from the rest of the menu
    items[items.length - 1].hasSeparator = true;

    items.push({
      id: `delete-${collection._id}`,
      label: this.translate.instant('collections.deleteAction'),
      leftIcon: 'delete',
    });

    // Cache the items
    this.menuItemsCache.set(cacheKey, items);
    return items;
  }

  onCollectionMenuEvent(event: any, collection: Collection): void {
    const itemId = event?.id || event?.item?.id;
    if (!itemId) return;

    if (itemId.startsWith('rename-')) this.renameCollection(collection);
    else if (itemId.startsWith('edit-filters-')) this.editCollectionFilters(collection);
    else if (itemId.startsWith('select-all-')) this.selectAllInCollection(collection);
    else if (itemId.startsWith('delete-')) this.deleteCollection(collection);
  }

  toggleCollectionMenu(collection: Collection): void {
    this.openCollectionMenuId = this.openCollectionMenuId === collection._id ? null : collection._id;
  }

  onCollectionMenuClosed(): void {
    this.openCollectionMenuId = null;
  }

  isCollectionCollapsed(collectionId: string): boolean {
    return this.collapsedCollectionIds.has(collectionId);
  }

  toggleCollectionCollapse(collectionId: string): void {
    if (this.collapsedCollectionIds.has(collectionId)) {
      this.collapsedCollectionIds.delete(collectionId);
    } else {
      this.collapsedCollectionIds.add(collectionId);
    }
  }

  openCreateCollectionDialog(): void {
    const dialogRef = this.dialog.open(CreateCollectionDialogComponent, {
      width: '480px',
      data: { existingCollections: this.collections },
    });

    dialogRef.afterClosed().subscribe(async (result: CreateCollectionDialogResult) => {
      if (result?.name && this.CardsService.workspaceId) {
        try {
          await this.collectionService.createCollection(
            this.CardsService.workspaceId,
            result.name,
            result.isDynamic ? { filters: result.filters! } : undefined
          );
          this.snackBar.open(
            this.translate.instant('collections.createSuccess', { name: result.name }),
            this.translate.instant('common.close'),
            {
              duration: 3000,
            }
          );
        } catch (error) {
          this.snackBar.open(
            this.translate.instant('collections.createError'),
            this.translate.instant('common.close'),
            {
              duration: 3000,
            }
          );
        }
      }
    });
  }

  editCollectionFilters(collection: Collection): void {
    if (!collection || !this.CardsService.workspaceId) return;

    const dialogRef = this.dialog.open(EditCollectionFiltersDialogComponent, {
      width: '480px',
      data: { collection },
    });

    dialogRef.afterClosed().subscribe(async (filters: DynamicCollectionFilters | undefined) => {
      if (filters && this.CardsService.workspaceId) {
        try {
          await this.collectionService.updateCollection(
            this.CardsService.workspaceId,
            collection._id,
            {
              filters,
            }
          );
          this.snackBar.open(
            this.translate.instant('collections.editFiltersSuccess', { name: collection.name }),
            this.translate.instant('common.close'),
            {
              duration: 3000,
            }
          );
        } catch (error) {
          this.snackBar.open(
            this.translate.instant('collections.editFiltersError'),
            this.translate.instant('common.close'),
            {
              duration: 3000,
            }
          );
        }
      }
    });
  }

  selectAllInCollection(collection: Collection): void {
    if (!collection) return;

    this.dragStateService.clearGroup();
    for (const card of this.getCardFromCollection(collection)) {
      this.dragStateService.addToGroup(card._id, null);
    }
  }

  renameCollection(collection: Collection): void {
    if (!collection || !this.CardsService.workspaceId) return;

    const dialogRef = this.dialog.open(RenameCollectionDialogComponent, {
      width: '400px',
      data: {
        collection: collection,
        existingCollections: this.collections,
      },
    });

    dialogRef.afterClosed().subscribe(async (newCollectionName: string) => {
      if (newCollectionName && this.CardsService.workspaceId) {
        try {
          await this.collectionService.updateCollection(
            this.CardsService.workspaceId,
            collection._id,
            { name: newCollectionName }
          );
          this.snackBar.open(
            this.translate.instant('collections.renameSuccess', { name: newCollectionName }),
            this.translate.instant('common.close'),
            {
              duration: 3000,
            }
          );
        } catch (error) {
          this.snackBar.open(
            this.translate.instant('collections.renameError'),
            this.translate.instant('common.close'),
            {
              duration: 3000,
            }
          );
        }
      }
    });
  }

  deleteCollection(collection: Collection): void {
    if (!collection || !this.CardsService.workspaceId) return;

    let confirmMessage = this.translate.instant('collections.deleteConfirm', {
      name: collection.name,
    });

    // Dynamic collections don't own cards (membership is filter-based), so deleting one
    // never moves cards back to the backlog.
    if (!collection.is_dynamic) {
      const cardsInCollection = this.getCardFromCollection(collection);
      if (cardsInCollection.length > 0)
        confirmMessage += ` ${this.translate.instant('collections.deleteMoveBacklog', {
          count: cardsInCollection.length,
        })}`;
    }

    const dialogRef = this.dialog.open(ConfirmDialogComponent, {
      data: {
        title: this.translate.instant('collections.deleteTitle'),
        message: confirmMessage,
        confirmButtonText: this.translate.instant('common.delete'),
        cancelButtonText: this.translate.instant('common.cancel'),
      },
    });

    dialogRef.afterClosed().subscribe(async (confirmed: boolean) => {
      if (confirmed && this.CardsService.workspaceId) {
        try {
          await this.collectionService.deleteCollection(this.CardsService.workspaceId, collection);
          this.snackBar.open(
            this.translate.instant('collections.deleteSuccess', { name: collection.name }),
            this.translate.instant('common.close'),
            {
              duration: 3000,
            }
          );
        } catch (error) {
          this.snackBar.open(
            this.translate.instant('collections.deleteError'),
            this.translate.instant('common.close'),
            {
              duration: 3000,
            }
          );
        }
      }
    });
  }
}
