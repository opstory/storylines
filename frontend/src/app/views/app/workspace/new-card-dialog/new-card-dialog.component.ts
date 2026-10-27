import {
  AfterViewInit,
  Component,
  ElementRef,
  EventEmitter,
  HostListener,
  inject,
  Input,
  OnDestroy,
  Output,
  ViewChild,
  computed,
  signal,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { OverlayContainer } from '@angular/cdk/overlay';
import { MatMenuModule, MatMenuTrigger } from '@angular/material/menu';
import { MatTooltipModule } from '@angular/material/tooltip';
import { CardCreation, CardCreationWithAttachments, CardType } from '../../../../models/card';
import {
  ButtonComponent,
  ChipComponent,
  DatepickerComponent,
  IconButtonComponent,
  ModalDirective,
  RadioButtonGroupComponent,
  SegmentedControlComponent as RteSegmentedControlComponent,
  SwitchComponent,
  TabComponent,
  TextareaComponent,
  TimePickerComponent,
} from '@design-system-rte/angular';
import { SegmentOptions } from '@design-system-rte/core/components/segmented-control/segmented-control.interface';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import {
  PendingAttachmentManagerComponent,
  PendingAttachment,
} from '../../../../components/attachment-manager/pending-attachment-manager.component';
import { CardParserService, ParsedCardData } from '../../../../services/card-parser.service';
import {
  ItemSelectorComponent,
  ItemSelectorItem,
} from '../../../../components/item-selector/item-selector.component';
import { PastePreviewDialogComponent } from '../../../../components/paste-preview-dialog/paste-preview-dialog.component';
import { combineDateAndTime } from '../../../../utils/deadline';
import { StorylineImportService } from '../../../../services/storyline-import.service';
import { CardsService } from '../../../../services/cards.service';
import { ModalStackService } from '../../../../services/modal-stack.service';

export interface NewCardDialogData extends Partial<CardCreation> {
  title?: string;
  // Files pasted/dropped before the dialog was opened, added to the attachment manager on init
  initialFiles?: File[];
}

type TimeOfDay = { hh: string; mm: string; ss: string };
type EcheanceChoice = 'upcoming' | 'precise';

function toTimeOfDay(date: Date): TimeOfDay {
  return {
    hh: `${date.getHours()}`.padStart(2, '0'),
    mm: `${date.getMinutes()}`.padStart(2, '0'),
    ss: '00',
  };
}

@Component({
  selector: 'app-new-card-dialog',
  templateUrl: './new-card-dialog.component.html',
  styleUrls: ['./new-card-dialog.component.scss'],
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    TranslateModule,
    ButtonComponent,
    ChipComponent,
    DatepickerComponent,
    IconButtonComponent,
    ModalDirective,
    RadioButtonGroupComponent,
    RteSegmentedControlComponent,
    SwitchComponent,
    TabComponent,
    TextareaComponent,
    TimePickerComponent,
    ItemSelectorComponent,
    MatMenuModule,
    MatTooltipModule,
    PendingAttachmentManagerComponent,
    PastePreviewDialogComponent,
  ],
})
export class NewCardDialogComponent implements AfterViewInit, OnDestroy {
  @Input() data: NewCardDialogData = {};
  // Hide the "Paste text" tab, for hosts that need to act on the created card via confirm
  @Input() allowPaste = true;
  @Output() confirm = new EventEmitter<CardCreationWithAttachments>();
  @Output() cancel = new EventEmitter<void>();

  @ViewChild('modalHost') modalHost!: ModalDirective;

  readonly cardParserService = inject(CardParserService);
  readonly translate = inject(TranslateService);
  readonly storylineImportService = inject(StorylineImportService);
  readonly cardsService = inject(CardsService);
  private readonly modalStackService = inject(ModalStackService);
  private readonly overlayContainer = inject(OverlayContainer);
  private unregisterModal?: () => void;

  readonly selectedTabId = signal<'create' | 'paste'>('create');
  readonly title = signal('');
  readonly description = signal('');
  readonly tags = signal<string[]>([]);
  readonly type = signal<CardType>('info');

  // Deadline ("Echéance"): a vague "upcoming" choice, or a precise date + time
  readonly echeance = signal<EcheanceChoice>('upcoming');
  readonly deadlineDate = signal<Date | null>(null);
  readonly deadlineTime = signal<TimeOfDay>(toTimeOfDay(new Date()));

  readonly addReminder = signal(false);
  readonly reminderDate = signal<Date | null>(null);
  readonly reminderTime = signal<TimeOfDay>(toTimeOfDay(new Date()));

