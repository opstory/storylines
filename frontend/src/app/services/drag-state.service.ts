import { Injectable, Injector } from '@angular/core';
import { BehaviorSubject } from 'rxjs';
import { Card } from '../models/card';
import { KeyboardNavigationService } from './keyboard-navigation.service';

@Injectable({
  providedIn: 'root',
})
export class DragStateService {
  private isDraggingSubject = new BehaviorSubject<boolean>(false);
  private draggedCardSubject = new BehaviorSubject<Card | null>(null);
  private groupedCardsSubject = new BehaviorSubject<Set<string>>(new Set());

  public isDragging$ = this.isDraggingSubject.asObservable();
  public draggedCard$ = this.draggedCardSubject.asObservable();
  public groupedCards$ = this.groupedCardsSubject.asObservable();

  constructor(private injector: Injector) {}

  // Dragging state management methods
  startDragging(card: Card): void {
    this.draggedCardSubject.next(card);
    this.isDraggingSubject.next(true);

    requestAnimationFrame(() => {
      document.body.classList.add('dragging');
    });
  }

  stopDragging(): void {
    this.isDraggingSubject.next(false);
    this.draggedCardSubject.next(null);

    requestAnimationFrame(() => {
      document.body.classList.remove('dragging');
    });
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
