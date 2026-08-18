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
  private currentCardId: string | null = null;

  constructor(
    private dialog: MatDialog,
    private dragStateService: DragStateService
  ) {}

  // Opens a card detail dialog. If another dialog is already open for a different card,
  // it will be closed first. If it's already open for the same card, it is left as-is.
  openCardDetailDialog(
    card: Card,
    cardsService: CardsService,
    storylineService?: StorylineService
  ): MatDialogRef<CardDetailDialogComponent> {
    // Clear grouped card selection
    this.dragStateService.clearGroup();

    const isDialogOpen = !!this.currentDialogRef && this.currentDialogRef.getState() !== 2;

    // Already open on the same card: nothing to do
    if (isDialogOpen && this.currentCardId === card._id) return this.currentDialogRef!;

    // Close existing dialog if open on a different card
    if (isDialogOpen) this.currentDialogRef!.close();

    // Open new dialog
    const dialogRef = this.dialog.open(CardDetailDialogComponent, {
      data: {
        card: card,
        cardsService: cardsService,
        storylineService: storylineService,
      },
      maxWidth: '90vw',
      panelClass: 'card-dialog-container',
    });
    this.currentDialogRef = dialogRef;
    this.currentCardId = card._id;

    // Clean up reference when dialog is closed, but only if it's still the tracked one
    // (a newer dialog may have replaced it before this one's close animation finished)
    dialogRef.afterClosed().subscribe(() => {
      if (this.currentDialogRef === dialogRef) {
        this.currentDialogRef = null;
        this.currentCardId = null;
      }
    });

    return dialogRef;
  }

  // Closes the currently open card detail dialog if any
  closeCardDetailDialog(): void {
    if (this.currentDialogRef && this.currentDialogRef.getState() !== 2) {
      this.currentDialogRef.close();
    }
  }
}