  readonly availableTags = signal<string[]>([]);
  // Tags on the card but not yet used in the workspace (prefilled or just created) are listed too
  readonly tagItems = computed<ItemSelectorItem[]>(() =>
    [...new Set([...this.availableTags(), ...this.tags()])].map(tag => ({
      id: tag,
      name: tag,
      displayValue: tag,
    }))
  );
  readonly tagSelectedIds = computed(() => new Set(this.tags()));

  pendingAttachments: PendingAttachment[] = [];
  pastedText: string = '';
  pastePreviewCards: ParsedCardData[] | null = null;

  readonly tabOptions = [
    {
      id: 'create',
      label: this.translate.instant('newCardDialog.createTab'),
      panelId: 'create-panel',
    },
    {
      id: 'paste',
      label: this.translate.instant('newCardDialog.pasteTab'),
      panelId: 'paste-panel',
    },
  ];

  readonly typeOptions: SegmentOptions[] = [
    { id: 'info', label: this.translate.instant('cards.menu.typeInfo') },
    { id: 'todo', label: this.translate.instant('cards.menu.typeTodo') },
  ];

  readonly echeanceOptions = [
    { label: this.translate.instant('newCardDialog.echeanceUpcoming'), value: 'upcoming' },
    { label: this.translate.instant('newCardDialog.echeancePrecise'), value: 'precise' },
  ];

  ngAfterViewInit(): void {
    this.title.set(this.data.title ?? '');
    this.description.set(this.data.description ?? '');
    this.tags.set(this.data.tags || []);
    this.type.set(this.data.type || 'info');
    if (this.data.deadline) {
      this.echeance.set('precise');
      this.deadlineDate.set(this.data.deadline);
      this.deadlineTime.set(toTimeOfDay(this.data.deadline));
    }

    // Deferred so the attachment manager's own change detection isn't disrupted mid-init
    if (this.data.initialFiles?.length) {
      setTimeout(() => this.attachmentManager?.handleFiles(this.data.initialFiles!));
    }

    this.modalHost.showModal();
    this.unregisterModal = this.modalStackService.registerCustomModal();

    // Deferred to the same tick as the modal's own open animation, so the
    // textarea is actually focusable by the time we reach it
    setTimeout(() => this.contentTextareaRef?.nativeElement.querySelector('textarea')?.focus());
  }

  ngOnDestroy(): void {
    this.unregisterModal?.();
    this.setOverlaysAboveModal(false);
  }

  @ViewChild(PendingAttachmentManagerComponent)
  attachmentManager?: PendingAttachmentManagerComponent;

  @ViewChild('tagMenuTrigger') tagMenuTrigger?: MatMenuTrigger;

  @ViewChild('contentTextarea', { read: ElementRef })
  contentTextareaRef?: ElementRef<HTMLElement>;

  onTabChange(tabId: string): void {
    this.selectedTabId.set(tabId as 'create' | 'paste');
  }

  onTitleInput(event: Event): void {
    this.title.set((event.target as HTMLTextAreaElement).value);
  }

  onDescriptionInput(event: Event): void {
    this.description.set((event.target as HTMLTextAreaElement).value);
  }

  onPasteInput(event: Event): void {
    this.pastedText = (event.target as HTMLTextAreaElement).value;
  }

  onTypeChange(typeId: string): void {
    this.type.set(typeId as CardType);
    if (typeId !== 'todo') {
      this.echeance.set('upcoming');
      this.deadlineDate.set(null);
      this.addReminder.set(false);
      this.reminderDate.set(null);
    }
  }

  isTodo(): boolean {
    return this.type() === 'todo';
  }

  onEcheanceChange(value: string): void {
    this.echeance.set(value as EcheanceChoice);
    if (value === 'precise' && !this.deadlineDate()) this.setDeadlineIn(60);
  }

  onDeadlineDateChange(date: Date | null): void {
    this.deadlineDate.set(date);
  }

  setDeadlineIn(minutes: number): void {
    const target = new Date(Date.now() + minutes * 60000);
    this.echeance.set('precise');
    this.deadlineDate.set(target);
    this.deadlineTime.set(toTimeOfDay(target));
  }

  /** The deadline date and time of day as one moment, or null when no date was picked. */
  deadline(): Date | null {
    const date = this.deadlineDate();
    if (!date) return null;
    return combineDateAndTime(date, `${this.deadlineTime().hh}:${this.deadlineTime().mm}`);
  }

  onReminderToggle(event: Event): void {
    const checked = (event.target as HTMLInputElement).checked;
    this.addReminder.set(checked);
    if (checked && !this.reminderDate()) this.setReminderIn(10);
  }

  onReminderDateChange(date: Date | null): void {
    this.reminderDate.set(date);
  }

