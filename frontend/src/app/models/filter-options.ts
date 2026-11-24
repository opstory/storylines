import { BacklogSortBy } from './backlog-filter';
import { Card, CardStatus, CardSourceFilterValue, CardType } from './card';
import { EDITION } from '@edition';

export const CARD_STATUS_OPTIONS: { value: CardStatus; labelKey: string }[] = [
  { value: 'ongoing', labelKey: 'cards.menu.statusOngoing' },
  { value: 'done', labelKey: 'cards.menu.statusDone' },
];

export const CARD_TYPE_OPTIONS: { value: CardType; labelKey: string }[] = [
  { value: 'info', labelKey: 'cards.menu.typeInfo' },
  { value: 'todo', labelKey: 'cards.menu.typeTodo' },
];

export const CARD_SOURCE_OPTIONS: { value: CardSourceFilterValue; labelKey: string }[] = [
  { value: 'manual', labelKey: 'backlogFilter.sourceManual' },
  { value: 'mockup', labelKey: 'backlogFilter.sourceMockup' },
  { value: 'data', labelKey: 'backlogFilter.sourceData' },
  { value: 'smart_pen', labelKey: 'backlogFilter.sourceSmartPen' },
  // Finer filters of the edition (see src/app/edition)
  ...(EDITION.cardSourceFilters ?? []).map(filter => ({
    value: `edition:${filter.id}` as CardSourceFilterValue,
    labelKey: filter.labelKey,
  })),
];

/** Whether the card matches one of the selected source filter values (all cards when none is selected). */
export function matchesSourceFilter(card: Card, values: CardSourceFilterValue[]): boolean {
  if (values.length === 0) return true;
  return values.some(value => {
    if (!value.startsWith('edition:')) return card.source.type === value;
    const filter = (EDITION.cardSourceFilters ?? []).find(f => `edition:${f.id}` === value);
    return !!filter && filter.matches(card);
  });
}

export const CARD_SORT_OPTIONS: { value: BacklogSortBy; labelKey: string }[] = [
  { value: 'timestamp', labelKey: 'backlogFilter.date' },
  { value: 'title', labelKey: 'backlogFilter.cardTitle' },
  { value: 'deadline', labelKey: 'backlogFilter.deadline' },
];

// The direction labels only make sense relative to what is being sorted
export function sortDirectionLabelKeys(sortBy: BacklogSortBy): { asc: string; desc: string } {
  return sortBy === 'deadline'
    ? { asc: 'backlogFilter.mostUrgentFirst', desc: 'backlogFilter.leastUrgentFirst' }
    : { asc: 'backlogFilter.oldestFirst', desc: 'backlogFilter.newestFirst' };
}

// Icon shown to the left of a todo card's title, per status
export const CARD_STATUS_ICONS: Record<CardStatus, string> = {
  ongoing: 'checkbox-empty',
  done: 'checkbox',
  expired: 'hourglass',
};
