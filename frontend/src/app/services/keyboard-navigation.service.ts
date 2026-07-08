import { Injectable } from '@angular/core';
import { BehaviorSubject, Observable } from 'rxjs';
import { Card } from '../models/card';
import { DragStateService } from './drag-state.service';

@Injectable({
  providedIn: 'root',
})
export class KeyboardNavigationService {
  private selectedCardIdSubject = new BehaviorSubject<string | null>(null);
  public selectedCardId$ = this.selectedCardIdSubject.asObservable();

  private isNavigationActiveSubject = new BehaviorSubject<boolean>(false);
  public isNavigationActive$ = this.isNavigationActiveSubject.asObservable();

  private currentCardsSubject = new BehaviorSubject<Card[]>([]);
  // Store selected card ID instead of index
  private currentSelectedCardId: string | null = null;

  constructor(private dragStateService: DragStateService) {}

  getSelectedCardId(): string | null {
    return this.selectedCardIdSubject.value;
  }

  setCurrentCards(cards: Card[]): void {
    this.currentCardsSubject.next(cards);

    // If a card was previously selected but is no longer in the list, clear selection
    if (this.currentSelectedCardId && !cards.find(c => c._id === this.currentSelectedCardId)) {
      // Card was removed, select the next card in the list (if any)
      if (cards.length > 0) {
        const currentIndex = cards.findIndex(c => c._id === this.currentSelectedCardId);
        if (currentIndex === -1 && cards.length > 0) {
          // Previous card not found, select first card
          this.currentSelectedCardId = cards[0]._id;
          this.selectedCardIdSubject.next(this.currentSelectedCardId);
        }
      } else {
        // No cards left, clear selection
        this.currentSelectedCardId = null;
        this.selectedCardIdSubject.next(null);
        this.isNavigationActiveSubject.next(false);
      }
    }
  }

  getCurrentCards(): Card[] {
    return this.currentCardsSubject.value;
  }

  selectCard(cardId: string): void {
    const cards = this.currentCardsSubject.value;
    const cardExists = cards.some(card => card._id === cardId);

    if (cardExists) {
      this.currentSelectedCardId = cardId;
      this.selectedCardIdSubject.next(cardId);
      this.isNavigationActiveSubject.next(true);
      this.dragStateService.clearGroup();
    }
  }

  selectFirstCard(): void {
    const cards = this.currentCardsSubject.value;
    if (cards.length > 0) {
      this.currentSelectedCardId = cards[0]._id;
      this.selectedCardIdSubject.next(this.currentSelectedCardId);
      this.isNavigationActiveSubject.next(true);
      this.dragStateService.clearGroup();
    }
  }

  selectNextCard(): void {
    const cards = this.currentCardsSubject.value;
    if (cards.length === 0) return;

    if (!this.currentSelectedCardId) {
      // No card selected yet, select the first one
      this.selectFirstCard();
    } else {
      // Find the current selected card's index
      const currentIndex = cards.findIndex(c => c._id === this.currentSelectedCardId);
      if (currentIndex !== -1 && currentIndex < cards.length - 1) {
        this.currentSelectedCardId = cards[currentIndex + 1]._id;
        this.selectedCardIdSubject.next(this.currentSelectedCardId);
        this.dragStateService.clearGroup();
      }
    }
  }

  selectPreviousCard(): void {
    const cards = this.currentCardsSubject.value;
    if (cards.length === 0) return;

    if (!this.currentSelectedCardId) {
      // No card selected yet, select the first one
      this.selectFirstCard();
    } else {
      // Find the current selected card's index
      const currentIndex = cards.findIndex(c => c._id === this.currentSelectedCardId);
      if (currentIndex > 0) {
        this.currentSelectedCardId = cards[currentIndex - 1]._id;
        this.selectedCardIdSubject.next(this.currentSelectedCardId);
        this.dragStateService.clearGroup();
      }
    }
  }

  getSelectedCard(): Card | null {
    const cards = this.currentCardsSubject.value;
    if (!this.currentSelectedCardId) {
      return null;
    }
    return cards.find(c => c._id === this.currentSelectedCardId) || null;
  }

  clearSelection(): void {
    this.currentSelectedCardId = null;
    this.selectedCardIdSubject.next(null);
    this.isNavigationActiveSubject.next(false);
  }
}
