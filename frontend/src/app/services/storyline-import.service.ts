import { Injectable, inject } from '@angular/core';
import { MatDialog } from '@angular/material/dialog';
import { MatSnackBar } from '@angular/material/snack-bar';
import { TranslateService } from '@ngx-translate/core';
import { firstValueFrom } from 'rxjs';
import { StorylineService } from './storyline.service';
import { CardsService } from './cards.service';
import { ParsedStorylineImport } from './card-parser.service';
import { CardCreation } from '../models/card';
import { ConfirmDialogComponent } from '../shared/components/confirm-dialog/confirm-dialog.component';

// Confirms and creates a storyline (and its cards) parsed from a pasted Mermaid
// kanban export, shared by the global workspace paste handler and the new-card
// dialog's paste tab so both entry points behave the same way.
@Injectable({
  providedIn: 'root',
})
export class StorylineImportService {
  private dialog = inject(MatDialog);
  private snackBar = inject(MatSnackBar);
  private translate = inject(TranslateService);
  private storylineService = inject(StorylineService);

  // Resolves true only once the storyline was actually created, so callers can
  // decide whether to close their own dialog.
  async confirmAndImport(
    parsed: ParsedStorylineImport,
    cardsService: CardsService
  ): Promise<boolean> {
    const name = parsed.name || this.translate.instant('storylinePanel.importedDefaultName');

    const dialogRef = this.dialog.open(ConfirmDialogComponent, {
      data: {
        title: this.translate.instant('storylinePanel.importConfirmTitle'),
        message: this.translate.instant('storylinePanel.importConfirmMessage', {
          name,
          count: parsed.cards.length,
        }),
        confirmButtonText: this.translate.instant('common.create'),
        cancelButtonText: this.translate.instant('common.cancel'),
      },
    });

    const confirmed = await firstValueFrom(dialogRef.afterClosed());
    if (!confirmed) return false;

    return this.import(name, parsed, cardsService);
  }

  private async import(
    name: string,
    parsed: ParsedStorylineImport,
    cardsService: CardsService
  ): Promise<boolean> {
    const cardsToCreate: CardCreation[] = parsed.cards.map(card => ({
      title: card.title,
      tags: card.tags.length > 0 ? card.tags : undefined,
      type: card.type,
      status: card.status,
    }));

    try {
      const { count } = await this.storylineService.importStorylineFromKanban(
        name,
        cardsToCreate,
        cardsService
      );

      this.snackBar.open(
        this.translate.instant('storylinePanel.importSuccess', { name, count }),
        this.translate.instant('common.close'),
        { duration: 3000 }
      );
      return true;
    } catch (error: any) {
      const message =
        error?.message === 'storyline-limit-reached'
          ? this.translate.instant('storylinePanel.maxReachedTooltip', {
              max: this.storylineService.maxStorylines,
            })
          : this.translate.instant('storylinePanel.importError');
      this.snackBar.open(message, this.translate.instant('common.close'), { duration: 3000 });
      return false;
    }
  }
}
