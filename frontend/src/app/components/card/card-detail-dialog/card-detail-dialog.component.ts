import {
  Component,
  OnInit,
  OnDestroy,
  inject,
  HostListener,
  Injector,
  ViewChild,
} from '@angular/core';
import { Overlay } from '@angular/cdk/overlay';
import { CommonModule } from '@angular/common';
import { SharedMaterialModule } from '../../../shared/shared-material.module';
import { FormsModule } from '@angular/forms';
import { MAT_DIALOG_DATA, MatDialogRef, MatDialog } from '@angular/material/dialog';
import { KeyboardShortcutService } from '../../../services/keyboard-shortcut.service';
import { Card, CardStatus, CardType } from '../../../models/card';
import { OrganizationStoreService } from '../../../services/organization-store.service';
import { ApiService } from '../../../services/api.service';
import { CardsService } from '../../../services/cards.service';
import { StorylineService } from '../../../services/storyline.service';
import { CollectionService } from '../../../services/collections.service';
import { Storyline } from '../../../models/storyline';
import { Collection } from '../../../models/organizations';
import { firstValueFrom, Observable, Subject, take, takeUntil } from 'rxjs';
import { filter, map } from 'rxjs/operators';
import { MatSnackBar } from '@angular/material/snack-bar';
import { ConfirmDialogComponent } from '../../../shared/components/confirm-dialog/confirm-dialog.component';
import { CardMenuComponent, CardMenuAction } from '../card-menu/card-menu.component';
import {
  CopyToWorkspaceDialogComponent,
  CopyToWorkspaceDialogResult,
} from '../../copy-to-workspace-dialog/copy-to-workspace-dialog.component';
import { DeadlineMenuComponent } from '../deadline-menu/deadline-menu.component';
import { ReminderMenuComponent } from '../reminder-menu/reminder-menu.component';
import { MatChipInputEvent } from '@angular/material/chips';
import { COMMA, ENTER } from '@angular/cdk/keycodes';
import { AttachmentManagerComponent } from '../../attachment-manager/attachment-manager.component';
import { AttachmentViewerDialogComponent } from '../../attachment-viewer-dialog/attachment-viewer-dialog.component';
import { AttachmentService, Attachment } from '../../../services/attachment.service';
import { AuditTrailComponent } from '../../audit-trail/audit-trail.component';
import { Router } from '@angular/router';
import { Location } from '@angular/common';
import { StorylineBadgeComponent } from '../storyline-badge/storyline-badge.component';
import { TagBadgeComponent } from '../tag-badge/tag-badge.component';
import { NgxJdenticonModule } from 'ngx-jdenticon';
import { CardContentFormatterService } from '../../../services/card-content-formatter.service';
import { DomSanitizer, SafeHtml } from '@angular/platform-browser';
import { TranslateService } from '@ngx-translate/core';
import MarkdownIt from 'markdown-it';
import markdownItTaskLists from 'markdown-it-task-lists';
import {
  ItemSelectorComponent,
  ItemSelectorItem,
} from '../../item-selector/item-selector.component';
import { AddStorylineDialogComponent } from '../../../views/app/workspace/storyline/add-storyline-dialog/add-storyline-dialog.component';
import {
  ButtonComponent as RteButtonComponent,
  IconComponent as RteIconComponent,
  LinkComponent as RteLinkComponent,
  IconButtonComponent as RteIconButtonComponent,
  SwitchComponent as RteSwitchComponent,
  TabComponent as RteTabComponent,
  TagComponent as RteTagComponent,
} from '@design-system-rte/angular';
import { TabItemProps } from '@design-system-rte/core/components/tab/tab.interface';
import { EDITION } from '@edition';
import { CardTextField, CardTextView } from '../../../edition/edition.model';
import { MentionController } from '../../../shared/mention/mention.controller';
import { highlightMentions } from '../../../shared/mention/mention.util';
import { MentionHighlightPipe } from '../../../shared/mention/mention-highlight.pipe';
import { TodoStatusToggleComponent } from '../todo-status-toggle/todo-status-toggle.component';
import { UserNamePipe } from '../../../shared/user-name.pipe';

interface CardDetailDialogData {
  card: Card;
  cardsService: CardsService;
  storylineService: StorylineService;
}

