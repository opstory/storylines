import { Injectable, OnDestroy } from '@angular/core';
import { BehaviorSubject, Observable, combineLatest, firstValueFrom, Subject } from 'rxjs';
import { Storyline, StorylineApi, colors } from '../models/storyline';
import { Card, CardCreation } from '../models/card';
import { CardsService } from './cards.service';
import { ApiService } from './api.service';
import { WebsocketService } from './websocket.service';
import { Workspace } from '../models/organizations';
import { map, filter, take, takeUntil } from 'rxjs/operators';
import { HttpErrorResponse } from '@angular/common/http';

interface StorylineUpdatedPayload extends StorylineApi {
  workspace_id: string;
}

@Injectable({
  providedIn: 'root',
})
export class StorylineService implements OnDestroy {
  private storylinesSubject = new BehaviorSubject<Storyline[]>([]);
  public storylines$ = this.storylinesSubject.asObservable();
  private destroy$ = new Subject<void>();

  // Ids of the storylines whose summary is expected to be regenerated after a card
  // was added or removed; cleared when the new summary arrives, or after a timeout
  private summaryPendingIdsSubject = new BehaviorSubject<Set<string>>(new Set());
  public summaryPendingIds$ = this.summaryPendingIdsSubject.asObservable();
  private summaryPendingTimeouts = new Map<string, ReturnType<typeof setTimeout>>();
  private readonly summaryPendingTimeoutMs = 90000;

  // Card ids last received from the server for each storyline. Local changes update
  // storyline.cards before the server confirms them, so those can't tell whether
  // a storylineUpdated event added or removed a card.
  private serverCardIds = new Map<string, string>();

  public workspaceId: string | null = null;

  private maxStorylinesSubject = new BehaviorSubject<number>(5);
  public maxStorylines$ = this.maxStorylinesSubject.asObservable();
  public canAddStoryline$: Observable<boolean> = combineLatest([
    this.storylines$,
    this.maxStorylines$,
  ]).pipe(map(([storylines, max]) => storylines.filter(s => !s.closed).length < max));

  constructor(
    private apiService: ApiService,
    private websocketService: WebsocketService,
    private cardsService: CardsService
  ) {
    this.initializeWebSocketHandler();
  }

