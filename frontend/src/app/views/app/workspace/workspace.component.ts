import { Component, OnInit, OnDestroy, inject, HostListener } from '@angular/core';
import { CommonModule, NgComponentOutlet } from '@angular/common';
import { ActivatedRoute, Router, NavigationEnd } from '@angular/router';
import { MatDialog } from '@angular/material/dialog';
import {
  SplitComponent,
  SplitAreaComponent,
  SplitGutterDirective,
  SplitGutterDragHandleDirective,
  SplitGutterInteractionEvent,
  SplitAreaSize,
} from 'angular-split';
import { CollectionsComponent } from './collections/collections.component';
import { StorylineComponent } from './storyline/storyline.component';
import { BacklogComponent } from './backlog/backlog.component';
import { TimelinePanelComponent } from './timeline-panel/timeline-panel.component';
import {
  NewCardDialogComponent,
  NewCardDialogData,
} from './new-card-dialog/new-card-dialog.component';
import { generatePastedImageFilename } from '../../../utils/clipboard';
import { CardsService } from '../../../services/cards.service';
import { StorylineService } from '../../../services/storyline.service';
import { WorkspacePanelsService } from '../../../services/resizable-panels.service';
import { CardDetailDialogService } from '../../../services/card-detail-dialog.service';
import { Card, CardCreation, CardCreationWithAttachments } from '../../../models/card';
import { DEFAULT_WORKSPACE_PANEL_SETTINGS } from '../../../config/workspace-panels.config';
import { MatButtonModule } from '@angular/material/button';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { SidenavService } from '../../../services/sidenav.service';
import { ChangingService } from '../../../services/changing.service';
import { NotificationService } from '../../../services/notification.service';
import { KeyboardShortcutService } from '../../../services/keyboard-shortcut.service';
import { KpiService } from '../../../services/kpi.service';
import { DragStateService } from '../../../services/drag-state.service';
import { Observable, Subscription } from 'rxjs';
import { filter } from 'rxjs/operators';
import { ConfirmDialogComponent } from '../../../shared/components/confirm-dialog/confirm-dialog.component';
import { MatSnackBar } from '@angular/material/snack-bar';
import { CardParserService, ParsedCardData } from '../../../services/card-parser.service';
import { PastePreviewDialogComponent } from '../../../components/paste-preview-dialog/paste-preview-dialog.component';
import { StorylineImportService } from '../../../services/storyline-import.service';
import { WebsocketService } from '../../../services/websocket.service';
import { TranslateService } from '@ngx-translate/core';
import { EDITION } from '@edition';
import { WORKSPACE_VIEW_PARAM, WorkspaceView } from '../../../edition/edition.model';

@Component({
  selector: 'app-workspace',
  standalone: true,
  imports: [
    CommonModule,
    NgComponentOutlet,
    CollectionsComponent,
    StorylineComponent,
    BacklogComponent,
    TimelinePanelComponent,
    MatButtonModule,
    MatProgressSpinnerModule,
    SplitComponent,
    SplitAreaComponent,
    SplitGutterDirective,
    SplitGutterDragHandleDirective,
    NewCardDialogComponent,
    PastePreviewDialogComponent,
  ],
  templateUrl: './workspace.component.html',
  styleUrls: ['./workspace.component.scss'],
})
export class WorkspaceComponent implements OnInit, OnDestroy {
  // Panel settings - configurable
  readonly panelSettings = DEFAULT_WORKSPACE_PANEL_SETTINGS;
  // Panel IDs in order - easily extensible
  readonly panelIds = ['backlog', 'collections', 'timeline', 'storyline'];

  newCardDialogData: NewCardDialogData | null = null;

  // Another view of the workspace provided by the edition, shown instead of the board (`?view=<id>`)
  activeView: WorkspaceView | null = null;
  // Inputs of the active view, set once the workspace is loaded
  viewInputs: { organizationId: string; workspaceId: string } | null = null;
  private queryParamsSubscription: Subscription | undefined;

