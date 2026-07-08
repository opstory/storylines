import { Injectable } from '@angular/core';
import { BehaviorSubject } from 'rxjs';

@Injectable({
  providedIn: 'root',
})
export class CardHoverService {
  private hoveredCardIdSubject = new BehaviorSubject<string | null>(null);
  public hoveredCardId$ = this.hoveredCardIdSubject.asObservable();

  private hoverEnabledSubject = new BehaviorSubject<boolean>(false);
  public hoverEnabled$ = this.hoverEnabledSubject.asObservable();

  setHoveredCard(cardId: string | null): void {
    if (this.hoverEnabledSubject.value) this.hoveredCardIdSubject.next(cardId);
  }

  clearHover(): void {
    this.hoveredCardIdSubject.next(null);
  }

  toggleHoverEffect(): void {
    this.hoverEnabledSubject.next(!this.hoverEnabledSubject.value);
  }

  isHoverEnabled(): boolean {
    return this.hoverEnabledSubject.value;
  }
}
