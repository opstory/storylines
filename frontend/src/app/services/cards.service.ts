import { Injectable, OnDestroy } from '@angular/core';
import { BehaviorSubject, Observable, Subject, firstValueFrom } from 'rxjs';
import { map, takeUntil } from 'rxjs/operators';
import {
  Card,
  CardCreation,
  CardCreationWithAttachments,
  CardStatus,
  CardType,
} from '../models/card';
import { ApiService } from './api.service';
import { WebsocketService } from './websocket.service';
import { OrganizationStoreService } from './organization-store.service';
import { SidenavService } from './sidenav.service';
import { CollectionService } from './collections.service';
import { AttachmentService } from './attachment.service';
import { Workspace, Collection, CompletedPassing } from '../models/organizations';
import { MatSnackBar } from '@angular/material/snack-bar';
import { ParsedCardData } from './card-parser.service';
import { PendingAttachment } from '../components/attachment-manager/pending-attachment-manager.component';

@Injectable()
export class CardsService implements OnDestroy {
  private cardsSubject = new BehaviorSubject<Card[]>([]);
  private deletedCardsSubject = new BehaviorSubject<Card[]>([]);
  private completedPassingsSubject = new BehaviorSubject<CompletedPassing[]>([]);
  private destroy$ = new Subject<void>();

  // Separate subject that emits only when cards are added/removed/content changes
  // This will be used by the backlog component to prevent unnecessary re-renders
  private backlogCardsSubject = new BehaviorSubject<Card[]>([]);

  // Tracks whether a workspace fetch is in flight, so consumers can show a
  // spinner instead of an empty state while cards/backlog data is (re)loading
  private loadingSubject = new BehaviorSubject<boolean>(true);

  public workspaceId: string | null = null;
  public workspaceName: string | null = null;

  // Public observables
  public cards$ = this.cardsSubject.asObservable();
  public backlogCards$ = this.backlogCardsSubject.asObservable();
  public deletedCards$ = this.deletedCardsSubject.asObservable();
  public completedPassings$ = this.completedPassingsSubject.asObservable();
  public loading$ = this.loadingSubject.asObservable();
  // All unique tags used in the workspace, sorted
  public availableTags$ = this.cards$.pipe(map(cards => CardsService.collectTags(cards)));

  constructor(
    private apiService: ApiService,
    private websocketService: WebsocketService,
    private organizationStore: OrganizationStoreService,
    private collectionService: CollectionService,
    private sidenavService: SidenavService,
    private snackBar: MatSnackBar,
    private attachmentService: AttachmentService
  ) {
    this.initializeWebSocketHandler();
  }