  private sidenavSubscription: Subscription | undefined;
  private cardsSubscription: Subscription | undefined;
  private routeParamsSubscription: Subscription | undefined;
  private routerEventsSubscription: Subscription | undefined;
  private openCardSubscription: Subscription | undefined;

  private deleteShortcut = 'Delete';
  private toggleChangingPanelShortcut = 'ctrl+b, command+b';
  private snackBar = inject(MatSnackBar);

  // Drives the loading spinner / fade-in of the panels below
  public loading$: Observable<boolean>;

  constructor(
    private route: ActivatedRoute,
    private router: Router,
    public CardsService: CardsService,
    public panelsService: WorkspacePanelsService,
    private dialog: MatDialog,
    private sidenavService: SidenavService,
    private storylineService: StorylineService,
    private cardDetailDialogService: CardDetailDialogService,
    private changingService: ChangingService,
    private notificationService: NotificationService,
    private keyboardShortcutService: KeyboardShortcutService,
    private kpiService: KpiService,
    private dragStateService: DragStateService,
    private cardParserService: CardParserService,
    private websocketService: WebsocketService,
    private translate: TranslateService,
    private storylineImportService: StorylineImportService
  ) {
    this.loading$ = this.CardsService.loading$;
  }

  /**
   * Determine which panel should currently be the flexible (*) panel.
   * In pixel mode, exactly one panel must have size='*'.
   * - If the designated flexible panel is expanded, use it
   * - If it's collapsed, the last expanded panel becomes flexible
   */
  private getFlexiblePanelId(): string {
    const designatedFlexId = this.panelIds.find(id => this.panelSettings[id]?.isFlexible);
    const state = this.panelsService.getState();

    // If designated flexible panel is expanded, use it
    if (designatedFlexId && !state[designatedFlexId]?.isCollapsed) return designatedFlexId;

    // Otherwise, find the last expanded panel
    const fallbackId = [...this.panelIds].reverse().find(id => !state[id]?.isCollapsed);
    return fallbackId || this.panelIds[0];
  }

  // Get size for a panel
  getPanelSize(panelId: string): SplitAreaSize {
    // This panel is currently the flexible one
    if (panelId === this.getFlexiblePanelId()) return '*';

    const config = this.panelSettings[panelId];
    if (!config) return 100;

    const state = this.panelsService.getState()[panelId];
    if (state?.isCollapsed) return config.collapsedSize;
    return state?.size ?? (config.size as number);
  }

  // Get minSize for a panel - undefined for the * panel
  getPanelMinSize(panelId: string): number | undefined {
    // No min constraint for the flexible panel
    if (panelId === this.getFlexiblePanelId()) return undefined;

    const config = this.panelSettings[panelId];
    if (!config) return undefined;

    const state = this.panelsService.getState()[panelId];
    return state?.isCollapsed ? config.collapsedSize : config.minSize;
  }

  // Get maxSize for a panel - undefined for the * panel
  getPanelMaxSize(panelId: string): number | undefined {
    // No max constraint for the flexible panel
    if (panelId === this.getFlexiblePanelId()) return undefined;

    const config = this.panelSettings[panelId];
    if (!config) return undefined;

    // Collapsed panels have a special max size
    const state = this.panelsService.getState()[panelId];
    return state?.isCollapsed ? config.collapsedSize : config.maxSize;
  }

