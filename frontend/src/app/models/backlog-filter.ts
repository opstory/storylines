import { CardStatus, CardSourceType, CardType } from './card';

export type BacklogSortBy = 'timestamp' | 'title' | 'deadline';

// Filter interface for backlog cards
export interface BacklogFilter {
  searchText: string;
  collection_ids: string[];
  tags: string[];
  dateRange: {
    start: Date | null;
    end: Date | null;
  };
  withReminder: boolean | null;
  isUnread: boolean | null;
  user: string | null;
  status: CardStatus[];
  types: CardType[];
  source: CardSourceType[];
  sortBy: BacklogSortBy;
  sortDirection: 'asc' | 'desc';
}

// Default filter state
export const defaultBacklogFilter: BacklogFilter = {
  searchText: '',
  collection_ids: [],
  tags: [],
  dateRange: {
    start: null,
    end: null,
  },
  withReminder: null,
  isUnread: null,
  user: null,
  status: [],
  types: [],
  source: [],
  sortBy: 'timestamp',
  sortDirection: 'desc',
};

// Filter subset used to define dynamic collection membership.
// Excludes sort/collection_ids: those don't determine whether a card belongs.
// titleContains isn't part of BacklogFilter (that uses searchText for a transient,
// non-persisted quick search) so it's added explicitly here.
export type DynamicCollectionFilters = Pick<
  BacklogFilter,
  'tags' | 'status' | 'source' | 'user' | 'withReminder' | 'isUnread' | 'dateRange'
> & {
  titleContains: string;
};

export const defaultDynamicCollectionFilters: DynamicCollectionFilters = {
  titleContains: '',
  tags: [],
  status: [],
  source: [],
  user: null,
  withReminder: null,
  isUnread: null,
  dateRange: { start: null, end: null },
};

// Shape of the reactive form used to edit dynamic collection filters
export interface DynamicCollectionFiltersFormValue {
  titleContains: string;
  tags: string[];
  status: CardStatus[];
  source: CardSourceType[];
  user: string | null;
  withReminder: boolean | null;
  isUnread: boolean | null;
  dateStart: Date | null;
  dateEnd: Date | null;
}

export function buildDynamicCollectionFilters(
  formValue: Partial<DynamicCollectionFiltersFormValue>
): DynamicCollectionFilters {
  return {
    titleContains: formValue.titleContains || '',
    tags: formValue.tags || [],
    status: formValue.status || [],
    source: formValue.source || [],
    user: formValue.user || null,
    withReminder: formValue.withReminder ?? null,
    isUnread: formValue.isUnread ?? null,
    dateRange: {
      start: formValue.dateStart || null,
      end: formValue.dateEnd || null,
    },
  };
}

export function dynamicCollectionFiltersToFormValue(
  filters: DynamicCollectionFilters
): DynamicCollectionFiltersFormValue {
  return {
    titleContains: filters.titleContains,
    tags: filters.tags,
    status: filters.status,
    source: filters.source,
    user: filters.user,
    withReminder: filters.withReminder,
    isUnread: filters.isUnread,
    dateStart: filters.dateRange.start,
    dateEnd: filters.dateRange.end,
  };
}