@Component({
  selector: 'app-card-detail-dialog',
  templateUrl: './card-detail-dialog.component.html',
  styleUrl: './card-detail-dialog.component.scss',
  standalone: true,
  imports: [
    CommonModule,
    SharedMaterialModule,
    FormsModule,
    CardMenuComponent,
    DeadlineMenuComponent,
    ReminderMenuComponent,
    AttachmentManagerComponent,
    AttachmentViewerDialogComponent,
    AuditTrailComponent,
    StorylineBadgeComponent,
    TagBadgeComponent,
    NgxJdenticonModule,
    ItemSelectorComponent,
    RteButtonComponent,
    RteIconComponent,
    RteLinkComponent,
    RteIconButtonComponent,
    RteSwitchComponent,
    RteTabComponent,
    RteTagComponent,
    MentionHighlightPipe,
    TodoStatusToggleComponent,
    UserNamePipe,
  ],
})
export class CardDetailDialogComponent implements OnInit, OnDestroy {
  readonly dialogRef = inject(MatDialogRef<CardDetailDialogComponent>);
  readonly dialogData = inject<CardDetailDialogData>(MAT_DIALOG_DATA);
  readonly organizationStore = inject(OrganizationStoreService);
  readonly apiService = inject(ApiService);
  readonly snackBar = inject(MatSnackBar);
  readonly keyboardShortcutService = inject(KeyboardShortcutService);
  readonly dialog = inject(MatDialog);
  readonly collectionService = inject(CollectionService);
  readonly router = inject(Router);
  readonly location = inject(Location);
  readonly cardContentFormatterService = inject(CardContentFormatterService);
  readonly sanitizer = inject(DomSanitizer);
  readonly translate = inject(TranslateService);
  readonly attachmentService = inject(AttachmentService);
  readonly overlay = inject(Overlay);
  readonly injector = inject(Injector);

  @ViewChild(AttachmentManagerComponent)
  attachmentManager!: AttachmentManagerComponent;

  card: Card;
  cardsService: CardsService;
  storylineService: StorylineService;
  cardStorylines$: Observable<Storyline[]>;
  allStorylines$: Observable<Storyline[]>;
  collections$: Observable<Collection[]>;
  menuOpen = false;
  isDeleting = false;
  isConfirmDialogOpen = false;

  // Title & description editing properties: the card opens in preview, "Edit" switches
  // the title & description to text fields until saved or cancelled
  isEditing = false;
  /** Whether the source details (its metadata) are unfolded: folded by default. */
  sourceMetadataExpanded = false;
  editedTitle = '';
  titleChanged = false;
  editedDescription = '';
  descriptionChanged = false;
  editedTags: string[] = [];
  editedCollection: string | null = null;
  availableCollections: Collection[] = [];
  newTag = '';
  readonly separatorKeysCodes = [ENTER, COMMA] as const;

  // "@" mentions in the title and description textareas
  organizationUserIds: string[] = [];
  readonly titleMention = new MentionController(
    this.overlay,
    this.injector,
    () => this.organizationUserIds
  );
  readonly descriptionMention = new MentionController(
    this.overlay,
    this.injector,
    () => this.organizationUserIds
  );

  // Card menu actions
  public cardMenuActions: CardMenuAction = {
    copyContent: () => this.copyCardContent(),
    deleteCard: () => this.deleteCard(),
    // Just gates the menu entry; the reminder submenu's own outputs (wired on
    // <app-card-menu>) handle the actual edit/remove
    editReminder: () => {},
    toggleHighPriority: () => this.toggleHighPriority(),
    setStatus: (status: CardStatus) => this.setStatus(status),
    // No editDeadline here: the right panel has its own deadline row
    setType: (type: CardType) => this.setType(type),
    toggleUnread: () => this.toggleUnread(),
    toggleSticky: () => this.toggleSticky(),
    editCollection: () => {},
    editStorylines: () => {},
    copyToWorkspace: () => this.openCopyToWorkspaceDialog(),
    copyUrl: async () => {
      const success = await this.card.copyUrl();
      this.snackBar.open(
        this.translate.instant(success ? 'cards.urlCopied' : 'common.copyError'),
        this.translate.instant('common.close'),
        {
          duration: 3000,
        }
      );
    },
  };

  private deleteCardShortcut = 'del, backspace';
  private copyCardContentShortcut = 'ctrl+c, cmd+c';
  private saveShortcut = 'ctrl+s, cmd+s';

  // Drag overlay state
  showDragOverlay = false;
  private dragOverCounter = 0;