  ngOnInit(): void {
    this.queryParamsSubscription = this.route.queryParamMap.subscribe(params => {
      const viewId = params.get(WORKSPACE_VIEW_PARAM);
      this.activeView = (EDITION.workspaceViews ?? []).find(view => view.id === viewId) ?? null;
    });

    // Get the workspace id from the route parameters
    this.routeParamsSubscription = this.route.paramMap.subscribe(params => {
      const workspaceId = params.get('workspaceId');
      // The workspace-scoped services are pointed at it once it has loaded, in
      // loadWorkspace - they resolve their URLs from the active organization,
      // which loading a workspace of another organization may still switch.
      if (workspaceId) this.loadWorkspace(workspaceId);

      // Get the card id from the route if available
      const cardId = params.get('cardId');

      if (cardId) this.handleCardIdFromRoute(cardId);
      else this.cardDetailDialogService.closeCardDetailDialog();

      // Register delete shortcut to delete grouped cards
      this.keyboardShortcutService.registerShortcut(this.deleteShortcut, () =>
        this.handleDeleteShortcut()
      );
    });

    // Register keyboard shortcut to toggle the changing (handover guide) panel
    this.keyboardShortcutService.registerShortcut(this.toggleChangingPanelShortcut, () => {
      this.toggleChangingPanel();
    });

    // Listen for cards opened remotely (through the open card API endpoint)
    this.openCardSubscription = this.websocketService
      .onMessage('openCard')
      .subscribe((data: Card) => this.handleRemoteOpenCard(data));

    // Also subscribe to router events to catch navigation changes within the same component
    this.routerEventsSubscription = this.router.events
      .pipe(filter(event => event instanceof NavigationEnd))
      .subscribe((event: NavigationEnd) => {
        // Force re-evaluation of route parameters after navigation
        setTimeout(() => {
          const currentCardId = this.route.snapshot.paramMap.get('cardId');
          if (currentCardId) this.handleCardIdFromRoute(currentCardId);
          else this.cardDetailDialogService.closeCardDetailDialog();
        }, 100);
      });
  }

  ngOnDestroy(): void {
    this.CardsService.destroy();
    this.keyboardShortcutService.unregisterShortcut(this.deleteShortcut);
    this.keyboardShortcutService.unregisterShortcut(this.toggleChangingPanelShortcut);
    this.dragStateService.clearGroup();

    if (this.sidenavSubscription) this.sidenavSubscription.unsubscribe();
    if (this.cardsSubscription) this.cardsSubscription.unsubscribe();
    if (this.routeParamsSubscription) this.routeParamsSubscription.unsubscribe();
    this.queryParamsSubscription?.unsubscribe();
    if (this.routerEventsSubscription) this.routerEventsSubscription.unsubscribe();
    if (this.openCardSubscription) this.openCardSubscription.unsubscribe();

    // Clear workspace name when leaving
    this.sidenavService.setWorkspaceName(null);

    // Close and reset the changing panel when leaving the workspace
    this.changingService.resetSteps();
    this.changingService.closePanel();

    // Clear notifications workspace when leaving
    this.notificationService.setWorkspaceId(null);
    this.notificationService.dismissAllNotifications();

    // Clear KPI workspace when leaving
    this.kpiService.setWorkspaceId(null);

    // Close any open dialogs
    this.cardDetailDialogService.closeCardDetailDialog();
    this.newCardDialogData = null;
  }

  // Card detail dialog management
  openCardDetailDialog(card: any): void {
    this.cardDetailDialogService.openCardDetailDialog(
      card,
      this.CardsService,
      this.storylineService
    );
  }

  /**
   * Load workspace with all cards and storylines in a single request
   * This replaces the separate loading of cards and storylines
   */
  private loadWorkspace(workspaceId: string): void {
    // Clear the previous workspace's
    if (this.CardsService.workspaceId && this.CardsService.workspaceId !== workspaceId) {
      this.CardsService.destroy();
      this.storylineService.clear();
    }

    // Use the API service to fetch workspace with combined data
    const apiService = this.CardsService['apiService'];
    apiService
      .getWorkspace(workspaceId)
      .then((workspaceObservable: any) => {
        workspaceObservable.subscribe({
          next: (workspace: any) => {
            // Initialize both services with the combined workspace data
            this.CardsService.initializeFromWorkspace(workspace);
            this.viewInputs = { organizationId: workspace.organization_id, workspaceId };
            this.storylineService.initializeFromWorkspace(workspace, this.CardsService);

            // The active organization is settled now, so the services that
            // query it can safely be pointed at the workspace
            this.changingService.setWorkspaceId(workspaceId);
            this.notificationService.setWorkspaceId(workspaceId);
            this.kpiService.setWorkspaceId(workspaceId);
          },
          // The request itself can fail (deleted workspace, or one in an
          // organization the user has no access to); without this the panels
          // would stay on the loading spinner for good.
          error: (error: any) => this.handleWorkspaceLoadError(error),
        });
      })
      .catch(error => this.handleWorkspaceLoadError(error));
  }

