import { Injectable } from '@angular/core';
import { MatDialog, MatDialogRef } from '@angular/material/dialog';
import { CardDetailDialogComponent } from '../components/card/card-detail-dialog/card-detail-dialog.component';
import { Card } from '../models/card';
import { CardsService } from './cards.service';
import { StorylineService } from './storyline.service';
import { DragStateService } from './drag-state.service';

@Injectable({
  providedIn: 'root',
})
export class CardDetailDialogService {
  private currentDialogRef: MatDialogRef<CardDetailDialogComponent> | null = null;

  constructor(
    private dialog: MatDialog,
    private dragStateService: DragStateService
  ) {}

  // Opens a card detail dialog. If another dialog is already open, it will be closed first.
  openCardDetailDialog(
    card: Card,
    cardsService: CardsService,
    storylineService?: StorylineService
  ): MatDialogRef<CardDetailDialogComponent> {
    // Clear grouped card selection
    this.dragStateService.clearGroup();

    // Close existing dialog if open
    if (this.currentDialogRef && this.currentDialogRef.getState() !== 2) {
      this.currentDialogRef.close();
    }

    // Open new dialog
    this.currentDialogRef = this.dialog.open(CardDetailDialogComponent, {
      data: {
        card: card,
        cardsService: cardsService,
        storylineService: storylineService,
      },
      maxWidth: '90vw',
      panelClass: 'card-dialog-container',
    });

    // Clean up reference when dialog is closed
    this.currentDialogRef.afterClosed().subscribe(() => {
      this.currentDialogRef = null;
    });

    return this.currentDialogRef;
  }

  // Closes the currently open card detail dialog if any
  closeCardDetailDialog(): void {
    if (this.currentDialogRef && this.currentDialogRef.getState() !== 2) {
      this.currentDialogRef.close();
    }
  }
}