  private initializeWebSocketHandler(): void {
    // Handle card added events
    this.websocketService
      .onMessage('cardAdded')
      .pipe(takeUntil(this.destroy$))
      .subscribe((data: Card) => {
        if (!this.workspaceId || data.workspace_id !== this.workspaceId) return;

        const currentCards = this.cardsSubject.value;
        const newCard = new Card(data);

        // Set position for new card (add to end of collection)
        const collectionCards = currentCards.filter(c => c.collection_id === newCard.collection_id);
        newCard.position = collectionCards.length;

        // Update subjects
        this.cardsSubject.next([...currentCards, newCard]);
        this.backlogCardsSubject.next([...currentCards, newCard]);
      });

    // Handle card updated events
    this.websocketService
      .onMessage('cardUpdated')
      .pipe(takeUntil(this.destroy$))
      .subscribe((data: Card) => {
        if (!this.workspaceId || data.workspace_id !== this.workspaceId) return;

        // Update the existing card
        const currentCards = this.cardsSubject.value;
        const cardIndex = currentCards.findIndex(c => c._id === data._id);

        if (cardIndex !== -1) {
          // Create updated card instance
          const updatedCard = new Card(data);
          const updatedCards = [...currentCards];
          updatedCards[cardIndex] = updatedCard;

          // Update subjects
          this.cardsSubject.next(updatedCards);
          this.backlogCardsSubject.next(updatedCards);
        }
      });

    // Handle multiple cards updated events (batch update)
    this.websocketService
      .onMessage('cardsUpdated')
      .pipe(takeUntil(this.destroy$))
      .subscribe((data: { cards: Card[] }) => {
        if (!this.workspaceId) return;

        const currentCards = this.cardsSubject.value;
        let hasChanges = false;

        // Update all affected cards
        const updatedCards = currentCards.map(card => {
          const updatedData = data.cards.find(c => c._id === card._id);
          if (updatedData) {
            hasChanges = true;
            return new Card(updatedData);
          }
          return card;
        });

        // Only update if there were actual changes
        if (hasChanges) {
          this.cardsSubject.next(updatedCards);
          this.backlogCardsSubject.next(updatedCards);
        }
      });

    // Handle card deleted events
    this.websocketService
      .onMessage('cardDeleted')
      .pipe(takeUntil(this.destroy$))
      .subscribe((data: { card_id: string }) => {
        // Remove the card from the list
        const currentCards = this.cardsSubject.value.filter(card => card._id !== data.card_id);

        // Update subjects
        this.cardsSubject.next(currentCards);
        this.backlogCardsSubject.next(currentCards);
      });

    // Handle passing created events
    this.websocketService
      .onMessage('passingCreated')
      .pipe(takeUntil(this.destroy$))
      .subscribe((data: { workspace_id: string; passing: any }) => {
        // Only process if it's for the current workspace
        if (!this.workspaceId || data.workspace_id !== this.workspaceId) return;

        const currentPassings = this.completedPassingsSubject.value;
        const newPassing = data.passing as CompletedPassing;

        // Add the new passing to the list
        this.completedPassingsSubject.next([...currentPassings, newPassing]);
      });
  }

  /**
   * Stop the loading state without any workspace data.
   * Only initializeFromWorkspace clears the spinner on the happy path, so a
   * workspace that fails to load would otherwise spin forever.
   */
  public cancelLoading(): void {
    this.loadingSubject.next(false);
  }

  /**
   * Initialize workspace with pre-loaded cards and workspace data
   * This is used when loading workspace and cards in a single request
   */
  public initializeFromWorkspace(workspace: Workspace): void {
    // Complete the old destroy$ to stop all subscriptions for the old workspace
    this.destroy$.next();
    this.destroy$.complete();
    // Create a new destroy$ for the new workspace
    this.destroy$ = new Subject<void>();

    this.loadingSubject.next(true);

    // Reset all subjects with empty arrays
    this.cardsSubject.next([]);
    this.backlogCardsSubject.next([]);
    this.deletedCardsSubject.next([]);
    this.completedPassingsSubject.next([]);

    // Re-initialize WebSocket handlers for the new workspace
    this.initializeWebSocketHandler();

    this.workspaceId = workspace._id;
    this.workspaceName = workspace.name;

    // Set workspace info in sidenav service
    this.sidenavService.setWorkspaceName(workspace.name);
    this.collectionService.setWorkspaceId(workspace._id);
    this.collectionService.setCollections(workspace.collections || []);

    // Load pre-fetched data
    const cards = workspace.cards
      .map(cardData => {
        try {
          return new Card(cardData);
        } catch (error) {
          console.log('Error creating Card instances:', error);
          console.log(cardData);
          return undefined; // Skip invalid cards
        }
      })
      .filter(card => card !== undefined);

    // Update subjects with pre-loaded cards
    this.cardsSubject.next(cards);
    this.backlogCardsSubject.next(cards);

    // Load completed passings from workspace
    this.completedPassingsSubject.next(workspace.completed_passings || []);

    this.loadingSubject.next(false);
  }

  // Cards crud
  public addCard(newCard: CardCreation): void {
    if (this.workspaceId) {
      this.apiService.addCard(this.workspaceId, newCard).then(cardsObservable => {
        cardsObservable.subscribe();
      });
    }
  }

