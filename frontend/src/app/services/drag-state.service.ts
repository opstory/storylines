import { Injectable, Injector } from '@angular/core';
import { BehaviorSubject } from 'rxjs';
import { map } from 'rxjs/operators';
import { Card } from '../models/card';
import { KeyboardNavigationService } from './keyboard-navigation.service';

// Where a dragged card was picked up from, if anywhere in particular. Lets a drop
// target (e.g. the backlog) react based on what kind of place the card came from,
// without the drag state service needing to know about every possible source.
export type DragSourceType = 'storyline' | 'collection';

export interface DragSource {
  type: DragSourceType;
  id: string;
}

@Injectable({
  providedIn: 'root',
})
export class DragStateService {
  private isDraggingSubject = new BehaviorSubject<boolean>(false);
  private draggedCardSubject = new BehaviorSubject<Card | null>(null);
  // Sources of the cards currently being dragged, keyed by card id. A card is
  // absent from the map if it has no particular source (e.g. dragged straight
  // from the backlog), which lets a group mix cards from different sources.
  private draggedCardSourcesSubject = new BehaviorSubject<Map<string, DragSource>>(new Map());
  // Ids of every card currently being dragged (the dragged card plus its whole
  // group, if any), regardless of source. Unlike draggedCardSourcesSubject this
  // is never sparse, so it's the right set to check "is this card being dragged".
  private draggedCardIdsSubject = new BehaviorSubject<Set<string>>(new Set());
  // Selection group, keyed by card id, each paired with the source it was selected
  // from (if any) so a mixed-origin group can later be dragged as a whole.
  private groupedCardsSubject = new BehaviorSubject<Map<string, DragSource | null>>(new Map());

  public isDragging$ = this.isDraggingSubject.asObservable();
  public draggedCard$ = this.draggedCardSubject.asObservable();
  public draggedCardSources$ = this.draggedCardSourcesSubject.asObservable();
  public draggedCardIds$ = this.draggedCardIdsSubject.asObservable();
  public groupedCards$ = this.groupedCardsSubject.pipe(map(group => new Set(group.keys())));

  constructor(private injector: Injector) {}

  // Dragging state management methods
  startDragging(
    card: Card,
    sources: Map<string, DragSource> = new Map(),
    cardIds: string[] = [card._id]
  ): void {
    this.draggedCardSubject.next(card);
    this.draggedCardSourcesSubject.next(sources);
    this.draggedCardIdsSubject.next(new Set(cardIds));
    this.isDraggingSubject.next(true);

    requestAnimationFrame(() => {
      document.body.classList.add('dragging');
    });
  }

  stopDragging(): void {
    this.isDraggingSubject.next(false);
    this.draggedCardSubject.next(null);
    this.draggedCardSourcesSubject.next(new Map());
    this.draggedCardIdsSubject.next(new Set());

    requestAnimationFrame(() => {
      document.body.classList.remove('dragging');
    });
  }

  getDraggedCard(): Card | null {
    return this.draggedCardSubject.value;
  }

  getDraggedCardSources(): Map<string, DragSource> {
    return this.draggedCardSourcesSubject.value;
  }

  // Group cards management methods
  toggleGroupMembership(cardId: string, source: DragSource | null = null): void {
    const currentGroup = new Map(this.groupedCardsSubject.value);
    if (currentGroup.has(cardId)) currentGroup.delete(cardId);
    else currentGroup.set(cardId, source);
    this.groupedCardsSubject.next(currentGroup);
    this.injector.get(KeyboardNavigationService).clearSelection();
  }

  addToGroup(cardId: string, source: DragSource | null = null): void {
    const currentGroup = new Map(this.groupedCardsSubject.value);
    currentGroup.set(cardId, source);
    this.groupedCardsSubject.next(currentGroup);
  }

  removeFromGroup(cardId: string): void {
    const currentGroup = new Map(this.groupedCardsSubject.value);
    currentGroup.delete(cardId);
    this.groupedCardsSubject.next(currentGroup);
  }

  isInGroup(cardId: string): boolean {
    return this.groupedCardsSubject.value.has(cardId);
  }

  getGroupedCardIds(): string[] {
    return Array.from(this.groupedCardsSubject.value.keys());
  }

  getGroupedCardSource(cardId: string): DragSource | null {
    return this.groupedCardsSubject.value.get(cardId) ?? null;
  }

  clearGroup(): void {
    this.groupedCardsSubject.next(new Map());
  }
}
