import { BacklogSortBy } from './backlog-filter';
import { CardStatus, CardSourceType, CardType } from './card';

export const CARD_STATUS_OPTIONS: { value: CardStatus; labelKey: string }[] = [
  { value: 'ongoing', labelKey: 'cards.menu.statusOngoing' },
  { value: 'done', labelKey: 'cards.menu.statusDone' },
  { value: 'expired', labelKey: 'cards.menu.statusExpired' },
];

export const CARD_TYPE_OPTIONS: { value: CardType; labelKey: string }[] = [
  { value: 'info', labelKey: 'cards.menu.typeInfo' },
  { value: 'todo', labelKey: 'cards.menu.typeTodo' },
];

export const CARD_SOURCE_OPTIONS: { value: CardSourceType; labelKey: string }[] = [
  { value: 'manual', labelKey: 'backlogFilter.sourceManual' },
  { value: 'mockup', labelKey: 'backlogFilter.sourceMockup' },
  { value: 'data', labelKey: 'backlogFilter.sourceData' },
  { value: 'smart_pen', labelKey: 'backlogFilter.sourceSmartPen' },
];

export const CARD_SORT_OPTIONS: { value: BacklogSortBy; labelKey: string }[] = [
  { value: 'timestamp', labelKey: 'backlogFilter.date' },
  { value: 'title', labelKey: 'backlogFilter.content' },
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