  public async addCardWithCallback(
    newCard: CardCreation,
    callback?: (card: Card) => void
  ): Promise<void> {
    if (this.workspaceId) {
      try {
        const cardsObservable = await this.apiService.addCard(this.workspaceId, newCard);
        cardsObservable.subscribe({
          next: createdCard => {
            if (callback) callback(new Card(createdCard));
          },
          error: error => {
            console.error('Error creating card:', error);
          },
        });
      } catch (error) {
        console.error('Error in addCardWithCallback:', error);
      }
    }
  }

  // Create a card (title, description and/or attachments) coming out of the new-card dialog,
  // then upload any pending attachments to it once it exists
  public addCardWithAttachments(
    cardData: CardCreationWithAttachments,
    callback?: (card: Card) => void
  ): void {
    const attachments = (cardData.attachments as PendingAttachment[]) || [];

    const basicCard: CardCreation = {
      title: cardData.title,
      description: cardData.description,
      tags: cardData.tags,
      type: cardData.type,
      deadline: cardData.deadline,
      reminder_date: cardData.reminder_date,
    };

    if (attachments.length === 0) {
      this.addCardWithCallback(basicCard, callback);
      return;
    }

    this.addCardWithCallback(basicCard, createdCard => {
      for (const attachment of attachments) {
        this.attachmentService.uploadAttachment(createdCard._id, attachment.file).subscribe({
          next: progress => {
            if (progress.type === 'complete') {
              console.log(`Attachment ${attachment.file.name} uploaded successfully`);
            }
          },
          error: error => {
            console.error(`Failed to upload ${attachment.file.name}:`, error);
          },
        });
      }
      if (callback) callback(createdCard);
    });
  }

  /**
   * Create multiple cards from parsed card data (async version with error handling)
   * This method is used when pasting or importing multiple cards at once
   */
  public async createMultipleCardsAsync(parsedCards: ParsedCardData[]): Promise<void> {
    // Convert parsed cards to CardCreation objects. A pasted line written as a
    // checkbox becomes a todo card — only those carry a status.
    const cardsToCreate: CardCreation[] = parsedCards.map(parsedCard => ({
      title: parsedCard.title,
      tags: parsedCard.tags && parsedCard.tags.length > 0 ? parsedCard.tags : undefined,
      timestamp: parsedCard.timestamp,
      type: parsedCard.isTodo ? 'todo' : 'info',
      status: parsedCard.isTodo ? (parsedCard.onGoing ? 'ongoing' : 'done') : undefined,
    }));

    await this.createCardsFromCreationData(cardsToCreate);

    this.snackBar.open(
      `${parsedCards.length} card${parsedCards.length > 1 ? 's' : ''} created`,
      'Close',
      { duration: 3000 }
    );
  }

  /**
   * Batch-create cards from CardCreation data and return the created Card
   * instances (with their server-assigned ids) straight from the API response,
   * rather than relying on the local cache, which the cardAdded websocket event
   * may not have populated yet by the time the caller needs the ids.
   */
  public async createCardsFromCreationData(cards: CardCreation[]): Promise<Card[]> {
    if (!this.workspaceId) {
      throw new Error('Workspace ID is not set');
    }

    try {
      const cardsObservable = await this.apiService.addMultipleCards(this.workspaceId, cards);
      const createdCards = await firstValueFrom(cardsObservable);
      return createdCards.map(cardData => new Card(cardData));
    } catch (error: any) {
      const detail = error?.error?.detail || error?.statusText || 'Unknown error';
      throw new Error('Error creating cards: ' + detail);
    }
  }

  public getCardById(cardId: string): Card | null {
    const currentCards = this.cardsSubject.value;
    return currentCards.find(card => card._id === cardId) || null;
  }

  public getCardsByIds(cardIds: string[]): Card[] {
    const currentCards = this.cardsSubject.value;
    return currentCards.filter(card => cardIds.includes(card._id));
  }