  // Item selector properties for mat-menu
  tagSelectorItems: ItemSelectorItem[] = [];
  tagSelectedIds: Set<string> = new Set();
  collectionSelectorItems: ItemSelectorItem[] = [];
  collectionSelectedIds: Set<string> = new Set();
  storylineSelectorItems: ItemSelectorItem[] = [];
  storylineSelectedIds: Set<string> = new Set();

  // Tab navigation
  selectedTabId = 'preview';
  tabOptions: TabItemProps[] = [];
  commentCount = 0;

  // Other renderings of the title and description the edition provides (e.g. highlighted keywords), each
  // with an on/off switch in the preview
  readonly cardTextViews: CardTextView[] = EDITION.cardTextViews ?? [];
  // Switch state of the text views turned on or off in this dialog; the others keep their default
  private textViewSwitches = new Map<string, boolean>();

  // Featured attachment full-size preview
  featuredAttachment: Attachment | null = null;
  viewedAttachment: Attachment | null = null;
  featuredAttachmentImageUrl: string | null = null;
  isFeaturedAttachmentImageLoading = false;
  private loadedFeaturedAttachmentId: string | null = null;

  // Markdown rendering
  renderedTitle: SafeHtml | null = null;
  renderedDescription: SafeHtml | null = null;
  private md = new MarkdownIt().use(markdownItTaskLists);
  private destroy$ = new Subject<void>();

  constructor() {
    this.card = this.dialogData.card;
    this.cardsService = this.dialogData.cardsService;
    this.storylineService = this.dialogData.storylineService;
    this.editedTitle = this.card.title;
    this.editedDescription = this.card.description ?? '';
    this.editedTags = [...this.card.tags];
    this.editedCollection = this.card.collection_id;

    // Get storylines that contain this card
    this.cardStorylines$ = this.storylineService.getCardStorylines(this.card._id);

    // Get all available storylines
    this.allStorylines$ = this.storylineService.getAllStorylines();

    // Get collections observable (excludes dynamic collections: their membership can't be edited by hand)
    this.collections$ = this.collectionService.manualCollections$;

    // Get available collections
    this.availableCollections = this.collectionService.getManualCollections();

    this.tabOptions = this.buildTabOptions();
  }

  async ngOnInit(): Promise<void> {
    // Update URL to card detail
    this.location.go(`/workspaces/${this.card.workspace_id}/cards/${this.card._id}`);

    // Render card title and description as markdown
    this.renderTitle();
    this.renderDescription();

    // Load the featured attachment, if any, for its preview at the top of the preview tab
    this.loadFeaturedAttachment();

    // Candidate list for "@" mentions in the title and description
    this.organizationStore.getOrganizationUsers().then(userIds => {
      this.organizationUserIds = userIds;
    });

    // Register delete card shortcut. `allowInDialog` because this dialog is itself
    // a MatDialog: without it, the shortcut would gate itself off the moment it opens.
    this.keyboardShortcutService.registerShortcut(
      this.deleteCardShortcut,
      async () => {
        if (this.isDeleting || this.isConfirmDialogOpen) return;
        const dialogRef = this.dialog.open(ConfirmDialogComponent, {
          width: '350px',
          data: {
            title: this.translate.instant('cards.detail.confirmDeleteTitle'),
            message: this.translate.instant('cards.detail.confirmDeleteMessage'),
            confirmButtonText: this.translate.instant('cards.detail.deleteConfirm'),
            cancelButtonText: this.translate.instant('common.cancel'),
          },
        });
        this.isConfirmDialogOpen = true;
        dialogRef.afterClosed().subscribe(result => {
          this.isConfirmDialogOpen = false;
          if (result === true) {
            this.deleteCard();
          }
        });
      },
      undefined,
      true
    );

    // Register copy card content shortcut. Only intercepted when nothing is
    // selected in the dialog, so selecting text and pressing Ctrl+C still runs the
    // browser's native copy instead of being hijacked into copying the whole card.
    this.keyboardShortcutService.registerShortcut(
      this.copyCardContentShortcut,
      async () => {
        await this.copyCardContent();
      },
      () => !window.getSelection()?.toString(),
      true
    );

    // Register save shortcut
    this.keyboardShortcutService.registerShortcut(
      this.saveShortcut,
      async () => {
        if (this.hasUnsavedChanges()) this.saveChanges();
      },
      undefined,
      true
    );

    // Keep the local card in sync with WebSocket-driven updates from CardsService
    this.cardsService.cards$
      .pipe(
        takeUntil(this.destroy$),
        map(cards => cards.find(c => c._id === this.card._id)),
        filter((card): card is Card => !!card)
      )
      .subscribe(updatedCard => {
        // Preserve unsaved title/description edits; update everything else
        const savedTitle = this.titleChanged ? this.card.title : updatedCard.title;
        const savedDescription = this.descriptionChanged
          ? this.card.description
          : updatedCard.description;
        Object.assign(this.card, updatedCard);
        if (!this.titleChanged) {
          this.editedTitle = updatedCard.title;
          this.renderTitle();
        } else {
          this.card.title = savedTitle;
        }
        if (!this.descriptionChanged) {
          this.editedDescription = updatedCard.description ?? '';
          this.renderDescription();
        } else {
          this.card.description = savedDescription;
        }
        this.loadFeaturedAttachment();
      });
  }

