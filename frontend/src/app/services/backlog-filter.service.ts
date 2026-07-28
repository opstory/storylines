import { Injectable } from '@angular/core';
import { BehaviorSubject, Observable } from 'rxjs';
import { Card } from '../models/card';
import {
  BacklogFilter,
  defaultBacklogFilter,
  DynamicCollectionFilters,
} from '../models/backlog-filter';

@Injectable({
  providedIn: 'root',
})
export class BacklogFilterService {
  private searchTextSubject = new BehaviorSubject<string>('');
  public searchText$: Observable<string> = this.searchTextSubject.asObservable();

  constructor() {}

  setSearchText(searchText: string): void {
    this.searchTextSubject.next(searchText);
  }

  getSearchText(): string {
    return this.searchTextSubject.value;
  }

  // Filters cards based on the provided filter criteria
  filterCards(cards: Card[], filter: BacklogFilter): Card[] {
    let filteredCards = [...cards];

    // Filter by search text (title, workspace, organization)
    if (filter.searchText.trim()) {
      const searchTerm = filter.searchText.toLowerCase().trim();
      filteredCards = filteredCards.filter(card => {
        const matchesTitle = card.title.toLowerCase().includes(searchTerm);
        return matchesTitle;
      });
    }

    // Filter by collections (collection IDs)
    if (filter.collection_ids.length > 0) {
      filteredCards = filteredCards.filter(
        card => card.collection_id && filter.collection_ids.includes(card.collection_id)
      );
    }

    // Filter by tags
    if (filter.tags.length > 0) {
      filteredCards = filteredCards.filter(card =>
        card.tags.some(tag => filter.tags.includes(tag))
      );
    }

    // Filter by date range
    if (filter.dateRange.start || filter.dateRange.end) {
      filteredCards = filteredCards.filter(card => {
        const cardDate = new Date(card.timestamp);

        if (filter.dateRange.start && cardDate < filter.dateRange.start) {
          return false;
        }

        if (filter.dateRange.end) {
          // Set end date to end of day for inclusive filtering
          const endOfDay = new Date(filter.dateRange.end);
          endOfDay.setHours(23, 59, 59, 999);
          if (cardDate > endOfDay) return false;
        }

        return true;
      });
    }

    // Filter by reminder status
    if (filter.withReminder !== null)
      filteredCards = filteredCards.filter(
        card => card.hasActiveReminder() === filter.withReminder
      );

    // Filter by unread status
    if (filter.isUnread !== null)
      filteredCards = filteredCards.filter(card => card.is_unread === filter.isUnread);

    // Filter by user
    if (filter.user) filteredCards = filteredCards.filter(card => card.user_id === filter.user);

    // Filter by status
    if (filter.status.length > 0)
      filteredCards = filteredCards.filter(card => filter.status.includes(card.status));

    // Filter by card type (info / todo)
    if (filter.types.length > 0)
      filteredCards = filteredCards.filter(card => filter.types.includes(card.type));

    // Filter by source
    if (filter.source.length > 0)
      filteredCards = filteredCards.filter(card => filter.source.includes(card.source.type));

    // Sort the filtered cards
    filteredCards = this.sortCards(filteredCards, filter.sortBy, filter.sortDirection);

    return filteredCards;
  }

  /**
   * Sorts cards based on the specified criteria
   */
  private sortCards(cards: Card[], sortBy: string, direction: 'asc' | 'desc'): Card[] {
    const sortedCards = [...cards];

    sortedCards.sort((a, b) => {
      if (sortBy === 'deadline') return this.compareByDeadline(a, b, direction);

      let comparison = 0;

      switch (sortBy) {
        case 'timestamp':
          comparison = new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime();
          break;

        case 'title':
          comparison = a.title.localeCompare(b.title);
          break;

        default:
          comparison = 0;
      }

      return direction === 'desc' ? -comparison : comparison;
    });

    return sortedCards;
  }

  /**
   * Orders cards by how urgent they are. Cards without a deadline (info cards,
   * and todo cards nobody dated) always sink to the bottom, whichever direction
   * is selected — only the dated cards get flipped.
   */
  private compareByDeadline(a: Card, b: Card, direction: 'asc' | 'desc'): number {
    const aTime = a.deadline ? new Date(a.deadline).getTime() : null;
    const bTime = b.deadline ? new Date(b.deadline).getTime() : null;

    if (aTime === null || bTime === null) {
      if (aTime === bTime) return 0;
      return aTime === null ? 1 : -1;
    }

    const comparison = aTime - bTime;
    return direction === 'desc' ? -comparison : comparison;
  }

  // Checks whether a single card matches a dynamic collection's filters.
  // Reuses filterCards so membership rules stay identical to the backlog filter behavior.
  cardMatchesFilters(card: Card, filters: DynamicCollectionFilters): boolean {
    const { titleContains, ...rest } = filters;
    const fullFilter: BacklogFilter = {
      ...defaultBacklogFilter,
      ...rest,
      searchText: titleContains || '',
    };
    return this.filterCards([card], fullFilter).length > 0;
  }

  // Check if a dynamic collection's filters would match anything (i.e. at least one is set)
  hasActiveDynamicFilters(filters: DynamicCollectionFilters): boolean {
    return !!(
      (filters.titleContains || '').trim() ||
      filters.tags.length > 0 ||
      filters.status.length > 0 ||
      filters.source.length > 0 ||
      filters.user ||
      filters.withReminder !== null ||
      filters.isUnread !== null ||
      filters.dateRange.start ||
      filters.dateRange.end
    );
  }

  // Check if any filters are active (different from default)
  hasActiveFilters(filter: BacklogFilter): boolean {
    return !!(
      filter.searchText ||
      filter.collection_ids.length > 0 ||
      filter.tags.length > 0 ||
      filter.dateRange.start ||
      filter.dateRange.end ||
      filter.withReminder !== null ||
      filter.isUnread !== null ||
      filter.user ||
      filter.status.length > 0 ||
      filter.types.length > 0 ||
      filter.source.length > 0 ||
      filter.sortBy !== 'timestamp' ||
      filter.sortDirection !== 'desc'
    );
  }

  // Get logged-in user information for filter display
  getCurrentUserInfo(authService: any): string | null {
    // This will be used to show current user context in filters
    try {
      return authService.getUserInfo()?.then((userInfo: any) => userInfo?.name || null);
    } catch {
      return null;
    }
  }
}