  public getAvailableTags(): string[] {
    return CardsService.collectTags(this.cardsSubject.value || []);
  }

  // Get all unique tags from the given cards, sorted
  private static collectTags(cards: Card[]): string[] {
    const allTags = new Set<string>();

    cards.forEach((card: Card) => {
      if (card.tags && Array.isArray(card.tags)) {
        card.tags.forEach(tag => allTags.add(tag));
      }
    });

    return Array.from(allTags).sort();
  }

  public getBacklogCards(): Observable<Card[]> {
    return this.backlogCards$;
  }

  public updateCard(cardId: string, cardUpdate: Partial<Card>): void {
    if (!this.workspaceId) throw new Error('Workspace ID is not set');

    // Update the card in the local state immediately
    const currentCards = this.cardsSubject.value;
    const cardIndex = currentCards.findIndex(c => c._id === cardId);

    if (cardIndex !== -1) {
      const currentCard = currentCards[cardIndex];
      // Update the existing Card instance properties
      Object.assign(currentCard, cardUpdate);
      const updatedCards = [...currentCards];
      updatedCards[cardIndex] = currentCard;

      this.cardsSubject.next(updatedCards);
      this.backlogCardsSubject.next(updatedCards);
    } else throw new Error(`Card with ID ${cardId} not found`);

    // Update on server
    this.apiService.updateCard(this.workspaceId, cardId, cardUpdate).then(updateObservable => {
      updateObservable.subscribe();
    });
  }

  public async deleteCard(cardId: string): Promise<void> {
    if (!this.workspaceId) {
      console.error('Workspace ID is not set');
      return;
    }

    try {
      const organizationId = await this.organizationStore.getUserOrganizationId();
      if (!organizationId) {
        console.error('Organization ID is not set');
        this.snackBar.open('Error: missing organization ID', 'Close', { duration: 3000 });
        return;
      }

      // Call API to delete the card
      const deleteObservable = await this.apiService.deleteCard(
        organizationId,
        this.workspaceId,
        cardId
      );
      deleteObservable.subscribe({
        next: () => {
          // WebSocket will handle removing the card from state via cardDeleted event
          this.snackBar.open('Card deleted successfully', 'Close', { duration: 3000 });
        },
        error: (error: any) => {
          console.error('Error deleting card:', error);
          this.snackBar.open('Failed to delete the card', 'Close', { duration: 3000 });
        },
      });
    } catch (error) {
      console.error('Error in deleteCard:', error);
      this.snackBar.open('Failed to delete the card', 'Close', { duration: 3000 });
    }
  }

  // Cards collection
  public moveCardToPosition(
    cardId: string,
    targetCollection: Collection,
    targetPosition: number
  ): void {
    if (!this.workspaceId) return;

    // Call the dedicated backend endpoint for reordering
    this.apiService
      .reorderCard(this.workspaceId, cardId, {
        collection_id: targetCollection._id,
        position: targetPosition,
      })
      .then(reorderObservable => {
        reorderObservable.subscribe({
          error: (error: any) => {
            console.error('Error reordering card:', error);
          },
        });
      });
  }

  public moveCardsToPosition(
    cardIds: string[],
    targetCollection: Collection,
    startingPosition: number
  ): void {
    if (!this.workspaceId) return;

    // Prepare batch reorder data
    const batchData = {
      cards: cardIds.map((cardId, index) => ({
        card_id: cardId,
        collection_id: targetCollection._id,
        position: startingPosition + index,
      })),
    };

    // Call the batch reorder endpoint
    this.apiService.reorderCardsInBatch(this.workspaceId, batchData).then(reorderObservable => {
      reorderObservable.subscribe({
        error: (error: any) => {
          console.error('Error reordering cards in batch:', error);
        },
      });
    });
  }

