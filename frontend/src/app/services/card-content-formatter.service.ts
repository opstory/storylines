import { Injectable } from '@angular/core';
import { MatSnackBar } from '@angular/material/snack-bar';
import { Card } from '../models/card';
import { StorylineService } from './storyline.service';
import { CollectionService } from './collections.service';
import { firstValueFrom } from 'rxjs';
import { take } from 'rxjs/operators';
import { LanguageService } from './language.service';
import { TranslateService } from '@ngx-translate/core';
import { copyTextToClipboard } from '../utils/clipboard';

@Injectable({
  providedIn: 'root',
})
export class CardContentFormatterService {
  constructor(
    private snackBar: MatSnackBar,
    private storylineService: StorylineService,
    private collectionService: CollectionService,
    private languageService: LanguageService,
    private translate: TranslateService
  ) {}

  // Format a single card's content with enriched information (storylines, collection)
  formatCardContent(
    card: Card,
    storylineNames: string[] = [],
    collectionName: string | null = null
  ): string {
    // Process timestamp
    const formatted = this.languageService
      .formatDate(card.timestamp, {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
      })
      .replace(',', '');

    // Process tags
    let tagsHtml = '';
    if (card.tags.length > 0) tagsHtml = '[' + card.tags.map(tag => `@${tag}`).join(', ') + '] ';

    // Process Collection
    let collectionHtml = '';
    if (collectionName) collectionHtml = `(${collectionName}) `;

    // Process Storylines
    let storylinesHtml = '';
    if (storylineNames.length > 0) storylinesHtml = `{${storylineNames.join(', ')}} `;

    // Description follows the title on its own line. Note that pasting such text
    // back in creates one card per line: the parser makes no title/description
    // distinction, so a copied description comes back merged into card titles.
    const descriptionHtml = card.description?.trim()
      ? `<br>${card.description.trim().replaceAll('\n', '<br>')}`
      : '';

    // Format content
    return `[${formatted}] ${tagsHtml}${collectionHtml}${storylinesHtml}<strong>${card.title}</strong> ${descriptionHtml}`;
  }

  // Format multiple cards' content, combining them with line breaks
  formatMultipleCards(
    cards: Card[],
    storylinesByCardId: Map<string, string[]> = new Map(),
    collectionNamesByCardId: Map<string, string> = new Map()
  ): string {
    return cards
      .map(card => {
        const storylines = storylinesByCardId.get(card._id) || [];
        const collectionName = collectionNamesByCardId.get(card._id) || null;
        return this.formatCardContent(card, storylines, collectionName);
      })
      .join('<br>');
  }

  // Copy a single card's content to clipboard with auto-fetched enriched data
  async copySingleCard(card: Card): Promise<void> {
    const storylineNames = await this.getStorylineNamesForCard(card._id);
    const collectionName = this.getCollectionNameForCard(card);

    const formattedContent = this.formatCardContent(card, storylineNames, collectionName);
    await this.writeToClipboard(formattedContent);
    this.snackBar.open(
      this.translate.instant('common.cardCopied'),
      this.translate.instant('common.close'),
      {
        duration: 3000,
      }
    );
  }

  // Copy multiple cards' content to clipboard with auto-fetched enriched data
  async copyMultipleCards(cards: Card[]): Promise<void> {
    if (cards.length === 0) return;

    // Fetch enriched data for all cards
    const storylinesByCardId = new Map<string, string[]>();
    const collectionNamesByCardId = new Map<string, string>();

    for (const card of cards) {
      const storylineNames = await this.getStorylineNamesForCard(card._id);
      if (storylineNames.length > 0) {
        storylinesByCardId.set(card._id, storylineNames);
      }

      const collectionName = this.getCollectionNameForCard(card);
      if (collectionName) {
        collectionNamesByCardId.set(card._id, collectionName);
      }
    }

    const combinedHtml = this.formatMultipleCards(
      cards,
      storylinesByCardId,
      collectionNamesByCardId
    );

    await this.writeToClipboard(combinedHtml);

    const message =
      cards.length > 1
        ? this.translate.instant('common.cardsCopied')
        : this.translate.instant('common.cardCopied');
    this.snackBar.open(message, this.translate.instant('common.close'), { duration: 3000 });
  }

  // Get storyline names for a card by fetching from StorylineService
  private async getStorylineNamesForCard(cardId: string): Promise<string[]> {
    try {
      const storylines = await firstValueFrom(
        this.storylineService.getCardStorylines(cardId).pipe(take(1))
      );
      return storylines.map(s => s.name);
    } catch {
      return [];
    }
  }

  // Get collection name for a card by fetching from CollectionService
  private getCollectionNameForCard(card: Card): string | null {
    if (!card.collection_id) return null;
    return this.collectionService.getCollectionNameById(card.collection_id);
  }

  // Write content to clipboard with both HTML and plain text support
  private async writeToClipboard(htmlContent: string): Promise<void> {
    const tempElement = document.createElement('div');
    tempElement.innerHTML = htmlContent;
    document.body.appendChild(tempElement);

    let success = false;
    try {
      if (navigator.clipboard && window.isSecureContext && (navigator.clipboard as any).write) {
        await (navigator.clipboard as any).write([
          new ClipboardItem({
            'text/html': new Blob([tempElement.innerHTML], { type: 'text/html' }),
            'text/plain': new Blob([tempElement.innerText], { type: 'text/plain' }),
          }),
        ]);
        success = true;
      }
    } catch {
      success = false;
    }

    // Fallback for browsers/contexts without a secure-context Clipboard API (loses HTML formatting)
    if (!success) success = await copyTextToClipboard(tempElement.innerText);

    document.body.removeChild(tempElement);

    if (!success) {
      this.snackBar.open(
        this.translate.instant('common.copyError'),
        this.translate.instant('common.close'),
        {
          duration: 3000,
        }
      );
      throw new Error('Failed to copy to clipboard');
    }
  }
}
