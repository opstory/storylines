import { Component, Inject, OnInit, OnDestroy, ChangeDetectorRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { SharedMaterialModule } from '../../../../../shared/shared-material.module';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { Observable } from 'rxjs';
import { Card } from '../../../../../models/card';
import { CardsService } from '../../../../../services/cards.service';
import { TranslateService } from '@ngx-translate/core';

@Component({
  selector: 'app-deleted-cards-dialog',
  imports: [CommonModule, SharedMaterialModule],
  templateUrl: './deleted-cards-dialog.component.html',
  styleUrl: './deleted-cards-dialog.component.scss',
})
export class DeletedCardsDialogComponent implements OnInit, OnDestroy {
  deletedCards$: Observable<Card[]>;
  loading = true;
  private cardsService: CardsService;
  private timeUpdateInterval?: number;

  constructor(
    private dialogRef: MatDialogRef<DeletedCardsDialogComponent>,
    private cdr: ChangeDetectorRef,
    private translate: TranslateService,
    @Inject(MAT_DIALOG_DATA) public data: { cardsService: CardsService }
  ) {
    this.cardsService = data.cardsService;
    this.deletedCards$ = this.cardsService.getDeletedCards();
  }

  ngOnInit(): void {
    this.loadDeletedCards();
  }

  ngOnDestroy(): void {
    if (this.timeUpdateInterval) {
      clearInterval(this.timeUpdateInterval);
    }
  }

  loadDeletedCards(): void {
    this.loading = true;

    this.cardsService
      .loadDeletedCards()
      .then(() => {
        this.loading = false;
      })
      .catch(error => {
        console.error('Error loading deleted cards:', error);
        this.loading = false;
      });
  }

  restoreCard(deletedCard: Card): void {
    this.cardsService.restoreCard(deletedCard._id);
  }

  trackByDeletedCardId(index: number, deletedCard: Card): string {
    return deletedCard._id;
  }

  getTimeUntilDeletion(deletedCard: Card): string {
    if (!deletedCard.deleted_at) return this.translate.instant('deletedCards.unknownDate');

    const deletedAt = new Date(deletedCard.deleted_at);
    const expiresAt = new Date(deletedAt.getTime() + 24 * 60 * 60 * 1000); // Add 24 hours
    const now = new Date();
    const timeRemaining = expiresAt.getTime() - now.getTime();

    if (timeRemaining <= 0) return this.translate.instant('deletedCards.imminent');

    const hours = Math.floor(timeRemaining / (1000 * 60 * 60));
    const minutes = Math.floor((timeRemaining % (1000 * 60 * 60)) / (1000 * 60));

    if (hours > 0) return `${hours}h ${minutes}m`;
    return `${minutes}m`;
  }

  close(): void {
    this.dialogRef.close();
  }
}