  ngOnDestroy(): void {
    this.destroy$.next();
    this.destroy$.complete();
    this.keyboardShortcutService.unregisterShortcut(this.deleteCardShortcut);
    this.keyboardShortcutService.unregisterShortcut(this.copyCardContentShortcut);
    this.keyboardShortcutService.unregisterShortcut(this.saveShortcut);
    this.titleMention.close();
    this.descriptionMention.close();

    if (this.featuredAttachmentImageUrl) URL.revokeObjectURL(this.featuredAttachmentImageUrl);

    // Restore previous URL
    this.location.go(`/workspaces/${this.card.workspace_id}`);
  }

  // The text views with something to show for this card, each getting a switch
  switchableTextViews(): CardTextView[] {
    return this.cardTextViews.filter(
      view =>
        view.available(this.card, 'title') ||
        (!!this.card.description && view.available(this.card, 'description'))
    );
  }

  isTextViewEnabled(view: CardTextView): boolean {
    return this.textViewSwitches.get(view.id) ?? view.enabledByDefault ?? true;
  }

  // The text view rendering this field, or null for the default Markdown
  textView(field: CardTextField): CardTextView | null {
    return (
      this.cardTextViews.find(
        view => this.isTextViewEnabled(view) && view.available(this.card, field)
      ) ?? null
    );
  }

  private buildTabOptions(): TabItemProps[] {
    return [
      {
        id: 'preview',
        panelId: 'panel-preview',
        label: this.translate.instant('cards.detail.tabPreview'),
      },
      {
        id: 'comments',
        panelId: 'panel-comments',
        label: this.translate.instant('cards.detail.tabComments'),
        // The DS tab renders its badge (merely transparent, still taking room) as soon as
        // any badge field is set, ignoring showBadge: only set them when there's a count
        ...(this.commentCount > 0 && {
          badgeCount: this.commentCount,
          badgeContent: 'number' as const,
          badgeType: 'neutral' as const,
        }),
      },
      {
        id: 'history',
        panelId: 'panel-history',
        label: this.translate.instant('cards.detail.tabHistory'),
      },
    ];
  }

  onCommentCountChange(count: number): void {
    if (count === this.commentCount) return;
    this.commentCount = count;
    this.tabOptions = this.buildTabOptions();
  }

  onTextViewToggle(view: CardTextView, event: Event): void {
    this.textViewSwitches.set(view.id, (event.target as HTMLInputElement).checked);
  }

  onTabChange(tabId: string): void {
    this.selectedTabId = tabId;
  }

  private loadFeaturedAttachment(): void {
    const attachmentId = this.card.featured_attachment_id;
    if (attachmentId === this.loadedFeaturedAttachmentId) return;
    this.loadedFeaturedAttachmentId = attachmentId;

    if (this.featuredAttachmentImageUrl) {
      URL.revokeObjectURL(this.featuredAttachmentImageUrl);
      this.featuredAttachmentImageUrl = null;
    }
    this.featuredAttachment = null;

    if (!attachmentId) return;

    this.attachmentService.getAttachment(attachmentId).subscribe({
      next: attachment => {
        this.featuredAttachment = attachment;
        if (attachment.is_image) this.loadFeaturedAttachmentImage(attachment.id);
      },
    });
  }

  private loadFeaturedAttachmentImage(attachmentId: string): void {
    this.isFeaturedAttachmentImageLoading = true;
    this.attachmentService.downloadAttachment(attachmentId).subscribe({
      next: blob => {
        this.featuredAttachmentImageUrl = URL.createObjectURL(blob);
        this.isFeaturedAttachmentImageLoading = false;
      },
      error: () => (this.isFeaturedAttachmentImageLoading = false),
    });
  }