  public removeCardCollection(cardId: string): void {
    if (!this.workspaceId) return;

    // Call the dedicated backend endpoint to remove from collection
    this.apiService
      .reorderCard(this.workspaceId, cardId, {
        collection_id: null,
        position: null,
      })
      .then(reorderObservable => {
        reorderObservable.subscribe({
          error: (error: any) => {
            console.error('Error removing card from collection:', error);
          },
        });
      });
  }

  public toggleCardUnread(cardId: string): void {
    if (!this.workspaceId) return;

    const currentCards = this.cardsSubject.value;
    const card = currentCards.find(c => c._id === cardId);

    if (!card) return;

    // Toggle the unread state
    const newUnreadState = !card.is_unread;

    // Update on server
    this.apiService
      .updateCard(this.workspaceId, cardId, { is_unread: newUnreadState })
      .then(updateObservable => {
        updateObservable.subscribe();
      });
  }

  public async copyCardsToWorkspace(
    cardIds: string[],
    targetOrganizationId: string,
    targetWorkspaceId: string
  ): Promise<void> {
    if (!this.workspaceId || cardIds.length === 0) return;

    try {
      const copyObservable = await this.apiService.copyCards(
        this.workspaceId,
        cardIds,
        targetOrganizationId,
        targetWorkspaceId
      );
      copyObservable.subscribe({
        next: newCards => {
          this.snackBar.open(
            newCards.length === 1 ? 'Card copied' : `${newCards.length} cards copied`,
            'Close',
            { duration: 3000 }
          );
        },
        error: (error: any) => {
          console.error('Error copying cards:', error);
          this.snackBar.open('Failed to copy the card(s)', 'Close', { duration: 3000 });
        },
      });
    } catch (error) {
      console.error('Error in copyCardsToWorkspace:', error);
      this.snackBar.open('Failed to copy the card(s)', 'Close', { duration: 3000 });
    }
  }

  // Deleted cards methods
  public loadDeletedCards(): Promise<void> {
    if (!this.workspaceId) return Promise.resolve();

    return this.apiService.getDeletedCards(this.workspaceId).then(deletedCardsObservable => {
      return new Promise<void>((resolve, reject) => {
        deletedCardsObservable.subscribe({
          next: response => {
            this.deletedCardsSubject.next(response);
            resolve();
          },
          error: error => {
            reject(error);
          },
        });
      });
    });
  }

  public getDeletedCards(): Observable<Card[]> {
    return this.deletedCards$;
  }

  public restoreCard(deletedCardId: string): void {
    if (!this.workspaceId) return;

    this.apiService
      .restoreCard(this.workspaceId, deletedCardId)
      .then(restoreObservable => {
        restoreObservable.subscribe({
          next: restoredCard => {
            // The card will be added back via WebSocket,
            // but we also need to remove it from deleted cards
            const currentDeletedCards = this.deletedCardsSubject.value;
            const updatedDeletedCards = currentDeletedCards.filter(dc => dc._id !== deletedCardId);
            this.deletedCardsSubject.next(updatedDeletedCards);

            // Show success message
            this.snackBar.open('Card restored', 'Close', {
              duration: 3000,
              horizontalPosition: 'end',
              verticalPosition: 'bottom',
            });
          },
          error: error => {
            throw error;
          },
        });
      })
      .catch(error => {
        console.error('Error restoring card:', error);
        this.snackBar.open('Failed to restore the card', 'Close', {
          duration: 5000,
          horizontalPosition: 'end',
          verticalPosition: 'bottom',
        });
      });
  }

  public destroy(): void {
    // Reset state when workspace is destroyed, but don't complete the subjects
    // (the service is singleton and persists across workspace changes)
    this.cardsSubject.next([]);
    this.backlogCardsSubject.next([]);
    this.deletedCardsSubject.next([]);
    this.completedPassingsSubject.next([]);
    this.loadingSubject.next(true);
    this.destroy$.next();
  }

  ngOnDestroy(): void {
    this.destroy();
  }

