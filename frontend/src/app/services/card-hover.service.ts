import { Injectable, inject } from '@angular/core';
import { BehaviorSubject } from 'rxjs';
import { AuthService } from './auth.service';

@Injectable({
  providedIn: 'root',
})
export class CardHoverService {
  private hoveredCardIdSubject = new BehaviorSubject<string | null>(null);
  public hoveredCardId$ = this.hoveredCardIdSubject.asObservable();

  // Seeded from the user's "highlight linked cards" preference (edited in the settings)
  private hoverEnabledSubject = new BehaviorSubject<boolean>(false);
  public hoverEnabled$ = this.hoverEnabledSubject.asObservable();

  constructor() {
    inject(AuthService)
      .getUserInfo()
      .then(info => this.hoverEnabledSubject.next(!!info?.highlight_linked_cards));
  }

  setHoveredCard(cardId: string | null): void {
    if (this.hoverEnabledSubject.value) this.hoveredCardIdSubject.next(cardId);
  }

  clearHover(): void {
    this.hoveredCardIdSubject.next(null);
  }

  setHoverEnabled(enabled: boolean): void {
    this.hoverEnabledSubject.next(enabled);
    if (!enabled) this.clearHover();
  }

  isHoverEnabled(): boolean {
    return this.hoverEnabledSubject.value;
  }
}