  private initializeWebSocketHandler(): void {
    // Handle card updated events
    this.websocketService
      .onMessage('cardUpdated')
      .pipe(takeUntil(this.destroy$))
      .subscribe((data: Card) => {
        const currentStorylines = this.storylinesSubject.value;
        let storylinesUpdated = false;

        const updatedStorylines = currentStorylines.map(storyline => {
          const cardIndex = storyline.cards.findIndex(c => c._id === data._id);
          if (cardIndex !== -1) {
            // Update the card in place with new data
            const updatedCard = new Card(data);
            storyline.cards[cardIndex] = updatedCard;
            storylinesUpdated = true;
          }
          return storyline;
        });

        // Only emit if storylines were actually updated
        if (storylinesUpdated) this.storylinesSubject.next([...updatedStorylines]);
      });

    // Handle multiple cards updated events (batch update)
    this.websocketService
      .onMessage('cardsUpdated')
      .pipe(takeUntil(this.destroy$))
      .subscribe((data: { cards: Card[] }) => {
        const currentStorylines = this.storylinesSubject.value;
        let storylinesUpdated = false;

        const updatedStorylines = currentStorylines.map(storyline => {
          let storylineChanged = false;

          // Update each card in the batch
          data.cards.forEach(updatedCard => {
            const cardIndex = storyline.cards.findIndex(c => c._id === updatedCard._id);
            if (cardIndex !== -1) {
              const newCard = new Card(updatedCard);
              storyline.cards[cardIndex] = newCard;
              storylineChanged = true;
            }
          });

          if (storylineChanged) storylinesUpdated = true;
          return storyline;
        });

        // Only emit if storylines were actually updated
        if (storylinesUpdated) this.storylinesSubject.next([...updatedStorylines]);
      });

    // Handle card deleted events
    this.websocketService
      .onMessage('cardDeleted')
      .pipe(takeUntil(this.destroy$))
      .subscribe((data: { card_id: string }) => {
        // Remove the deleted card from all storylines
        const currentStorylines = this.storylinesSubject.value;
        let storylinesUpdated = false;

        const updatedStorylines = currentStorylines.map(storyline => {
          const originalCardCount = storyline.cards.length;
          storyline.removeCard(data.card_id);

          // Check if any cards were actually removed
          if (storyline.cards.length !== originalCardCount) storylinesUpdated = true;

          return storyline;
        });

        // Only emit if storylines were actually updated
        if (storylinesUpdated) this.storylinesSubject.next([...updatedStorylines]);
      });

    // Handle storyline updated events
    this.websocketService
      .onMessage('storylineUpdated')
      .pipe(takeUntil(this.destroy$))
      .subscribe((data: StorylineUpdatedPayload) => {
        if (!this.workspaceId || data.workspace_id !== this.workspaceId) return;

        const currentStorylines = this.storylinesSubject.value;
        const storyline = currentStorylines.find(s => s.id === data._id);

        const cardIdsKey = this.cardIdsKey(data.card_ids);
        const cardsChanged =
          this.serverCardIds.has(data._id) && this.serverCardIds.get(data._id) !== cardIdsKey;
        this.serverCardIds.set(data._id, cardIdsKey);

        const cards = data.card_ids
          .map(cardId => this.cardsService.getCardById(cardId))
          .filter((card): card is Card => card !== null);

        if (storyline) {
          storyline.name = data.name;
          storyline.cards = cards;
          const previousSummary = storyline.summary;
          storyline.content = data.content ?? {};
          if (storyline.summary !== previousSummary) this.setSummaryPending(data._id, false);
          else if (cardsChanged) this.setSummaryPending(data._id, true);
          if (data.closed && !storyline.closed) storyline.close();
          else if (!data.closed && storyline.closed) storyline.open();
          storyline.closedAt = data.closed_at ? new Date(data.closed_at) : null;
          this.storylinesSubject.next([...currentStorylines]);
        } else {
          // Storyline was created in another session after this one loaded
          // the workspace; add it so it shows up without a manual refresh.
          const newStoryline = new Storyline(
            data._id,
            currentStorylines.length,
            data.name,
            cards,
            data.closed,
            data.color_index,
            data.content ?? {},
            data.closed_at
          );
          this.storylinesSubject.next([...currentStorylines, newStoryline]);
        }
      });

    // Handle storyline deleted events
    this.websocketService
      .onMessage('storylineDeleted')
      .pipe(takeUntil(this.destroy$))
      .subscribe((data: { workspace_id: string; storyline_id: string }) => {
        if (!this.workspaceId || data.workspace_id !== this.workspaceId) return;

        const currentStorylines = this.storylinesSubject.value;
        const updatedStorylines = currentStorylines.filter(s => s.id !== data.storyline_id);

        this.serverCardIds.delete(data.storyline_id);
        this.setSummaryPending(data.storyline_id, false);

        if (updatedStorylines.length !== currentStorylines.length) {
          this.storylinesSubject.next(updatedStorylines);
        }
      });
  }

  /**
   * Initialize storylines from pre-loaded workspace data
   * This is used when loading workspace and storylines in a single request
   */
  public initializeFromWorkspace(workspace: Workspace, cardsService: CardsService): void {
    this.workspaceId = workspace._id;
    this.maxStorylinesSubject.next(workspace.max_storylines);
    this.resetSummaryTracking();
    workspace.storylines.forEach(storyline =>
      this.serverCardIds.set(storyline._id, this.cardIdsKey(storyline.card_ids))
    );

    // Transform the pre-loaded storylines
    const storylines = workspace.storylines.map((storylineData: StorylineApi, index: number) => {
      // Fetch cards for each storyline from the cards service
      const cards = storylineData.card_ids
        .map(cardId => cardsService.getCardById(cardId))
        .filter((card): card is Card => card !== undefined && card !== null);

      return new Storyline(
        storylineData._id,
        index,
        storylineData.name,
        cards,
        storylineData.closed,
        storylineData.color_index,
        storylineData.content ?? {},
        storylineData.closed_at
      );
    });

    this.storylinesSubject.next(storylines);
  }
  /*
   * Clear storylines immediately, e.g. when switching workspaces
   */
  public clear(): void {
    this.storylinesSubject.next([]);
    this.resetSummaryTracking();
  }

