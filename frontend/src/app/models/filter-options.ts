import { CardStatus, CardSourceType } from './card';

export const CARD_STATUS_OPTIONS: { value: CardStatus; labelKey: string }[] = [
  { value: 'ongoing', labelKey: 'cards.menu.statusOngoing' },
  { value: 'done', labelKey: 'cards.menu.statusDone' },
  { value: 'obsolete', labelKey: 'cards.menu.statusObsolete' },
];

export const CARD_SOURCE_OPTIONS: { value: CardSourceType; labelKey: string }[] = [
  { value: 'manual', labelKey: 'backlogFilter.sourceManual' },
  { value: 'mockup', labelKey: 'backlogFilter.sourceMockup' },
  { value: 'data', labelKey: 'backlogFilter.sourceData' },
  { value: 'smart_pen', labelKey: 'backlogFilter.sourceSmartPen' },
];