  private handleWorkspaceLoadError(error: any): void {
    console.error('Error loading workspace:', error);
    this.CardsService.cancelLoading();
    this.snackBar.open(
      this.translate.instant('workspaces.workspaceUnavailable'),
      this.translate.instant('common.close'),
      { duration: 5000 }
    );
    this.router.navigate(['']);
  }

  private handleCardIdFromRoute(cardId: string): void {
    // Unsubscribe from previous cards subscription if it exists
    if (this.cardsSubscription) {
      this.cardsSubscription.unsubscribe();
    }

    // Always subscribe to cards observable to handle card loading and changes
    this.cardsSubscription = this.CardsService.cards$.subscribe(cards => {
      if (cards.length > 0) {
        const card = this.CardsService.getCardById(cardId);

        // Open the card detail dialog if a card is found
        if (card) this.openCardDetailDialog(card);

        // Unsubscribe after handling to avoid multiple openings
        if (this.cardsSubscription) {
          this.cardsSubscription.unsubscribe();
          this.cardsSubscription = undefined;
        }
      }
    });
  }

  /**
   * Open a card requested by the backend "open card" endpoint.
   * The event is broadcast to the whole organization, so it is ignored unless
   * the card belongs to the workspace this session currently has open.
   */
  private handleRemoteOpenCard(data: Card): void {
    if (!this.CardsService.workspaceId || data.workspace_id !== this.CardsService.workspaceId) {
      return;
    }

    // Prefer the local instance so the dialog stays in sync with the card list,
    // and fall back to the event payload for cards not loaded yet
    let card = this.CardsService.getCardById(data._id);
    if (!card) {
      try {
        card = new Card(data);
      } catch (error) {
        console.error('Error opening the remotely requested card:', error);
        return;
      }
    }

    this.openCardDetailDialog(card);
    this.snackBar.open(
      this.translate.instant('cards.openedRemotely'),
      this.translate.instant('common.close'),
      { duration: 3000 }
    );
  }

  // Panel collapse handling - using size-based collapse to keep header visible
  // Ensures at least one panel stays expanded
  onPanelCollapseChange(panelId: string, isCollapsed: boolean): void {
    if (isCollapsed) {
      // Check if this collapse would result in all panels being collapsed
      const state = this.panelsService.getState();
      const otherExpandedPanels = this.panelIds.filter(
        id => id !== panelId && !state[id]?.isCollapsed
      );

      if (otherExpandedPanels.length === 0) {
        // All other panels are already collapsed - open the next one
        const currentIndex = this.panelIds.indexOf(panelId);
        const nextIndex = (currentIndex + 1) % this.panelIds.length;
        const nextPanelId = this.panelIds[nextIndex];

        // Collapse current and expand next
        this.panelsService.setCollapsed(panelId, true);
        this.panelsService.setCollapsed(nextPanelId, false);
        return;
      }
    }

    this.panelsService.setCollapsed(panelId, isCollapsed);
  }

  // Handle angular-split dragEnd event to persist sizes
  onDragEnd(event: SplitGutterInteractionEvent): void {
    this.panelsService.updateSizes(event.sizes, this.panelIds);
  }

  // Card creation methods
  openAddCardModal(content: string = '', initialFiles: File[] = []): void {
    // Force-destroy any stale instance first: the DS modal has no output for
    // closes it triggers itself (Escape, click outside), so newCardDialogData
    // can be left non-null after such a close, otherwise blocking reopening.
    this.newCardDialogData = null;
    setTimeout(() => {
      this.newCardDialogData = { title: content, initialFiles };
    });
  }

  onNewCardConfirm(result: CardCreationWithAttachments): void {
    this.newCardDialogData = null;
    this.addCardWithAttachments(result);
  }