  // Order-independent, so reordering cards isn't mistaken for adding or removing one
  private cardIdsKey(cardIds: string[]): string {
    return [...cardIds].sort().join(',');
  }

  private setSummaryPending(storylineId: string, pending: boolean): void {
    clearTimeout(this.summaryPendingTimeouts.get(storylineId));
    this.summaryPendingTimeouts.delete(storylineId);

    const pendingIds = new Set(this.summaryPendingIdsSubject.value);
    if (pending) {
      pendingIds.add(storylineId);
      // Give up waiting if no new summary arrives
      this.summaryPendingTimeouts.set(
        storylineId,
        setTimeout(() => this.setSummaryPending(storylineId, false), this.summaryPendingTimeoutMs)
      );
    } else if (!pendingIds.delete(storylineId)) return;
    this.summaryPendingIdsSubject.next(pendingIds);
  }

  private resetSummaryTracking(): void {
    this.summaryPendingTimeouts.forEach(timeout => clearTimeout(timeout));
    this.summaryPendingTimeouts.clear();
    this.serverCardIds.clear();
    if (this.summaryPendingIdsSubject.value.size > 0) this.summaryPendingIdsSubject.next(new Set());
  }

  private async waitForCards(cardsService: CardsService): Promise<void> {
    return firstValueFrom(
      cardsService.cards$.pipe(
        filter(cards => cards !== null),
        take(1)
      )
    ).then(() => {});
  }

  public getAllStorylines(): Observable<Storyline[]> {
    return this.storylines$;
  }

  /**
   * Synchronous check against the last known count of open (non-closed)
   * storylines and the limit. Also used to check whether a closed storyline
   * can be reopened, since reopening turns it back into an open storyline.
   */
  public hasCapacityForNewStoryline(): boolean {
    const openCount = this.storylinesSubject.value.filter(s => !s.closed).length;
    return openCount < this.maxStorylinesSubject.value;
  }

  public get maxStorylines(): number {
    return this.maxStorylinesSubject.value;
  }

  /**
   * Color indexes (into the shared `colors` palette) currently assigned to
   * a storyline in this workspace, including closed ones (they keep their
   * color reserved so it doesn't get handed to a new storyline).
   */
  public getUsedColorIndices(): Set<number> {
    return new Set(this.storylinesSubject.value.map(s => s.colorIndex));
  }

  /**
   * Whether a storyline (open or closed) with this name already exists in the
   * workspace. Case-insensitive, like the rename dialog's duplicate check.
   */
  public hasStorylineNamed(name: string): boolean {
    const normalized = name.trim().toLowerCase();
    return this.storylinesSubject.value.some(s => s.name.toLowerCase() === normalized);
  }

  public getAvailableColorIndices(): number[] {
    const usedIndices = this.getUsedColorIndices();
    return colors.map((_, index) => index).filter(index => !usedIndices.has(index));
  }

  /**
   * Smallest available color index, mirroring the backend's auto-assignment
   * logic, or null if every color in the palette is already in use.
   */
  public getNextAvailableColorIndex(): number | null {
    const availableIndices = this.getAvailableColorIndices();
    return availableIndices.length > 0 ? Math.min(...availableIndices) : null;
  }