  getFeaturedAttachmentIcon(): string {
    return this.featuredAttachment
      ? this.attachmentService.getFileRteIcon(this.featuredAttachment.content_type)
      : '';
  }

  openFeaturedAttachmentDetails(): void {
    if (!this.featuredAttachment) return;

    this.viewedAttachment = this.featuredAttachment;
  }

  closeDialog(): void {
    this.dialogRef.close();
  }

  navigateToHome(): void {
    this.dialogRef.close();
    this.router.navigate([''], { queryParams: { jumpToDefaultWorkspace: false } });
  }

  toggleMenu(): void {
    this.menuOpen = !this.menuOpen;
  }

  startEditing(): void {
    this.editedTitle = this.card.title;
    this.editedDescription = this.card.description ?? '';
    this.isEditing = true;
  }

  onTitleInput(): void {
    this.titleChanged = this.editedTitle.trim() !== this.card.title.trim();
  }

  onDescriptionInput(): void {
    this.descriptionChanged =
      this.editedDescription.trim() !== (this.card.description ?? '').trim();
  }

  // Title and description share one save button, so they are saved together
  hasUnsavedChanges(): boolean {
    return this.titleChanged || this.descriptionChanged;
  }

  async saveChanges(): Promise<void> {
    if (!this.editedTitle.trim()) {
      this.snackBar.open(
        this.translate.instant('cards.detail.emptyTitleError'),
        this.translate.instant('common.close'),
        {
          duration: 3000,
        }
      );
      return;
    }

    if (!this.hasUnsavedChanges()) {
      return;
    }

    try {
      // An emptied description is sent as null, which clears it server-side
      const update: { title?: string; description?: string | null } = {};
      if (this.titleChanged) update.title = this.editedTitle.trim();
      if (this.descriptionChanged) update.description = this.editedDescription.trim() || null;

      this.cardsService.updateCard(this.card._id, update);
      this.card.title = this.editedTitle.trim();
      this.card.description = this.editedDescription.trim() || null;

      // Update the rendered markdown immediately for better UX
      this.renderTitle();
      this.renderDescription();

      this.titleChanged = false;
      this.descriptionChanged = false;
      this.stopEditing();
      this.snackBar.open(
        this.translate.instant('cards.detail.saved'),
        this.translate.instant('common.close'),
        { duration: 3000 }
      );
    } catch (error) {
      console.error('Error updating card:', error);
      this.snackBar.open(
        this.translate.instant('cards.detail.updateError'),
        this.translate.instant('common.close'),
        {
          duration: 3000,
        }
      );
    }
  }

  cancelChanges(): void {
    this.editedTitle = this.card.title;
    this.editedDescription = this.card.description ?? '';
    this.titleChanged = false;
    this.descriptionChanged = false;
    this.stopEditing();
  }

  private stopEditing(): void {
    this.isEditing = false;
    this.titleMention.close();
    this.descriptionMention.close();
  }

  // Tag editing methods
  addTag(event: MatChipInputEvent): void {
    const value = (event.value || '').trim();
    if (value && !this.editedTags.includes(value)) {
      this.editedTags.push(value);
    }
    event.chipInput!.clear();
  }

  removeTag(tag: string): void {
    const index = this.editedTags.indexOf(tag);
    if (index >= 0) {
      this.editedTags.splice(index, 1);
    }
  }

  addNewTag(): void {
    const value = this.newTag.trim();
    if (value && !this.editedTags.includes(value)) {
      this.editedTags.push(value);
      this.newTag = '';
    }
  }

  // Shared by the title and description textareas
  onEditKeydown(event: KeyboardEvent): void {
    if (event.key === 'Enter' && event.ctrlKey) {
      this.saveChanges();
    }
  }

  // Title textarea: lets the mention popup intercept navigation keys first
  onTitleKeydown(event: KeyboardEvent): void {
    if (this.titleMention.handleKeydown(event)) return;
    this.onEditKeydown(event);
  }

  onTitleRawInput(event: Event): void {
    this.titleMention.handleInput(event);
  }

  onTitleBlur(): void {
    this.titleMention.close();
  }

  // Description textarea: lets the mention popup intercept navigation keys first
  onDescriptionKeydown(event: KeyboardEvent): void {
    if (this.descriptionMention.handleKeydown(event)) return;
    this.onEditKeydown(event);
  }

  onDescriptionRawInput(event: Event): void {
    this.descriptionMention.handleInput(event);
  }