  onNewCardDialogCancel(): void {
    this.newCardDialogData = null;
  }

  pastePreviewCards: ParsedCardData[] | null = null;

  onPastePreviewClosed(): void {
    this.pastePreviewCards = null;
  }

  addCard(newCard: CardCreation): void {
    this.CardsService.addCard(newCard);
  }

  addCardWithAttachments(cardData: CardCreationWithAttachments): void {
    this.CardsService.addCardWithAttachments(cardData);
  }

  handleCardCreation(cardData: { content?: string }): void {
    this.openAddCardModal(cardData.content);
  }

  @HostListener('paste', ['$event'])
  onPaste(event: ClipboardEvent) {
    const clipboardData = event.clipboardData;
    if (!clipboardData) return;

    // Pasting a file or image opens the card creation panel with it attached
    const pastedFiles = this.extractPastedFiles(clipboardData);
    if (pastedFiles.length > 0) {
      this.openAddCardModal('', pastedFiles);
      return;
    }

    // Get clipboard content as text
    const pastedText = clipboardData.getData('text');

    if (pastedText === null || pastedText === undefined || pastedText.trim() === '') return;

    // A storyline exported via "Copy content" (possibly from another workspace)
    // is recreated as a whole storyline, not parsed as individual unrelated cards
    const storylineImport = this.cardParserService.parseMermaidKanbanStoryline(pastedText.trim());
    if (storylineImport) {
      this.storylineImportService.confirmAndImport(storylineImport, this.CardsService);
      return;
    }

    // Parse the pasted content
    const parsedCards = this.cardParserService.parseContent(pastedText);

    if (parsedCards.length === 0) return;

    // If multiple cards, show preview dialog
    this.pastePreviewCards = null;
    setTimeout(() => {
      this.pastePreviewCards = parsedCards;
    });
  }

  private extractPastedFiles(clipboardData: DataTransfer): File[] {
    const files: File[] = [];

    for (const item of Array.from(clipboardData.items)) {
      if (item.kind !== 'file') continue;
      const file = item.getAsFile();
      if (!file) continue;

      // Clipboard images come with a generic/empty name, so give them a unique one
      files.push(
        file.type.startsWith('image/')
          ? new File([file], generatePastedImageFilename(), { type: file.type })
          : file
      );
    }

    return files;
  }

  // Shortcuts
  private handleDeleteShortcut(): void {
    console.log('Delete shortcut triggered');
    const groupedCardIds = this.dragStateService.getGroupedCardIds();

    if (groupedCardIds.length === 0) return;

    const dialogRef = this.dialog.open(ConfirmDialogComponent, {
      data: {
        title: this.translate.instant('cards.menu.deleteCards'),
        message: this.translate.instant(
          groupedCardIds.length > 1
            ? 'cards.menu.deleteConfirmMany'
            : 'cards.menu.deleteConfirmOne',
          { count: groupedCardIds.length }
        ),
        confirmButtonText: this.translate.instant('common.delete'),
        cancelButtonText: this.translate.instant('common.cancel'),
      },
    });

    dialogRef.afterClosed().subscribe(async (confirmed: boolean) => {
      if (confirmed) {
        try {
          await this.CardsService.deleteCards(groupedCardIds);
          this.dragStateService.clearGroup();
          this.snackBar.open(
            this.translate.instant(
              groupedCardIds.length > 1
                ? 'cards.menu.deleteSuccessMany'
                : 'cards.menu.deleteSuccessOne',
              { count: groupedCardIds.length }
            ),
            this.translate.instant('common.close'),
            {
              duration: 3000,
            }
          );
        } catch (error) {
          console.error('Error deleting cards:', error);
          this.snackBar.open(
            this.translate.instant('cards.menu.deleteError'),
            this.translate.instant('common.close'),
            {
              duration: 3000,
            }
          );
        }
      }
    });
  }

  toggleChangingPanel(): void {
    this.changingService.togglePanel();
  }
}