  public addStoryline(
    name: string,
    colorIndex?: number,
    callback?: (createdStoryline: any) => void,
    onError?: (message: string) => void
  ): void {
    if (!this.workspaceId) {
      console.error('Cannot create storyline: workspace ID is not set');
      return;
    }

    this.apiService
      .createStoryline(this.workspaceId, { name, color_index: colorIndex })
      .then(storylineObservable => {
        storylineObservable.subscribe({
          next: createdStoryline => {
            // Add the new storyline to the local state, unless the
            // storylineUpdated websocket event already added it (the backend
            // broadcasts before the HTTP response returns, so it can win the race)
            const currentStorylines = this.storylinesSubject.value;
            if (currentStorylines.some(s => s.id === createdStoryline._id)) {
              if (callback) callback(createdStoryline);
              return;
            }
            const newStoryline = new Storyline(
              createdStoryline._id,
              currentStorylines.length,
              createdStoryline.name,
              [],
              false,
              createdStoryline.color_index
            );
            this.storylinesSubject.next([...currentStorylines, newStoryline]);
            if (callback) callback(createdStoryline);
          },
          error: (error: HttpErrorResponse) => {
            console.error('Error creating storyline:', error);
            if (onError) onError(error.error?.detail || 'Error creating storyline');
          },
        });
      })
      .catch(error => {
        console.error('Error creating storyline:', error);
        if (onError) onError(error?.error?.detail || 'Error creating storyline');
      });
  }

  /**
   * Recreate a storyline (and its cards) from parsed Mermaid kanban import data,
   * e.g. pasted from another workspace's "Copy content" export. Uses the freshly
   * created cards' data directly from the API responses rather than going through
   * addCardsToStoryline, since the local card cache may not have caught up yet via
   * the cardAdded websocket event.
   */
  public async importStorylineFromKanban(
    name: string,
    cardsToCreate: CardCreation[],
    cardsService: CardsService
  ): Promise<{ storyline: Storyline; count: number }> {
    if (!this.workspaceId) throw new Error('Workspace ID is not set');
    if (cardsToCreate.length === 0) throw new Error('No cards to import');
    if (!this.hasCapacityForNewStoryline()) throw new Error('storyline-limit-reached');

    const workspaceId = this.workspaceId;

    const createdCards = await cardsService.createCardsFromCreationData(cardsToCreate);

    const colorIndex = this.getNextAvailableColorIndex() ?? undefined;
    const storylineObservable = await this.apiService.createStoryline(workspaceId, {
      name,
      color_index: colorIndex,
    });
    const createdStorylineData = await firstValueFrom(storylineObservable);

    const updateObservable = await this.apiService.updateStoryline(
      workspaceId,
      createdStorylineData._id,
      { name, card_ids: createdCards.map(c => c._id) }
    );
    await firstValueFrom(updateObservable);

    // The storylineUpdated websocket events may already have added this
    // storyline; if so, update it in place instead of appending a duplicate.
    const currentStorylines = this.storylinesSubject.value;
    const existing = currentStorylines.find(s => s.id === createdStorylineData._id);
    if (existing) {
      existing.cards = createdCards;
      this.storylinesSubject.next([...currentStorylines]);
      return { storyline: existing, count: createdCards.length };
    }
    const newStoryline = new Storyline(
      createdStorylineData._id,
      currentStorylines.length,
      name,
      createdCards,
      false,
      createdStorylineData.color_index
    );
    this.storylinesSubject.next([...currentStorylines, newStoryline]);

    return { storyline: newStoryline, count: createdCards.length };
  }

  public addCardToStoryline(storylineId: string, card: Card, cardsService: CardsService): void {
    const currentStorylines = this.storylinesSubject.value;
    const storyline = currentStorylines.find(s => s.id === storylineId);

    if (storyline && this.workspaceId) {
      if (storyline.cards.some(c => c._id === card._id)) return;

      let cardToAdd = card;
      const existingCard = cardsService.getCardById(card._id);
      if (existingCard) cardToAdd = existingCard;

      // Mark card as read when adding to storyline
      if (cardToAdd.is_unread) cardToAdd.is_unread = false;

      // Update on server
      const cardIds = [...storyline.cards.map(c => c._id), cardToAdd._id];

      this.apiService
        .updateStoryline(this.workspaceId, storylineId, {
          name: storyline.name,
          card_ids: cardIds,
        })
        .then(updateObservable => {
          updateObservable.subscribe({
            next: () => {
              // Update local state
              storyline.addCard(cardToAdd);
              this.storylinesSubject.next([...currentStorylines]);
            },
            error: error => {
              console.error('Error updating storyline on server:', error);
            },
          });
        });
    }
  }

