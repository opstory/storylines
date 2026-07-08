import { Component, Inject, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { SharedMaterialModule } from '../../shared/shared-material.module';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { ParsedCardData } from '../../services/card-parser.service';
import { CardPreviewComponent } from '../card/card-preview/card-preview.component';
import { CardsService } from '../../services/cards.service';
import { MatSnackBar } from '@angular/material/snack-bar';
import { TranslateService } from '@ngx-translate/core';

@Component({
  selector: 'app-paste-preview-dialog',
  standalone: true,
  imports: [CommonModule, SharedMaterialModule, CardPreviewComponent],
  templateUrl: './paste-preview-dialog.component.html',
  styleUrls: ['./paste-preview-dialog.component.scss'],
})
export class PastePreviewDialogComponent {
  cards: ParsedCardData[];
  isCreating = false;
  errorMessage: string | null = null;

  readonly cardsService = inject(CardsService);
  readonly snackBar = inject(MatSnackBar);
  readonly translate = inject(TranslateService);

  get currentDateExample(): string {
    const now = new Date();
    const day = String(now.getDate()).padStart(2, '0');
    const month = String(now.getMonth() + 1).padStart(2, '0');
    const year = now.getFullYear();
    const hours = String(now.getHours()).padStart(2, '0');
    const minutes = String(now.getMinutes()).padStart(2, '0');
    return `${day}/${month}/${year} ${hours}h${minutes}`;
  }

  constructor(
    public dialogRef: MatDialogRef<PastePreviewDialogComponent>,
    @Inject(MAT_DIALOG_DATA) data: { cards: ParsedCardData[] }
  ) {
    this.cards = data.cards;
  }

  removeCard(index: number): void {
    this.cards.splice(index, 1);

    if (this.cards.length === 0) this.dialogRef.close();
  }

  async createCards(): Promise<void> {
    this.isCreating = true;
    this.errorMessage = null;

    try {
      await this.cardsService.createMultipleCardsAsync(this.cards);
      // Close the dialog after successful creation
      this.dialogRef.close(true);
    } catch (error: any) {
      this.isCreating = false;
      const errorMsg = error?.message || this.translate.instant('pastePreview.createError');
      this.errorMessage = errorMsg;
      console.error('Error creating cards:', error);
    }
  }
}