  onDescriptionBlur(): void {
    this.descriptionMention.close();
  }

  renderTitle(): void {
    if (!this.card.title) return;
    const htmlContent = this.md.render(this.card.title);
    this.renderedTitle = this.sanitizer.bypassSecurityTrustHtml(htmlContent);
  }

  renderDescription(): void {
    if (!this.card.description) {
      this.renderedDescription = null;
      return;
    }
    const htmlContent = highlightMentions(this.md.render(this.card.description));
    this.renderedDescription = this.sanitizer.bypassSecurityTrustHtml(htmlContent);
  }

  async copyCardContent(): Promise<void> {
    if (!this.card) return;

    await this.cardContentFormatterService.copySingleCard(this.card);
  }

  openCopyToWorkspaceDialog(): void {
    const dialogRef = this.dialog.open(CopyToWorkspaceDialogComponent, {
      data: { cardCount: 1 },
      width: '420px',
    });

    dialogRef.afterClosed().subscribe((result?: CopyToWorkspaceDialogResult) => {
      if (!result) return;
      this.cardsService.copyCardsToWorkspace(
        [this.card._id],
        result.organizationId,
        result.workspaceId
      );
    });
  }

  async deleteCard(): Promise<void> {
    if (this.isDeleting) return;

    try {
      this.isDeleting = true;
      await this.cardsService.deleteCard(this.card._id);
      this.dialogRef.close({ deleted: true });
    } catch (error) {
      console.error('Error deleting card:', error);
    } finally {
      this.isDeleting = false;
    }
  }

  getCollectionName(): string | null {
    if (!this.card.collection_id) return null;
    return this.collectionService.getCollectionNameById(this.card.collection_id);
  }

  getTypeIcon(card: Card): string {
    return CardsService.getTypeIcon(card);
  }

  getSourceLabel(type: string): string {
    return CardsService.getTypeLabel(type);
  }

  hasSourceMetadata(): boolean {
    return this.card.source?.metadata && Object.keys(this.card.source.metadata).length > 0;
  }

  getSourceMetadataEntries(): Array<{ key: string; value: any }> {
    if (!this.card.source?.metadata) return [];
    return Object.entries(this.card.source.metadata).map(([key, value]) => ({
      key,
      value: typeof value === 'object' ? JSON.stringify(value, null, 2) : String(value),
    }));
  }

  setReminder(reminder_date: Date): void {
    const hadReminder = this.card.hasActiveReminder();
    this.cardsService.setCardReminder(this.card._id, reminder_date);
    this.card.reminder_date = reminder_date;
    this.card.reminder_acknowledged = false;

    this.snackBar.open(
      this.translate.instant(hadReminder ? 'reminders.updated' : 'reminders.added'),
      this.translate.instant('common.close'),
      { duration: 3000 }
    );
  }

  clearReminder(): void {
    this.cardsService.setCardReminder(this.card._id, null);
    this.card.reminder_date = null;

    this.snackBar.open(
      this.translate.instant('reminders.removed'),
      this.translate.instant('common.close'),
      { duration: 3000 }
    );
  }

  async toggleHighPriority(): Promise<void> {
    try {
      const newPriorityState = !this.card.high_priority;

      const updateObservable = await this.apiService.updateCard(
        this.card.workspace_id,
        this.card._id,
        { high_priority: newPriorityState } as any
      );

      updateObservable.subscribe(() => {
        this.card.high_priority = newPriorityState;
        const message = newPriorityState
          ? this.translate.instant('cards.detail.priorityEnabled')
          : this.translate.instant('cards.detail.priorityDisabled');
        this.snackBar.open(message, this.translate.instant('common.close'), { duration: 3000 });
      });
    } catch (error) {
      console.error('Error updating priority:', error);
      this.snackBar.open(
        this.translate.instant('cards.detail.priorityUpdateError'),
        this.translate.instant('common.close'),
        {
          duration: 3000,
        }
      );
    }
  }

  async setStatus(status: CardStatus): Promise<void> {
    try {
      const updateObservable = await this.apiService.updateCard(
        this.card.workspace_id,
        this.card._id,
        { status } as any
      );

      updateObservable.subscribe(() => {
        this.card.status = status;
        const messages: { [key in CardStatus]: string } = {
          ongoing: 'cards.detail.markedOngoing',
          done: 'cards.detail.markedDone',
          expired: 'cards.detail.markedExpired',
        };
        this.snackBar.open(
          this.translate.instant(messages[status]),
          this.translate.instant('common.close'),
          { duration: 3000 }
        );
      });
    } catch (error) {
      console.error('Error updating status:', error);
      this.snackBar.open(
        this.translate.instant('cards.detail.statusUpdateError'),
        this.translate.instant('common.close'),
        {
          duration: 3000,
        }
      );
    }
  }