  // Batch operations for grouped cards
  public updateCardsInBatch(updates: Array<{ cardId: string; update: Partial<Card> }>): void {
    if (!this.workspaceId) return;

    const currentCards = this.cardsSubject.value;

    // Update cards locally for immediate UI feedback
    const updatedCards = currentCards.map(card => {
      const cardUpdate = updates.find(u => u.cardId === card._id);
      if (cardUpdate) {
        Object.assign(card, cardUpdate.update);
      }
      return card;
    });

    this.cardsSubject.next(updatedCards);
    this.backlogCardsSubject.next(updatedCards);

    // Call batch update endpoint
    const updateData = {
      cards: updates.map(u => ({
        card_id: u.cardId,
        update: u.update,
      })),
    };

    this.apiService.updateCardsInBatch(this.workspaceId, updateData).then(updateObservable => {
      updateObservable.subscribe({
        error: (error: any) => {
          console.error('Error in batch card update:', error);
        },
      });
    });
  }

  public setCardsHighPriority(cardIds: string[], priority: boolean): void {
    if (!this.workspaceId) return;

    const updates = cardIds.map(cardId => ({
      cardId,
      update: { high_priority: priority },
    }));

    this.updateCardsInBatch(updates);
  }

  public setCardsStatus(cardIds: string[], status: CardStatus): void {
    if (!this.workspaceId) return;

    const updates = cardIds.map(cardId => ({
      cardId,
      update: { status },
    }));

    this.updateCardsInBatch(updates);
  }

  public setCardsReadState(cardIds: string[], isUnread: boolean): void {
    if (!this.workspaceId) return;

    const updates = cardIds.map(cardId => ({
      cardId,
      update: { is_unread: isUnread },
    }));

    this.updateCardsInBatch(updates);
  }

  public setCardsCollection(cardIds: string[], collectionId: string | null): void {
    if (!this.workspaceId) return;

    const updates = cardIds.map(cardId => ({
      cardId,
      update: { collection_id: collectionId, position: 0 },
    }));

    this.updateCardsInBatch(updates);
  }

  // Add tags to every given card, only touching the cards missing at least one of them
  public addTagsToCards(cardIds: string[], tags: string[]): void {
    if (!this.workspaceId) return;

    const updates = this.getCardsByIds(cardIds)
      .filter(card => tags.some(tag => !card.tags.includes(tag)))
      .map(card => ({
        cardId: card._id,
        update: { tags: Array.from(new Set([...card.tags, ...tags])).sort() },
      }));

    if (updates.length > 0) this.updateCardsInBatch(updates);
  }

  // Remove tags from every given card, only touching the cards carrying at least one of them
  public removeTagsFromCards(cardIds: string[], tags: string[]): void {
    if (!this.workspaceId) return;

    const updates = this.getCardsByIds(cardIds)
      .filter(card => card.tags.some(tag => tags.includes(tag)))
      .map(card => ({
        cardId: card._id,
        update: { tags: card.tags.filter(tag => !tags.includes(tag)) },
      }));

    if (updates.length > 0) this.updateCardsInBatch(updates);
  }

  public addCardsToStorylines(
    cardIds: string[],
    storylineIds: string[],
    storylineService: any
  ): void {
    // For each storyline, add all selected cards in a single batched update
    storylineIds.forEach(storylineId => {
      storylineService.addCardsToStoryline(storylineId, cardIds, this);
    });
  }

  public removeCardsFromStorylines(
    cardIds: string[],
    storylineIds: string[],
    storylineService: any
  ): void {
    storylineIds.forEach(storylineId => {
      storylineService.removeCardsFromStoryline(storylineId, cardIds);
    });
  }

  public async deleteCards(cardIds: string[]): Promise<void> {
    if (!this.workspaceId) return;

    try {
      for (const cardId of cardIds) await this.deleteCard(cardId);
    } catch (error) {
      console.error('Error deleting cards:', error);
    }
  }

