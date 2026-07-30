import { Injectable, Injector } from '@angular/core';
import { BehaviorSubject } from 'rxjs';
import { Card } from '../models/card';
import { KeyboardNavigationService } from './keyboard-navigation.service';

// Where a dragged card was picked up from, if anywhere in particular. Lets a drop
// target (e.g. the backlog) react based on what kind of place the card came from,
// without the drag state service needing to know about every possible source.
export type DragSourceType = 'storyline';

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
  private draggedCardSourceSubject = new BehaviorSubject<DragSource | null>(null);
  private groupedCardsSubject = new BehaviorSubject<Set<string>>(new Set());

  public isDragging$ = this.isDraggingSubject.asObservable();
  public draggedCard$ = this.draggedCardSubject.asObservable();
  public draggedCardSource$ = this.draggedCardSourceSubject.asObservable();
  public groupedCards$ = this.groupedCardsSubject.asObservable();

  constructor(private injector: Injector) {}

  // Dragging state management methods
  startDragging(card: Card, source: DragSource | null = null): void {
    this.draggedCardSubject.next(card);
    this.draggedCardSourceSubject.next(source);
    this.isDraggingSubject.next(true);

    requestAnimationFrame(() => {
      document.body.classList.add('dragging');
    });
  }

  stopDragging(): void {
    this.isDraggingSubject.next(false);
    this.draggedCardSubject.next(null);
    this.draggedCardSourceSubject.next(null);

    requestAnimationFrame(() => {
      document.body.classList.remove('dragging');
    });
  }

  getDraggedCard(): Card | null {
    return this.draggedCardSubject.value;
  }

  getDraggedCardSource(): DragSource | null {
    return this.draggedCardSourceSubject.value;
  }

  // Group cards management methods
  toggleGroupMembership(cardId: string): void {
    const currentGroup = new Set(this.groupedCardsSubject.value);
    if (currentGroup.has(cardId)) currentGroup.delete(cardId);
    else currentGroup.add(cardId);
    this.groupedCardsSubject.next(currentGroup);
    this.injector.get(KeyboardNavigationService).clearSelection();
  }

  addToGroup(cardId: string): void {
    const currentGroup = new Set(this.groupedCardsSubject.value);
    currentGroup.add(cardId);
    this.groupedCardsSubject.next(currentGroup);
  }

  removeFromGroup(cardId: string): void {
    const currentGroup = new Set(this.groupedCardsSubject.value);
    currentGroup.delete(cardId);
    this.groupedCardsSubject.next(currentGroup);
  }

  isInGroup(cardId: string): boolean {
    return this.groupedCardsSubject.value.has(cardId);
  }

  getGroupedCardIds(): string[] {
    return Array.from(this.groupedCardsSubject.value);
  }

  clearGroup(): void {
    this.groupedCardsSubject.next(new Set());
  }
}