  setType(type: CardType): void {
    if (this.card.type === type) return;

    this.cardsService.setCardType(this.card._id, type);

    // Keep the open dialog in step with what the backend does to a card that
    // stops being a todo
    this.card.type = type;
    if (type === 'info') {
      this.card.status = 'ongoing';
      this.card.deadline = null;
    }

    this.snackBar.open(
      this.translate.instant(
        type === 'todo' ? 'cards.detail.convertedToTodo' : 'cards.detail.convertedToInfo'
      ),
      this.translate.instant('common.close'),
      { duration: 3000 }
    );
  }

  setDeadline(deadline: Date | null): void {
    this.cardsService.setCardDeadline(this.card._id, deadline);
    this.card.deadline = deadline;

    this.snackBar.open(
      this.translate.instant(deadline ? 'deadlines.updated' : 'deadlines.removed'),
      this.translate.instant('common.close'),
      { duration: 3000 }
    );
  }

  async toggleUnread(): Promise<void> {
    // Call the service method to toggle unread state
    this.cardsService.toggleCardUnread(this.card._id);
  }

  async toggleSticky(): Promise<void> {
    // Call the service method to toggle sticky state
    this.cardsService.toggleCardSticky(this.card._id);
  }

  editCardCollection(collectionId: string | null): void {
    this.cardsService.updateCard(this.card._id, { collection_id: collectionId });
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

  // Item selector methods for mat-menu
  openTagMenu(): void {
    const availableTags = this.cardsService.getAvailableTags();
    this.tagSelectorItems = availableTags.map(tag => ({
      id: tag,
      name: tag,
      displayValue: tag,
    }));
    this.tagSelectedIds = new Set(this.card.tags);
  }

  openCollectionMenu(): void {
    this.collectionSelectorItems = this.availableCollections.map(col => ({
      id: col._id,
      name: col.name,
      displayValue: col.name,
    }));
    this.collectionSelectedIds = this.card.collection_id
      ? new Set([this.card.collection_id])
      : new Set();
  }

  openStorylineSelector(): void {
    this.allStorylines$.pipe(take(1)).subscribe(allStorylines => {
      this.cardStorylines$.pipe(take(1)).subscribe(cardStorylines => {
        this.storylineSelectorItems = allStorylines.map(s => ({
          id: s.id,
          displayValue: s.name,
          name: s.name,
        }));
        this.storylineSelectedIds = new Set(cardStorylines.map(s => s.id));
      });
    });
  }

  onSelectorOpenStorylineDialog(name: string): void {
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
      width: '400px',
      data: {},
    });