  // Card status (ongoing/done/expired) — only meaningful on todo cards
  public setCardStatus(cardId: string, status: CardStatus): void {
    if (!this.workspaceId) return;

    const currentCards = this.cardsSubject.value;
    const card = currentCards.find(c => c._id === cardId);

    if (!card) return;

    // Update on server
    this.apiService.updateCard(this.workspaceId, cardId, { status }).then(updateObservable => {
      updateObservable.subscribe({
        error: (error: any) => {
          console.error('Error updating card status:', error);
        },
      });
    });
  }

  // Card type (info/todo)
  public setCardType(cardId: string, type: CardType): void {
    if (!this.workspaceId) return;

    const card = this.cardsSubject.value.find(c => c._id === cardId);
    if (!card || card.type === type) return;

    // The backend drops status and deadline when a card becomes an info card;
    // mirror that locally so the card stops showing them right away
    const update: Partial<Card> =
      type === 'info' ? { type, status: 'ongoing', deadline: null } : { type };

    this.updateCard(cardId, update);
  }

  public setCardsType(cardIds: string[], type: CardType): void {
    if (!this.workspaceId) return;

    const update: Partial<Card> =
      type === 'info' ? { type, status: 'ongoing', deadline: null } : { type };

    this.updateCardsInBatch(cardIds.map(cardId => ({ cardId, update })));
  }

  // Reminder (a specific moment to be re-notified about the card; null clears it)
  public setCardReminder(cardId: string, reminderDate: Date | null): void {
    if (!this.workspaceId) return;

    const card = this.cardsSubject.value.find(c => c._id === cardId);
    if (!card) return;

    this.updateCard(cardId, { reminder_date: reminderDate });
  }

  // Todo card deadline (an exact moment, to the minute; null clears it)
  public setCardDeadline(cardId: string, deadline: Date | null): void {
    if (!this.workspaceId) return;

    const card = this.cardsSubject.value.find(c => c._id === cardId);
    if (!card) return;

    this.updateCard(cardId, { deadline });
  }

  // Sticky cards
  public toggleCardSticky(cardId: string): void {
    if (!this.workspaceId) return;

    const currentCards = this.cardsSubject.value;
    const card = currentCards.find(c => c._id === cardId);

    if (!card) return;

    // Toggle the sticky state
    const newStickyState = !card.is_sticky;

    // Update on server
    this.apiService
      .updateCard(this.workspaceId, cardId, { is_sticky: newStickyState })
      .then(updateObservable => {
        updateObservable.subscribe({
          error: (error: any) => {
            console.error('Error updating card sticky state:', error);
          },
        });
      });
  }

  public setCardsSticky(cardIds: string[], sticky: boolean): void {
    if (!this.workspaceId) return;

    const currentCards = this.cardsSubject.value;

    const updates = cardIds
      .map(cardId => {
        const card = currentCards.find(c => c._id === cardId);
        if (card && card.is_sticky !== sticky) {
          return {
            cardId,
            update: { is_sticky: sticky },
          };
        }
        return null;
      })
      .filter(update => update !== null) as Array<{ cardId: string; update: Partial<Card> }>;

    this.updateCardsInBatch(updates);
  }

  // Utility methods for card icons
  public static getTypeIcon(card: Card): string {
    const type = card.source.type;
    switch (type) {
      case 'manual':
        return 'laptop';
      case 'mockup':
        return 'settings';
      case 'data':
        return 'database';
      case 'smart_pen':
        return 'edit';
      default:
        return 'help';
    }
  }

  public static getTypeLabel(type: string): string {
    switch (type) {
      case 'manual':
        return 'Manual';
      case 'mockup':
        return 'Mockup';
      case 'data':
        return 'Data';
      case 'smart_pen':
        return 'Smart pen';
      default:
        return 'Unknown';
    }
  }

  public static getCardTypeLabel(type: string): string {
    switch (type) {
      case 'info':
        return 'Info';
      case 'todo':
        return 'Todo';
      default:
        return 'Unknown';
    }
  }
}