  canUseDeadlineForReminder(): boolean {
    return this.echeance() === 'precise' && !!this.deadlineDate();
  }

  setReminderAtDeadline(): void {
    const deadline = this.deadline();
    if (!deadline) return;
    this.reminderDate.set(deadline);
    this.reminderTime.set(toTimeOfDay(deadline));
  }

  setReminderIn(minutes: number): void {
    const target = new Date(Date.now() + minutes * 60000);
    this.reminderDate.set(target);
    this.reminderTime.set(toTimeOfDay(target));
  }

  reminderDateTime(): Date | null {
    const date = this.reminderDate();
    if (!date) return null;
    return combineDateAndTime(date, `${this.reminderTime().hh}:${this.reminderTime().mm}`);
  }

  openTagMenu(): void {
    this.availableTags.set(this.cardsService.getAvailableTags());
  }

  // The RTE modal and the Material overlay container share z-index 1000, so which one
  // shows on top depends on which was added to the DOM first: lift the container while
  // the tag menu is open, or it can end up hidden behind this dialog
  setOverlaysAboveModal(above: boolean): void {
    this.overlayContainer.getContainerElement().style.zIndex = above ? '1001' : '';
  }

  // Keys typed in the menu must not reach the document, where Escape closes this whole
  // dialog, nor the mat-menu, whose type-ahead would steal keys typed in the search field
  onTagMenuKeydown(event: KeyboardEvent): void {
    event.stopPropagation();
    if (event.key === 'Escape') this.tagMenuTrigger?.closeMenu();
  }

  onTagsSelected(selectedIds: Set<string>): void {
    this.tags.set(Array.from(selectedIds));
  }

  onTagCreated(tagName: string): void {
    if (!this.tags().includes(tagName)) this.tags.update(tags => [...tags, tagName]);
  }

  removeTag(tag: string): void {
    this.tags.update(tags => tags.filter(t => t !== tag));
  }

  onAttachmentsChange(attachments: PendingAttachment[]): void {
    this.pendingAttachments = attachments;
  }

  hasAttachments(): boolean {
    return this.pendingAttachments.length > 0;
  }

  isNewCardValid(): boolean {
    return this.title().trim() !== '' || this.hasAttachments();
  }

  getCardCreationData(): CardCreationWithAttachments {
    return {
      title: this.title(),
      description: this.description().trim() || undefined,
      tags: this.tags(),
      type: this.type(),
      deadline: this.isTodo() && this.echeance() === 'precise' ? this.deadline() : null,
      reminder_date: this.isTodo() && this.addReminder() ? this.reminderDateTime() : undefined,
      attachments: this.pendingAttachments,
    };
  }

  onCancel(): void {
    this.cancel.emit();
  }

  createCard(): void {
    if (this.isNewCardValid()) this.confirm.emit(this.getCardCreationData());
  }

  // The DS modal has no output for closes it triggers itself (Escape, click outside),
  // so without this the host never learns the dialog closed and can't reopen it.
  @HostListener('document:keydown', ['$event'])
  onDocumentKeydown(event: KeyboardEvent): void {
    if (this.pastePreviewCards) return; // let the paste-preview sub-dialog handle its own Escape

    if (event.key === 'Escape') {
      this.cancel.emit();
      return;
    }
    if (
      (event.ctrlKey || event.metaKey) &&
      event.key === 'Enter' &&
      this.selectedTabId() === 'create'
    ) {
      if (this.isNewCardValid()) {
        event.preventDefault();
        this.createCard();
        this.modalHost.close();
      }
    }
  }

  handlePastedText(): void {
    const trimmedText = this.pastedText.trim();
    if (trimmedText === '') return;

    // A storyline exported via "Copy content" is recreated as a whole storyline,
    // not parsed as individual unrelated cards
    const storylineImport = this.cardParserService.parseMermaidKanbanStoryline(trimmedText);
    if (storylineImport) {
      this.storylineImportService
        .confirmAndImport(storylineImport, this.cardsService)
        .then(success => {
          if (success) this.modalHost.close();
        });
      return;
    }

    // Parse the pasted content
    const parsedCards = this.cardParserService.parseContent(trimmedText);

    if (parsedCards.length === 0) return;

    this.pastePreviewCards = parsedCards;
  }

  onPastePreviewCreated(): void {
    this.pastePreviewCards = null;
    this.modalHost.close();
  }

  onPastePreviewCancelled(): void {
    this.pastePreviewCards = null;
  }

  handlePastedKeydown(event: KeyboardEvent): void {
    // Trigger on Ctrl+Enter or Cmd+Enter
    if ((event.ctrlKey || event.metaKey) && event.key === 'Enter') {
      event.preventDefault();
      this.handlePastedText();
    }
  }
}