    dialogRef.afterClosed().subscribe(result => {
      if (result) {
        this.storylineService.addStoryline(
          result.name,
          result.colorIndex,
          (created: any) => {
            // Add the card to the newly created storyline
            this.storylineService.addCardToStoryline(created._id, this.card, this.cardsService);
            this.snackBar.open(
              this.translate.instant('cards.detail.storylineCreatedAssigned', {
                name: result.name,
              }),
              this.translate.instant('common.close'),
              {
                duration: 3000,
              }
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

  onTagsSelected(selectedIds: Set<string>): void {
    const selectedTags = Array.from(selectedIds).sort();
    const tagsChanged =
      selectedTags.length !== this.card.tags.length ||
      !selectedTags.every(tag => this.card.tags.includes(tag));

    if (tagsChanged) {
      this.cardsService.updateCard(this.card._id, { tags: selectedTags });
      this.card.tags = selectedTags;
      this.snackBar.open(
        this.translate.instant('cards.detail.tagsUpdated'),
        this.translate.instant('common.close'),
        { duration: 3000 }
      );
    }
  }

  onTagCreated(tagName: string): void {
    if (!this.card.tags.includes(tagName)) {
      this.card.tags.push(tagName);
      this.card.tags.sort();
      this.cardsService.updateCard(this.card._id, { tags: this.card.tags });

      // Update tagSelectorItems to include the newly created tag
      const newTag: ItemSelectorItem = {
        id: tagName,
        name: tagName,
        displayValue: tagName,
      };

      // Check if tag already exists in the list, if not add it
      if (!this.tagSelectorItems.find(item => item.id === tagName)) {
        this.tagSelectorItems = [...this.tagSelectorItems, newTag];
      }

      // Update the selected tags to include the newly created tag
      this.tagSelectedIds = new Set([...this.tagSelectedIds, tagName]);

      this.snackBar.open(
        this.translate.instant('cards.detail.tagCreatedAdded', { name: tagName }),
        this.translate.instant('common.close'),
        {
          duration: 3000,
        }
      );
    }
  }

  onCollectionSelected(selectedIds: Set<string>): void {
    const selectedCollectionId = selectedIds.size > 0 ? Array.from(selectedIds)[0] : null;

    if (selectedCollectionId !== this.card.collection_id) {
      this.cardsService.updateCard(this.card._id, { collection_id: selectedCollectionId });
      this.card.collection_id = selectedCollectionId;
      this.snackBar.open(
        this.translate.instant('cards.detail.collectionUpdated'),
        this.translate.instant('common.close'),
        { duration: 3000 }
      );
    }
  }

  onCollectionCreated(collectionName: string): void {
    if (this.cardsService.workspaceId) {
      this.collectionService
        .createCollection(this.cardsService.workspaceId, collectionName)
        .then(() => {
          this.availableCollections = this.collectionService.getManualCollections();
          const newCollection = this.availableCollections.find(c => c.name === collectionName);
          if (newCollection) {
            this.cardsService.updateCard(this.card._id, { collection_id: newCollection._id });
            this.card.collection_id = newCollection._id;
            this.snackBar.open(
              this.translate.instant('cards.detail.collectionCreatedAssigned', {
                name: collectionName,
              }),
              this.translate.instant('common.close'),
              { duration: 3000 }
            );
          }
        });
    }
  }

  updateStorylines(selectedIds: Set<string>): void {
    this.cardStorylines$.pipe(take(1)).subscribe(currentStorylines => {
      const currentIds = new Set(currentStorylines.map(s => s.id));

      // Find removed storylines
      const removed = Array.from(currentIds).filter(id => !selectedIds.has(id));
      // Find added storylines
      const added = Array.from(selectedIds).filter(id => !currentIds.has(id));

      // Apply removals
      removed.forEach(storylineId => {
        this.storylineService.removeCardFromStoryline(storylineId, this.card._id);
      });

      // Apply additions
      if (added.length > 0) {
        added.forEach(storylineId => {
          this.storylineService.addCardToStoryline(storylineId, this.card, this.cardsService);
        });
      }

      if (removed.length > 0 || added.length > 0) {
        this.snackBar.open(
          this.translate.instant('cards.detail.storylinesUpdated'),
          this.translate.instant('common.close'),
          { duration: 3000 }
        );
      }
    });
  }

  // Drag overlay handlers
  @HostListener('dragenter', ['$event'])
  onDragEnter(event: DragEvent): void {
    event.preventDefault();
    // Only show overlay if we have files
    if (this.hasFiles(event) && this.attachmentManager) {
      this.dragOverCounter++;
      if (this.dragOverCounter === 1) this.showDragOverlay = true;
    }
  }

  @HostListener('dragleave', ['$event'])
  onDragLeave(event: DragEvent): void {
    event.preventDefault();
    this.dragOverCounter--;
    if (this.dragOverCounter === 0) this.showDragOverlay = false;
  }

  @HostListener('drop', ['$event'])
  onDrop(event: DragEvent): void {
    event.preventDefault();
    this.showDragOverlay = false;
    this.dragOverCounter = 0;

    // Handle the dropped files only if attachment manager allows it
    const files = event.dataTransfer?.files;
    if (files && files.length > 0 && this.attachmentManager) {
      this.attachmentManager.handleFiles(Array.from(files));
    }
  }

  @HostListener('dragover', ['$event'])
  onDragOver(event: DragEvent): void {
    event.preventDefault();
  }

  @HostListener('window:keydown', ['$event'])
  handleSaveShortcut(event: KeyboardEvent): void {
    const isSaveKey = (event.ctrlKey || event.metaKey) && event.key === 's';
    if (isSaveKey && this.hasUnsavedChanges()) {
      event.preventDefault();
      this.saveChanges();
    }
  }

  private hasFiles(event: DragEvent): boolean {
    return event.dataTransfer?.types.includes('Files') || false;
  }
}
