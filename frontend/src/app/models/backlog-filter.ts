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

// Filter subset used to define dynamic collection membership, plus the order the
// matching cards are listed in (a todo collection is only useful with the most
// urgent card on top, so the ordering is stored with the collection).
// Excludes collection_ids: filtering a collection by collection would be circular.
// titleContains isn't part of BacklogFilter (that uses searchText for a transient,
// non-persisted quick search) so it's added explicitly here.
export type DynamicCollectionFilters = Pick<
  BacklogFilter,
  | 'tags'
  | 'status'
  | 'types'
  | 'source'
  | 'user'
  | 'withReminder'
  | 'isUnread'
  | 'dateRange'
  | 'sortBy'
  | 'sortDirection'
> & {
  titleContains: string;
};

export const defaultDynamicCollectionFilters: DynamicCollectionFilters = {
  titleContains: '',
  tags: [],
  status: [],
  types: [],
  source: [],
  user: null,
  withReminder: null,
  isUnread: null,
  dateRange: { start: null, end: null },
  sortBy: 'timestamp',
  sortDirection: 'desc',
};

// Filters come back from the API as plain JSON: dates are ISO strings, and
// collections saved before a filter existed have no key for it at all. Rebuilding
// them on top of the defaults gives consumers a complete, correctly typed object.
export function normalizeDynamicCollectionFilters(
  filters: Partial<DynamicCollectionFilters> | null | undefined
): DynamicCollectionFilters {
  return {
    titleContains: filters?.titleContains || '',
    tags: filters?.tags ?? [],
    status: filters?.status ?? [],
    types: filters?.types ?? [],
    source: filters?.source ?? [],
    user: filters?.user ?? null,
    withReminder: filters?.withReminder ?? null,
    isUnread: filters?.isUnread ?? null,
    dateRange: {
      start: toFilterDate(filters?.dateRange?.start),
      end: toFilterDate(filters?.dateRange?.end),
    },
    sortBy: filters?.sortBy ?? defaultDynamicCollectionFilters.sortBy,
    sortDirection: filters?.sortDirection ?? defaultDynamicCollectionFilters.sortDirection,
  };
}

function toFilterDate(value: Date | string | null | undefined): Date | null {
  return value ? new Date(value) : null;
}

// Shape of the reactive form used to edit dynamic collection filters
export interface DynamicCollectionFiltersFormValue {
  titleContains: string;
  tags: string[];
  status: CardStatus[];
  types: CardType[];
  source: CardSourceType[];
  user: string | null;
  withReminder: boolean | null;
  isUnread: boolean | null;
  dateStart: Date | null;
  dateEnd: Date | null;
  sortBy: BacklogSortBy;
  sortDirection: 'asc' | 'desc';
}

export function buildDynamicCollectionFilters(
  formValue: Partial<DynamicCollectionFiltersFormValue>
): DynamicCollectionFilters {
  return {
    titleContains: formValue.titleContains || '',
    tags: formValue.tags || [],
    status: formValue.status || [],
    types: formValue.types || [],
    source: formValue.source || [],
    user: formValue.user || null,
    withReminder: formValue.withReminder ?? null,
    isUnread: formValue.isUnread ?? null,
    dateRange: {
      start: formValue.dateStart || null,
      end: formValue.dateEnd || null,
    },
    sortBy: formValue.sortBy || defaultDynamicCollectionFilters.sortBy,
    sortDirection: formValue.sortDirection || defaultDynamicCollectionFilters.sortDirection,
  };
}

export function dynamicCollectionFiltersToFormValue(
  filters: Partial<DynamicCollectionFilters> | null | undefined
): DynamicCollectionFiltersFormValue {
  const normalized = normalizeDynamicCollectionFilters(filters);
  return {
    titleContains: normalized.titleContains,
    tags: normalized.tags,
    status: normalized.status,
    types: normalized.types,
    source: normalized.source,
    user: normalized.user,
    withReminder: normalized.withReminder,
    isUnread: normalized.isUnread,
    dateStart: normalized.dateRange.start,
    dateEnd: normalized.dateRange.end,
    sortBy: normalized.sortBy,
    sortDirection: normalized.sortDirection,
  };
}

// The create and edit dialogs both drive the shared filter fields component, whose
// control names have to match exactly: they are built from this single place.
export function dynamicCollectionFiltersFormConfig(
  filters: Partial<DynamicCollectionFilters> | null | undefined
) {
  const value = dynamicCollectionFiltersToFormValue(filters);
  return {
    titleContains: [value.titleContains],
    tags: [value.tags],
    status: [value.status],
    types: [value.types],
    source: [value.source],
    user: [value.user],
    withReminder: [value.withReminder],
    isUnread: [value.isUnread],
    dateStart: [value.dateStart],
    dateEnd: [value.dateEnd],
    sortBy: [value.sortBy],
    sortDirection: [value.sortDirection],
  };
}
