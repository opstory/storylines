import { CardStatus, CardSourceType } from './card';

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
  cardTypes: CardSourceType[];
  sortBy: 'timestamp' | 'title';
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
  cardTypes: [],
  sortBy: 'timestamp',
  sortDirection: 'desc',
};
