import {
  Component,
  OnInit,
  OnDestroy,
  inject,
  Output,
  EventEmitter,
  ChangeDetectionStrategy,
  ChangeDetectorRef,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { Observable, map, combineLatest, take, BehaviorSubject, Subscription } from 'rxjs';
import { SharedMaterialModule } from '../../../../shared/shared-material.module';
import { StorylineService } from '../../../../services/storyline.service';
import { CardsService } from '../../../../services/cards.service';

import { Storyline } from '../../../../models/storyline';
import { Card, CardCreationWithAttachments } from '../../../../models/card';
import { copyTextToClipboard } from '../../../../utils/clipboard';
import { BacklogFilterService } from '../../../../services/backlog-filter.service';
import { CardComponent } from '../../../../components/card/card.component';
import { CounterComponent } from '../../../../components/counter/counter.component';
import { MatDialog } from '@angular/material/dialog';
import { MatSnackBar } from '@angular/material/snack-bar';
import { AddStorylineDialogComponent } from './add-storyline-dialog/add-storyline-dialog.component';
import { RenameStorylineDialogComponent } from '../../../../components/rename-storyline-dialog/rename-storyline-dialog.component';
import { NewCardDialogComponent } from '../new-card-dialog/new-card-dialog.component';
import { ConfirmDialogComponent } from '../../../../shared/components/confirm-dialog/confirm-dialog.component';
import { CollapsiblePanelComponent } from '../../../../components/collapsible-panel/collapsible-panel.component';
import { WorkspacePanelsService } from '../../../../services/resizable-panels.service';
import {
  IconButtonComponent,
  IconComponent,
  ButtonComponent as RteButtonComponent,
  DropdownDirective,
  DropdownTriggerDirective,
  DropdownMenuComponent,
  DropdownItemConfig,
} from '@design-system-rte/angular';
import { StorylineVisibilityService } from '../../../../services/storyline-visibility.service';
import { TimelineFilterService } from '../../../../services/timeline-filter.service';
import { DragStateService } from '../../../../services/drag-state.service';
import { TranslateService } from '@ngx-translate/core';
import { EDITION } from '@edition';
import { StorylineView } from '../../../../edition/edition.model';

// Filter state for storylines (only search text)
interface StorylineFilter {
  searchText: string;
}

const defaultStorylineFilter: StorylineFilter = { searchText: '' };

@Component({
  selector: 'app-storyline',
  imports: [
    CommonModule,
    SharedMaterialModule,
    CardComponent,
    CounterComponent,
    CollapsiblePanelComponent,
    IconButtonComponent,
    IconComponent,
    RteButtonComponent,
    DropdownDirective,
    DropdownTriggerDirective,
    DropdownMenuComponent,
    RenameStorylineDialogComponent,
    NewCardDialogComponent,
  ],
  templateUrl: './storyline.component.html',
  styleUrl: './storyline.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class StorylineComponent implements OnInit, OnDestroy {
  public storylines$: Observable<Storyline[]>;
  public filteredStorylines$: Observable<Storyline[]>;
  public allCards$: Observable<Card[]>;
  public filteredCards$: Observable<Card[]>;
  public isCardListDragOver = false;
  panelCollapsed = false;

  // Shown as a full-size overlay on each storyline while dragging any card, so it
  // can be dropped anywhere on the storyline to add it, mirroring the backlog's
  // "remove from storyline" drop zone.
  isDragging$: Observable<boolean>;

  // Ids of storylines that already contain every one of the currently dragged
  // cards. Their drop zone overlay is shown disabled, since dropping there again
  // wouldn't do anything. A storyline containing only some of the dragged cards
  // stays available, since the drop would still add the missing ones.
  draggedCardStorylineIds$: Observable<Set<string>>;

  // Cache for menu items to prevent infinite change detection
  private menuItemsCache = new Map<string, any[]>();

  // Filter state
  private filterSubject = new BehaviorSubject<StorylineFilter>(defaultStorylineFilter);
  currentFilter$ = this.filterSubject.asObservable();

  // Use shared visibility service for closed/ongoing toggles
  showOngoing$: Observable<boolean>;
  showClosed$: Observable<boolean>;

  // Counter observables
  closedCount$: Observable<number>;
  ongoingCount$: Observable<number>;

  // Event emitters
  @Output() collapseChange = new EventEmitter<boolean>();

  // Storyline currently being renamed, drives the rename dialog's *ngIf
  renamingStoryline: Storyline | null = null;
  renamingStorylineExisting: Storyline[] = [];

  // Storyline a new card is being created from, drives the new-card dialog's *ngIf
  creatingCardInStoryline: Storyline | null = null;

  // Other views of a storyline the edition provides (e.g. a summary), shown instead of its cards
  readonly storylineViews: StorylineView[] = EDITION.storylineViews ?? [];
  // Per view, the ids of the storylines whose view is being updated
  readonly viewBusyIds: Record<string, Observable<ReadonlySet<string>>> = Object.fromEntries(
    this.storylineViews.filter(view => view.busyIds).map(view => [view.id, view.busyIds!()])
  );
  // Id of the view each storyline shows instead of its cards. Kept by storyline id
  // because filteredStorylines$ rebuilds the Storyline objects on every emission.
  private activeViewIds = new Map<string, string>();

  // Id of the storyline whose kebab menu is currently open. The dropdown is
  // driven in controlled mode (rteDropdownAutoOpen="false") so that clicking
  // the trigger again toggles it closed instead of just reopening it.
  openStorylineMenuId: string | null = null;

  private dialog = inject(MatDialog);
  private snackBar = inject(MatSnackBar);
  private visibilityService = inject(StorylineVisibilityService);
  private timelineFilterService = inject(TimelineFilterService);
  private dragStateService = inject(DragStateService);
  private translate = inject(TranslateService);
  private cdr = inject(ChangeDetectorRef);

  constructor(
    public storylineService: StorylineService,
    private cardsService: CardsService,
    private backlogFilterService: BacklogFilterService
  ) {
    this.storylines$ = this.storylineService.getAllStorylines();

    this.isDragging$ = this.dragStateService.isDragging$;

    this.draggedCardStorylineIds$ = combineLatest([
      this.storylines$,
      this.dragStateService.draggedCardIds$,
    ]).pipe(
      map(([storylines, draggedCardIds]) => {
        const storylineIds = new Set<string>();
        if (draggedCardIds.size === 0) return storylineIds;
        storylines.forEach(storyline => {
          const storylineCardIds = new Set(storyline.cards.map(card => card._id));
          const allDraggedCardsAlreadyIn = Array.from(draggedCardIds).every(id =>
            storylineCardIds.has(id)
          );
          if (allDraggedCardsAlreadyIn) {
            storylineIds.add(storyline.id);
          }
        });
        return storylineIds;
      })
    );

    // Get all cards from all storylines for the filter
    this.allCards$ = this.storylines$.pipe(map(storylines => storylines.flatMap(s => s.cards)));

    // Setup counter observables
    this.closedCount$ = this.storylines$.pipe(
      map(storylines => storylines.filter(s => s.closed).length)
    );

    this.ongoingCount$ = this.storylines$.pipe(
      map(storylines => storylines.filter(s => !s.closed).length)
    );

    // Use visibility service observables
    this.showOngoing$ = this.visibilityService.showOngoing$;
    this.showClosed$ = this.visibilityService.showClosed$;

    // Apply filters to storylines
    this.filteredStorylines$ = combineLatest([
      this.storylines$,
      this.currentFilter$,
      this.showOngoing$,
      this.showClosed$,
    ]).pipe(
      map(([storylines, filter, showOngoing, showClosed]) => {
        // Filter to show storylines based on independent toggles
        const activeStorylines = storylines.filter(
          s => (showOngoing && !s.closed) || (showClosed && s.closed)
        );

        // Ensure closed storylines are placed at the end while preserving original index order
        const orderedStorylines = activeStorylines.slice().sort((a, b) => {
          if (a.closed === b.closed) return a.index - b.index;
          return a.closed ? 1 : -1;
        });

        // Apply filters to each storyline's cards
        return orderedStorylines
          .map(storyline => {
            // Filter cards by search text
            let filteredCards = storyline.cards;
            if (filter.searchText && filter.searchText.trim()) {
              const searchTerm = filter.searchText.toLowerCase().trim();
              filteredCards = storyline.cards.filter(card =>
                card.title.toLowerCase().includes(searchTerm)
              );
            }

            // Sort cards by timestamp (least recent at top, most recent at bottom)
            filteredCards = [...filteredCards].sort(
              (a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime()
            );

            // Create a new storyline object with filtered and sorted cards
            const storylineObj = new Storyline(
              storyline.id,
              storyline.index,
              storyline.name,
              filteredCards,
              storyline.closed,
              storyline.colorIndex,
              storyline.content
            );
            storylineObj.color = storyline.color;
            storylineObj.totalCardsCount = storyline.cards.length;
            return storylineObj;
          })
          .filter(storyline => {
            // Hide storylines that have no filtered cards (unless they originally had no cards)
            // Hide the empty storylines if the filter is about the cards title
            const hasAnyCards =
              orderedStorylines.find(s => s.id === storyline.id)?.cards.length ?? 0 > 0;
            const hasFilteredCards = storyline.cards.length > 0;
            const hasTitleFilter = filter.searchText && filter.searchText.trim() !== '';
            return (!hasTitleFilter && !hasAnyCards) || hasFilteredCards;
          });
      })
    );

    // Observable for filtered cards - apply title filter
    this.filteredCards$ = combineLatest([this.allCards$, this.currentFilter$]).pipe(
      map(([cards, filter]) => {
        if (!filter.searchText.trim()) return cards;
        const searchTerm = filter.searchText.toLowerCase().trim();
        return cards.filter(card => card.title.toLowerCase().includes(searchTerm));
      })
    );
  }

  private panelsService = inject(WorkspacePanelsService);
  private panelStateSubscription?: Subscription;
  private searchTextSubscription?: Subscription;
  private draggedCardStorylineIdsSubscription?: Subscription;

  // Kept in sync with draggedCardStorylineIds$ for synchronous reads from the
  // native drag event handlers below.
  private draggedCardStorylineIdsSnapshot = new Set<string>();

  ngOnInit(): void {
    // Subscribe to panel state changes
    this.panelStateSubscription = this.panelsService.panelState$.subscribe(state => {
      const panelState = state['storyline'];
      if (panelState && this.panelCollapsed !== panelState.isCollapsed)
        this.panelCollapsed = panelState.isCollapsed;
    });

    // Subscribe to backlog filter changes (search text)
    this.searchTextSubscription = this.backlogFilterService.searchText$.subscribe(searchText => {
      this.filterSubject.next({ searchText });
    });

    this.draggedCardStorylineIdsSubscription = this.draggedCardStorylineIds$.subscribe(
      storylineIds => {
        this.draggedCardStorylineIdsSnapshot = storylineIds;
      }
    );
  }

  ngOnDestroy(): void {
    this.panelStateSubscription?.unsubscribe();
    this.searchTextSubscription?.unsubscribe();
    this.draggedCardStorylineIdsSubscription?.unsubscribe();
    this.menuItemsCache.clear();
  }

  // Handle Drag and Drop
  onDragOver(event: DragEvent, storyline: Storyline): void {
    if (this.draggedCardStorylineIdsSnapshot.has(storyline.id)) return;
    event.preventDefault();
    event.dataTransfer!.dropEffect = 'move';
  }

  onDragEnter(event: DragEvent, storyline: Storyline): void {
    if (this.draggedCardStorylineIdsSnapshot.has(storyline.id)) return;
    event.preventDefault();
    (event.target as HTMLElement).classList.add('drag-over');
  }

  onDragLeave(event: DragEvent, storyline: Storyline): void {
    event.preventDefault();
    (event.target as HTMLElement).classList.remove('drag-over');
  }

  onDrop(event: DragEvent, storyline: Storyline): void {
    if (this.draggedCardStorylineIdsSnapshot.has(storyline.id)) return;
    event.preventDefault();
    (event.target as HTMLElement).classList.remove('drag-over');

    try {
      const cardData = event.dataTransfer?.getData('application/json');
      if (cardData) {
        const data = JSON.parse(cardData);

        // Check if it's a list of card IDs (grouped selection) or a single card
        if (Array.isArray(data)) {
          // Multiple cards: add all to storyline
          this.storylineService.addCardsToStoryline(storyline.id, data, this.cardsService);
        } else if (data._id) {
          // Single card object
          this.storylineService.addCardToStoryline(storyline.id, data, this.cardsService);
        }

        // Trigger spin animation at the drop target location
        const storylineDiv = document.querySelector(`.storyline[data-id="${storyline.id}"]`);
        if (storylineDiv) {
          storylineDiv.classList.add('spinning');
          setTimeout(() => {
            storylineDiv.classList.remove('spinning');
          }, 300);
        }
      }
    } catch (error) {
      console.error('Error parsing dropped card data:', error);
    }
  }

  trackByStorylineId(index: number, storyline: Storyline): string {
    return storyline.id;
  }

  // List cards
  trackByCardId(index: number, card: Card): string {
    return card._id;
  }

  // Controls
  openAddStorylineModal(title: string = '', description: string = ''): void {
    if (!this.storylineService.hasCapacityForNewStoryline()) {
      this.snackBar.open(
        this.translate.instant('storylinePanel.maxReachedTooltip', {
          max: this.storylineService.maxStorylines,
        }),
        this.translate.instant('common.close'),
        { duration: 3000 }
      );
      return;
    }

    const dialogRef = this.dialog.open(AddStorylineDialogComponent, {
      data: { title: title, description: description },
      width: '500px',
    });

    dialogRef.afterClosed().subscribe(result => {
      if (result) {
        // Handle the creation of the storyline
        this.storylineService.addStoryline(result.name, result.colorIndex, undefined, message => {
          this.snackBar.open(message, this.translate.instant('common.close'), { duration: 3000 });
        });
      }
    });
  }

  // Context menu methods
  getStorylineMenuItems(storyline: Storyline): DropdownItemConfig[] {
    // Cache key includes the closed state so that closing/reopening a storyline
    // (which happens asynchronously, after this getter may already have re-run
    // and re-cached the pre-change items) always resolves to the right items
    // instead of a stale cached entry from before the change.
    const cacheKey = this.menuItemsCacheKey(storyline);

    // Return cached items if available
    if (this.menuItemsCache.has(cacheKey)) {
      return this.menuItemsCache.get(cacheKey)!;
    }

    const activeView = this.activeView(storyline);
    const items: DropdownItemConfig[] = [
      {
        id: `timeline-${storyline.id}`,
        label: this.translate.instant('storylinePanel.seeInTimeline'),
        leftIcon: 'view-timeline',
        disabled: storyline.cards.length === 0,
      },
      ...this.storylineViews.map(
        (view, index): DropdownItemConfig => ({
          id: `view:${view.id}:${storyline.id}`,
          label: this.translate.instant(
            view === activeView ? 'storylinePanel.showCards' : view.labelKey
          ),
          leftIcon: view.icon,
          disabled: !view.available(storyline),
          hasSeparator: index === 0,
        })
      ),
      {
        id: `create-card-${storyline.id}`,
        label: this.translate.instant('storylinePanel.createCardAction'),
        leftIcon: 'add',
        hasSeparator: true,
      },
      {
        id: `rename-${storyline.id}`,
        label: this.translate.instant('storylinePanel.renameAction'),
        leftIcon: 'edit',
      },
      {
        id: `copy-content-${storyline.id}`,
        label: this.translate.instant('storylinePanel.copyContentAction'),
        leftIcon: 'copy',
        disabled: storyline.cards.length === 0,
      },
    ];

    if (!storyline.closed) {
      items.push({
        id: `close-${storyline.id}`,
        label: this.translate.instant('storylinePanel.closeAction'),
        leftIcon: 'check-circle',
        hasSeparator: true,
      });
    } else {
      items.push({
        id: `reopen-${storyline.id}`,
        label: this.translate.instant('storylinePanel.reopenAction'),
        leftIcon: 'undo',
        hasSeparator: true,
      });
    }

    items.push({
      id: `delete-${storyline.id}`,
      label: this.translate.instant('common.delete'),
      leftIcon: 'delete',
    });

    // Cache the items
    this.menuItemsCache.set(cacheKey, items);
    return items;
  }

  // Includes every state the menu items depend on, so a change to any of them
  // resolves to freshly built items rather than a stale cached entry
  private menuItemsCacheKey(storyline: Storyline): string {
    return [
      storyline.id,
      storyline.closed,
      storyline.cards.length > 0,
      ...this.storylineViews.map(view => view.available(storyline)),
      this.activeView(storyline)?.id,
    ].join(':');
  }

  onStorylineMenuEvent(event: any, storyline: Storyline): void {
    const itemId = event?.id || event?.item?.id;
    if (!itemId) return;

    if (itemId.startsWith('create-card-')) this.openCreateCardDialog(storyline);
    else if (itemId.startsWith('rename-')) this.renameStoryline(storyline);
    else if (itemId.startsWith('copy-content-')) this.copyStorylineContent(storyline);
    else if (itemId.startsWith('timeline-')) this.seeStorylineInTimeline(storyline);
    else if (itemId.startsWith('view:')) {
      const view = this.storylineViews.find(v => v.id === itemId.split(':')[1]);
      if (view) this.toggleView(storyline, view);
    } else if (itemId.startsWith('close-')) this.closeStoryline(storyline);
    else if (itemId.startsWith('reopen-')) this.reopenStoryline(storyline);
    else if (itemId.startsWith('delete-')) this.deleteStoryline(storyline);
  }

  toggleStorylineMenu(storyline: Storyline): void {
    this.openStorylineMenuId = this.openStorylineMenuId === storyline.id ? null : storyline.id;
  }

  onStorylineMenuClosed(): void {
    this.openStorylineMenuId = null;
  }

  // Kanban columns for the "Copy content" action, in display order. Only todo
  // cards carry a meaningful status (see Card.isPastDeadline) — info cards get
  // their own column instead of being lumped into "Ongoing".
  private readonly kanbanColumns: {
    id: string;
    labelKey: string;
    matches: (card: Card) => boolean;
  }[] = [
    {
      id: 'ongoing',
      labelKey: 'cards.menu.statusOngoing',
      matches: card => card.type === 'todo' && card.status === 'ongoing',
    },
    {
      id: 'done',
      labelKey: 'cards.menu.statusDone',
      matches: card => card.type === 'todo' && card.status === 'done',
    },
    {
      id: 'info',
      labelKey: 'cards.menu.typeInfo',
      matches: card => card.type === 'info',
    },
  ];

  // Copy the storyline's cards to the clipboard as Mermaid kanban diagram text
  // (https://mermaid.js.org/syntax/kanban.html), grouped by card status.
  // Uses the unfiltered storyline data, same reasoning as seeStorylineInTimeline.
  copyStorylineContent(storyline: Storyline): void {
    if (!storyline) return;

    this.storylines$.pipe(take(1)).subscribe(async storylines => {
      const current = storylines.find(s => s.id === storyline.id);
      if (!current || current.cards.length === 0) return;

      const mermaidKanban = this.buildMermaidKanban(current);
      const success = await copyTextToClipboard(mermaidKanban);
      this.snackBar.open(
        this.translate.instant(success ? 'storylinePanel.copyContentSuccess' : 'common.copyError'),
        this.translate.instant('common.close'),
        { duration: success ? 2000 : 3000 }
      );
    });
  }

  private buildMermaidKanban(storyline: Storyline): string {
    const lines = [`%% Storyline: ${storyline.name}`, 'kanban'];
    let taskIndex = 0;

    for (const column of this.kanbanColumns) {
      const cards = storyline.cards.filter(column.matches);
      if (cards.length === 0) continue;

      lines.push(`  ${column.id}${this.mermaidLabel(this.translate.instant(column.labelKey))}`);
      for (const card of cards) {
        lines.push(`    task${++taskIndex}${this.mermaidLabel(this.cardLabelText(card))}`);
      }
    }

    return lines.join('\n');
  }

  // Card label as "[@tag1, @tag2] Title", matching the tag notation already
  // used by CardContentFormatterService so it also parses as plain tags elsewhere
  private cardLabelText(card: Card): string {
    if (card.tags.length === 0) return card.title;
    return `[${card.tags.map(tag => `@${tag}`).join(', ')}] ${card.title}`;
  }

  // Mermaid node text: collapse whitespace/newlines and quote to safely allow special characters
  private mermaidLabel(text: string): string {
    const sanitized = text.replace(/\s+/g, ' ').trim().replace(/"/g, "'");
    return `["${sanitized}"]`;
  }

  renameStoryline(storyline: Storyline): void {
    if (!storyline) return;

    // Force-destroy any stale instance first: the DS modal has no output for
    // closes it triggers itself (Escape, click outside), so renamingStoryline
    // can be left non-null after such a close, otherwise blocking reopening.
    this.renamingStoryline = null;
    setTimeout(() => {
      this.storylines$.pipe(take(1)).subscribe(storylines => {
        this.renamingStorylineExisting = storylines.filter(s => s.id !== storyline.id);
        this.renamingStoryline = storyline;
        // This component is OnPush: a property set from inside a manual
        // subscribe callback (as opposed to a template-bound event or an async
        // pipe emission) doesn't mark it dirty on its own, so the *ngIf gating
        // the rename dialog would otherwise sit unrendered until some unrelated
        // event elsewhere in the app happened to trigger the next check.
        this.cdr.markForCheck();
      });
    });
  }

  onRenameConfirm(newName: string): void {
    const storyline = this.renamingStoryline;
    this.renamingStoryline = null;
    if (!storyline || !newName || newName === storyline.name) return;

    this.storylineService.renameStoryline(storyline.id, newName);
    this.snackBar.open(
      this.translate.instant('storylinePanel.renameSuccess', {
        oldName: storyline.name,
        newName,
      }),
      this.translate.instant('common.close'),
      { duration: 3000 }
    );
  }

  onRenameCancel(): void {
    this.renamingStoryline = null;
  }

  openCreateCardDialog(storyline: Storyline): void {
    // Force-destroy any stale instance first, same as renameStoryline
    this.creatingCardInStoryline = null;
    setTimeout(() => {
      this.creatingCardInStoryline = storyline;
      this.cdr.markForCheck();
    });
  }

  // Create the card, then add it to the storyline the dialog was opened from
  onNewCardConfirm(result: CardCreationWithAttachments): void {
    const storyline = this.creatingCardInStoryline;
    this.creatingCardInStoryline = null;
    if (!storyline) return;

    this.cardsService.addCardWithAttachments(result, card =>
      this.storylineService.addCardToStoryline(storyline.id, card, this.cardsService)
    );
  }

  onNewCardDialogCancel(): void {
    this.creatingCardInStoryline = null;
  }

  // A storyline whose view has nothing to show any more (e.g. its summary was cleared) falls back to its cards
  activeView(storyline: Storyline): StorylineView | null {
    const view = this.storylineViews.find(v => v.id === this.activeViewIds.get(storyline.id));
    return view && view.available(storyline) ? view : null;
  }

  toggleView(storyline: Storyline, view: StorylineView): void {
    if (this.activeView(storyline) === view) this.activeViewIds.delete(storyline.id);
    else if (view.available(storyline)) this.activeViewIds.set(storyline.id, view.id);
  }

  closeStoryline(storyline: Storyline): void {
    if (!storyline) return;

    const dialogRef = this.dialog.open(ConfirmDialogComponent, {
      data: {
        title: this.translate.instant('storylinePanel.closeTitle'),
        message: this.translate.instant('storylinePanel.closeConfirm', { name: storyline.name }),
        confirmButtonText: this.translate.instant('storylinePanel.closeAction'),
        cancelButtonText: this.translate.instant('common.cancel'),
      },
    });

    dialogRef.afterClosed().subscribe((confirmed: boolean) => {
      if (confirmed) {
        this.storylineService.closeStoryline(storyline.id);
        this.snackBar.open(
          this.translate.instant('storylinePanel.closeSuccess', { name: storyline.name }),
          this.translate.instant('common.close'),
          {
            duration: 3000,
          }
        );
      }
    });
  }

  reopenStoryline(storyline: Storyline): void {
    if (!storyline) return;

    if (!this.storylineService.hasCapacityForNewStoryline()) {
      this.snackBar.open(
        this.translate.instant('storylinePanel.maxReachedReopenTooltip', {
          max: this.storylineService.maxStorylines,
        }),
        this.translate.instant('common.close'),
        { duration: 3000 }
      );
      return;
    }

    const dialogRef = this.dialog.open(ConfirmDialogComponent, {
      data: {
        title: this.translate.instant('storylinePanel.reopenTitle'),
        message: this.translate.instant('storylinePanel.reopenConfirm', { name: storyline.name }),
        confirmButtonText: this.translate.instant('storylinePanel.reopenAction'),
        cancelButtonText: this.translate.instant('common.cancel'),
      },
    });

    dialogRef.afterClosed().subscribe((confirmed: boolean) => {
      if (confirmed) {
        this.storylineService.reopenStoryline(
          storyline.id,
          () => {
            this.snackBar.open(
              this.translate.instant('storylinePanel.reopenSuccess', { name: storyline.name }),
              this.translate.instant('common.close'),
              { duration: 3000 }
            );
          },
          message => {
            this.snackBar.open(message, this.translate.instant('common.close'), {
              duration: 3000,
            });
          }
        );
      }
    });
  }

  // Set the timeline's visible range to span this storyline's earliest to latest card,
  // using the unfiltered storyline data since the search/visibility filters shouldn't
  // narrow what "start and end of the storyline" means.
  seeStorylineInTimeline(storyline: Storyline): void {
    this.storylines$.pipe(take(1)).subscribe(storylines => {
      const cards = storylines.find(s => s.id === storyline.id)?.cards ?? [];
      if (cards.length === 0) return;

      const timestamps = cards.map(card => card.timestamp.getTime());
      const minTimestamp = Math.min(...timestamps) - 3000000;
      const maxTimestamp = Math.max(...timestamps);

      // Pad 10% above and below so the first/last cards aren't flush against the timeline edges
      const padding = (maxTimestamp - minTimestamp) * 0.3;
      const fromDate = new Date(minTimestamp - padding);
      const toDate = new Date(maxTimestamp + padding);

      const minRangeMs = 7 * 60 * 60 * 1000;
      if (toDate.getTime() - fromDate.getTime() < minRangeMs) {
        toDate.setTime(fromDate.getTime() + minRangeMs);
      }

      this.timelineFilterService.requestTimelineRange(fromDate, toDate);
    });
  }

  toggleClotureStoryline(storyline: Storyline): void {
    if (storyline.closed) this.reopenStoryline(storyline);
    else this.closeStoryline(storyline);
  }

  deleteStoryline(storyline: Storyline): void {
    if (!storyline) return;
    this.menuItemsCache.delete(this.menuItemsCacheKey(storyline));

    let confirmMessage = this.translate.instant('storylinePanel.deleteConfirm', {
      name: storyline.name,
    });

    if (storyline.cards.length > 0) {
      confirmMessage += ` ${this.translate.instant('storylinePanel.deleteContains', {
        count: storyline.cards.length,
      })}`;
    }

    const dialogRef = this.dialog.open(ConfirmDialogComponent, {
      data: {
        title: this.translate.instant('storylinePanel.deleteTitle'),
        message: confirmMessage,
        confirmButtonText: this.translate.instant('common.delete'),
        cancelButtonText: this.translate.instant('common.cancel'),
      },
    });

    dialogRef.afterClosed().subscribe((confirmed: boolean) => {
      if (confirmed) {
        this.storylineService.deleteStoryline(storyline.id);
        this.snackBar.open(
          this.translate.instant('storylinePanel.deleteSuccess', { name: storyline.name }),
          this.translate.instant('common.close'),
          {
            duration: 3000,
          }
        );
      }
    });
  }

  // Handle collapse change
  onCollapseChanged(event: boolean) {
    this.collapseChange.emit(event);
    this.panelCollapsed = event;
  }

  // Toggle ongoing storylines visibility
  toggleOngoing(): void {
    this.visibilityService.toggleOngoing();
  }

  // Toggle closed storylines visibility
  toggleClosed(): void {
    this.visibilityService.toggleClosed();
  }

  // Handle mouse wheel scrolling for horizontal scroll
  onMouseWheel(event: WheelEvent): void {
    const cardsContainer = (event.target as HTMLElement).closest('.storyline-cards');

    // If cursor is over storyline-cards, allow default vertical scrolling
    if (cardsContainer) return;

    const container = (event.target as HTMLElement).closest('.storylines-group');
    if (container) {
      event.preventDefault();
      container.scrollLeft += event.deltaY;
    }
  }
}