  public addCardsToStoryline(
    storylineId: string,
    cardIds: string[],
    cardsService: CardsService
  ): void {
    const currentStorylines = this.storylinesSubject.value;
    const storyline = currentStorylines.find(s => s.id === storylineId);

    if (storyline && this.workspaceId) {
      // Get actual card objects from cardsService and filter out duplicates
      const cardsToAdd = cardIds
        .map(cardId => cardsService.getCardById(cardId))
        .filter((card): card is Card => card !== null && card !== undefined)
        // Exclude cards already in the storyline
        .filter(card => !storyline.cards.some(c => c._id === card._id));

      if (cardsToAdd.length === 0) return;

      // Mark cards as read when adding to storyline
      cardsToAdd.forEach(card => {
        if (card.is_unread) card.is_unread = false;
      });

      // Update on server with merged card IDs
      const newCardIds = cardsToAdd.map(c => c._id);
      const allCardIds = [...storyline.cards.map(c => c._id), ...newCardIds];

      this.apiService
        .updateStoryline(this.workspaceId, storylineId, {
          name: storyline.name,
          card_ids: allCardIds,
        })
        .then(updateObservable => {
          updateObservable.subscribe({
            next: () => {
              // Update local state with all new cards
              cardsToAdd.forEach(card => {
                storyline.addCard(card);
              });
              this.storylinesSubject.next([...currentStorylines]);
            },
            error: error => {
              console.error('Error updating storyline on server:', error);
            },
          });
        });
    }
  }

  public getCardStorylines(cardId: string): Observable<Storyline[]> {
    return this.storylines$.pipe(
      map((storylines: Storyline[]) =>
        storylines.filter(storyline => storyline.cards.some(card => card._id === cardId))
      )
    );
  }

  public removeCardFromStoryline(storylineId: string, cardId: string): void {
    const currentStorylines = this.storylinesSubject.value;
    const storyline = currentStorylines.find(s => s.id === storylineId);

    if (storyline && this.workspaceId) {
      // Update local state
      storyline.removeCard(cardId);
      this.storylinesSubject.next([...currentStorylines]);

      // Update on server
      const cardIds = storyline.cards.map(c => c._id);
      this.apiService
        .updateStoryline(this.workspaceId, storylineId, {
          name: storyline.name,
          card_ids: cardIds,
        })
        .then(updateObservable => {
          updateObservable.subscribe();
        })
        .catch(error => {
          console.error('Error updating storyline on server:', error);
        });
    }
  }

  public removeCardsFromStoryline(storylineId: string, cardIds: string[]): void {
    if (!this.workspaceId) return;

    const currentStorylines = this.storylinesSubject.value;
    const storyline = currentStorylines.find(s => s.id === storylineId);
    if (!storyline) return;

    const cardIdSet = new Set(cardIds);
    if (!storyline.cards.some(c => cardIdSet.has(c._id))) return;

    cardIds.forEach(cardId => storyline.removeCard(cardId));

    this.apiService
      .updateStoryline(this.workspaceId, storyline.id, {
        name: storyline.name,
        card_ids: storyline.cards.map(c => c._id),
      })
      .then(updateObservable => {
        updateObservable.subscribe({
          error: error => {
            console.error('Error updating storyline on server:', error);
          },
        });
      });

    this.storylinesSubject.next([...currentStorylines]);
  }

  public removeCardsFromAllStorylines(cardIds: string[]): void {
    if (!this.workspaceId) return;
    const workspaceId = this.workspaceId;

    const currentStorylines = this.storylinesSubject.value;
    const cardIdSet = new Set(cardIds);

    currentStorylines.forEach(storyline => {
      if (!storyline.cards.some(c => cardIdSet.has(c._id))) return;

      cardIds.forEach(cardId => storyline.removeCard(cardId));

      this.apiService
        .updateStoryline(workspaceId, storyline.id, {
          name: storyline.name,
          card_ids: storyline.cards.map(c => c._id),
        })
        .then(updateObservable => {
          updateObservable.subscribe({
            error: error => {
              console.error('Error updating storyline on server:', error);
            },
          });
        });
    });

    this.storylinesSubject.next([...currentStorylines]);
  }

