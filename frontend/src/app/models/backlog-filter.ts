import { ParamMap, Params } from '@angular/router';
import { CardStatus, CardSourceFilterValue, CardType } from './card';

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
  source: CardSourceFilterValue[];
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

// yyyy-MM-dd in local time, so a date picked in the datepicker round-trips to the
// same calendar day regardless of timezone (an ISO/UTC string can shift by a day).
function dateToQueryParam(date: Date | null): string | null {
  if (!date) return null;
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function dateFromQueryParam(value: string | null): Date | null {
  if (!value) return null;
  const [year, month, day] = value.split('-').map(Number);
  if (!year || !month || !day) return null;
  const date = new Date(year, month - 1, day);
  return isNaN(date.getTime()) ? null : date;
}

function listFromQueryParam(value: string | null): string[] {
  return value ? value.split(',').filter(Boolean) : [];
}

function boolFromQueryParam(value: string | null): boolean | null {
  if (value === 'true') return true;
  if (value === 'false') return false;
  return null;
}

// Serializes a BacklogFilter to URL query params, so the current filter state can be
// shared by copying the URL. Fields left at their default are omitted (rather than
// written as their default value) to keep the URL as short as possible, and so a
// plain `Params` replace (the default queryParamsHandling) clears them when reset.
export function backlogFilterToQueryParams(filter: BacklogFilter): Params {
  return {
    q: filter.searchText || null,
    collections: filter.collection_ids.length ? filter.collection_ids.join(',') : null,
    tags: filter.tags.length ? filter.tags.join(',') : null,
    dateStart: dateToQueryParam(filter.dateRange.start),
    dateEnd: dateToQueryParam(filter.dateRange.end),
    reminder: filter.withReminder === null ? null : String(filter.withReminder),
    unread: filter.isUnread === null ? null : String(filter.isUnread),
    user: filter.user || null,
    status: filter.status.length ? filter.status.join(',') : null,
    types: filter.types.length ? filter.types.join(',') : null,
    source: filter.source.length ? filter.source.join(',') : null,
    sortBy: filter.sortBy !== defaultBacklogFilter.sortBy ? filter.sortBy : null,
    sortDirection:
      filter.sortDirection !== defaultBacklogFilter.sortDirection ? filter.sortDirection : null,
  };
}

// Rebuilds a BacklogFilter from URL query params. Missing or malformed params fall
// back to their default, so a hand-edited or partial URL never produces an invalid
// filter — at worst it under-filters.
export function backlogFilterFromQueryParams(params: ParamMap): BacklogFilter {
  return {
    searchText: params.get('q') || '',
    collection_ids: listFromQueryParam(params.get('collections')),
    tags: listFromQueryParam(params.get('tags')),
    dateRange: {
      start: dateFromQueryParam(params.get('dateStart')),
      end: dateFromQueryParam(params.get('dateEnd')),
    },
    withReminder: boolFromQueryParam(params.get('reminder')),
    isUnread: boolFromQueryParam(params.get('unread')),
    user: params.get('user') || null,
    status: listFromQueryParam(params.get('status')) as CardStatus[],
    types: listFromQueryParam(params.get('types')) as CardType[],
    source: listFromQueryParam(params.get('source')) as CardSourceFilterValue[],
    sortBy: (params.get('sortBy') as BacklogSortBy | null) || defaultBacklogFilter.sortBy,
    sortDirection:
      (params.get('sortDirection') as 'asc' | 'desc' | null) || defaultBacklogFilter.sortDirection,
  };
}

// Shape of the reactive form used to edit dynamic collection filters
export interface DynamicCollectionFiltersFormValue {
  titleContains: string;
  tags: string[];
  status: CardStatus[];
  types: CardType[];
  source: CardSourceFilterValue[];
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
