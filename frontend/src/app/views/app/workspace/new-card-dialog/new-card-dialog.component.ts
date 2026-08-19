import { AfterViewInit, Component, inject, ViewChild, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { SharedMaterialModule } from '../../../../shared/shared-material.module';
import { MAT_DIALOG_DATA, MatDialogRef, MatDialog } from '@angular/material/dialog';
import { CardCreation, CardType } from '../../../../models/card';
import { SegmentedControlComponent as RteSegmentedControlComponent } from '@design-system-rte/angular';
import { SegmentOptions } from '@design-system-rte/core/components/segmented-control/segmented-control.interface';
import { TranslateService } from '@ngx-translate/core';
import { COMMA, ENTER } from '@angular/cdk/keycodes';
import { MatChipInputEvent } from '@angular/material/chips';
import {
  PendingAttachmentManagerComponent,
  PendingAttachment,
} from '../../../../components/attachment-manager/pending-attachment-manager.component';
import { CardParserService } from '../../../../services/card-parser.service';
import { PastePreviewDialogComponent } from '../../../../components/paste-preview-dialog/paste-preview-dialog.component';
import { combineDateAndTime, formatTimeOfDay } from '../../../../utils/deadline';
import { StorylineImportService } from '../../../../services/storyline-import.service';
import { CardsService } from '../../../../services/cards.service';

export interface NewCardDialogData extends Partial<CardCreation> {
  title?: string;
  // Files pasted/dropped before the dialog was opened, added to the attachment manager on init
  initialFiles?: File[];
}

@Component({
  selector: 'app-new-card-dialog',
  templateUrl: './new-card-dialog.component.html',
  styleUrls: ['./new-card-dialog.component.scss'],
  standalone: true,
  imports: [
    CommonModule,
    SharedMaterialModule,
    PendingAttachmentManagerComponent,
    RteSegmentedControlComponent,
  ],
})
export class NewCardDialogComponent implements AfterViewInit {
  @ViewChild(PendingAttachmentManagerComponent)
  attachmentManager!: PendingAttachmentManagerComponent;

  readonly dialogRef = inject(MatDialogRef<NewCardDialogComponent>);
  readonly dialog = inject(MatDialog);
  readonly data = inject<NewCardDialogData>(MAT_DIALOG_DATA);
  readonly cardParserService = inject(CardParserService);
  readonly translate = inject(TranslateService);
  readonly storylineImportService = inject(StorylineImportService);
  readonly cardsService = inject(CardsService);
  readonly title = signal(this.data.title ?? '');
  readonly tags = signal<string[]>(this.data.tags || []);
  readonly type = signal<CardType>(this.data.type || 'info');
  // Deadline date and time of day are held apart, then combined on submit
  readonly deadlineDate = signal<Date | null>(this.data.deadline ?? null);
  readonly deadlineTime = signal<string>(formatTimeOfDay(this.data.deadline ?? new Date()));
  readonly separatorKeysCodes = [ENTER, COMMA] as const;
  newTag: string = '';
  pendingAttachments: PendingAttachment[] = [];
  pastedText: string = '';

  readonly typeOptions: SegmentOptions[] = [
    { id: 'info', label: this.translate.instant('cards.menu.typeInfo') },
    { id: 'todo', label: this.translate.instant('cards.menu.typeTodo') },
  ];

  onTypeChange(typeId: string): void {
    this.type.set(typeId as CardType);
    // Only todo cards carry a deadline
    if (typeId !== 'todo') this.deadlineDate.set(null);
  }

  onDeadlineDateChange(date: Date | null): void {
    this.deadlineDate.set(date);
  }

  /** The date and time of day as one moment, or null when no date was picked. */
  deadline(): Date | null {
    const date = this.deadlineDate();
    return date ? combineDateAndTime(date, this.deadlineTime()) : null;
  }

  isTodo(): boolean {
    return this.type() === 'todo';
  }

  ngAfterViewInit(): void {
    // Deferred so the attachment manager's own change detection isn't disrupted mid-init
    if (this.data.initialFiles?.length) {
      setTimeout(() => this.attachmentManager.handleFiles(this.data.initialFiles!));
    }
  }

  onNoClick(): void {
    this.dialogRef.close();
  }

  addTag(event: MatChipInputEvent): void {
    const value = (event.value || '').trim();

    // Add tag
    if (value) this.tags.update(tags => [...tags, value]);

    // Clear the input value
    event.chipInput.clear();
  }

  removeTag(tag: string): void {
    this.tags.update(tags => tags.filter(t => t !== tag));
  }

  isNewCardValid(): boolean {
    return this.title().trim() !== '' || this.hasAttachments();
  }

  handleKeydown(event: KeyboardEvent): void {
    if (event.key === 'Enter') {
      // Only proceed if form is valid
      if (this.isNewCardValid()) {
        event.preventDefault();
        this.dialogRef.close(this.getCardCreationData());
      }
    }
  }

  getFinalTags(): string[] {
    const currentTags = [...this.tags()];

    // Add the pending tag if it exists and isn't already in the list
    const trimmedTag = this.newTag.trim();
    if (trimmedTag && !currentTags.includes(trimmedTag)) currentTags.push(trimmedTag);

    return currentTags;
  }

  onAttachmentsChange(attachments: PendingAttachment[]): void {
    this.pendingAttachments = attachments;
  }

  hasAttachments(): boolean {
    return this.pendingAttachments.length > 0;
  }

  getCardCreationData() {
    return {
      title: this.title(),
      tags: this.getFinalTags(),
      type: this.type(),
      deadline: this.isTodo() ? this.deadline() : null,
      attachments: this.pendingAttachments,
    };
  }

  createCard(): void {
    if (this.isNewCardValid()) this.dialogRef.close(this.getCardCreationData());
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
          if (success) this.dialogRef.close();
        });
      return;
    }

    // Parse the pasted content
    const parsedCards = this.cardParserService.parseContent(trimmedText);

    if (parsedCards.length === 0) return;

    // Open the paste preview dialog
    const previewRef = this.dialog.open(PastePreviewDialogComponent, {
      data: { cards: parsedCards },
      width: '600px',
    });

    previewRef.afterClosed().subscribe(confirmed => {
      if (confirmed) {
        // Close the new card dialog after successful creation
        this.dialogRef.close();
      }
    });
  }

  handlePastedKeydown(event: KeyboardEvent): void {
    // Trigger on Ctrl+Enter or Cmd+Enter
    if ((event.ctrlKey || event.metaKey) && event.key === 'Enter') {
      event.preventDefault();
      this.handlePastedText();
    }
  }
}