  public deleteStoryline(storylineId: string): void {
    if (!this.workspaceId) {
      console.error('Cannot delete storyline: workspace ID is not set');
      return;
    }

    this.apiService
      .deleteStoryline(this.workspaceId, storylineId)
      .then(deleteObservable => {
        deleteObservable.subscribe({
          next: () => {
            // Remove the storyline from local state
            const currentStorylines = this.storylinesSubject.value;
            const updatedStorylines = currentStorylines.filter(s => s.id !== storylineId);
            this.storylinesSubject.next(updatedStorylines);
          },
          error: error => {
            console.error('Error deleting storyline:', error);
          },
        });
      })
      .catch(error => {
        console.error('Error deleting storyline:', error);
      });
  }

  public renameStoryline(storylineId: string, newName: string): void {
    if (!this.workspaceId) {
      console.error('Cannot rename storyline: workspace ID is not set');
      return;
    }

    const currentStorylines = this.storylinesSubject.value;
    const storyline = currentStorylines.find(s => s.id === storylineId);

    if (!storyline) {
      console.error('Storyline not found');
      return;
    }

    this.apiService
      .updateStoryline(this.workspaceId, storylineId, {
        name: newName,
        card_ids: storyline.cards.map(c => c._id),
      })
      .then(updateObservable => {
        updateObservable.subscribe({
          next: () => {
            // Update the storyline name in local state
            storyline.name = newName;
            this.storylinesSubject.next([...currentStorylines]);
          },
          error: error => {
            console.error('Error renaming storyline:', error);
          },
        });
      })
      .catch(error => {
        console.error('Error renaming storyline:', error);
      });
  }

  public closeStoryline(storylineId: string): void {
    if (!this.workspaceId) {
      console.error('Cannot close storyline: workspace ID is not set');
      return;
    }

    const currentStorylines = this.storylinesSubject.value;
    const storyline = currentStorylines.find(s => s.id === storylineId);

    if (!storyline) {
      console.error('Storyline not found');
      return;
    }

    this.apiService
      .updateStoryline(this.workspaceId, storylineId, {
        name: storyline.name,
        card_ids: storyline.cards.map(c => c._id),
        closed: true,
      })
      .then(updateObservable => {
        updateObservable.subscribe({
          next: () => {
            // Update the storyline closed status in local state
            storyline.close();
            this.storylinesSubject.next([...currentStorylines]);
          },
          error: error => {
            console.error('Error closing storyline:', error);
          },
        });
      })
      .catch(error => {
        console.error('Error closing storyline:', error);
      });
  }

  public reopenStoryline(
    storylineId: string,
    onSuccess?: () => void,
    onError?: (message: string) => void
  ): void {
    if (!this.workspaceId) return;

    const currentStorylines = this.storylinesSubject.value;
    const storyline = currentStorylines.find(s => s.id === storylineId);

    if (!storyline) return;

    this.apiService
      .updateStoryline(this.workspaceId, storylineId, {
        name: storyline.name,
        card_ids: storyline.cards.map(c => c._id),
        closed: false,
      })
      .then(updateObservable => {
        updateObservable.subscribe({
          next: () => {
            // Update the storyline closed status in local state
            storyline.open();
            storyline.updateColor();
            this.storylinesSubject.next([...currentStorylines]);
            if (onSuccess) onSuccess();
          },
          error: (error: HttpErrorResponse) => {
            console.error('Error reopening storyline:', error);
            if (onError) onError(error.error?.detail || 'Error reopening storyline');
          },
        });
      })
      .catch(error => {
        console.error('Error reopening storyline:', error);
        if (onError) onError(error?.error?.detail || 'Error reopening storyline');
      });
  }

  ngOnDestroy(): void {
    this.destroy$.next();
    this.destroy$.complete();
  }
}
