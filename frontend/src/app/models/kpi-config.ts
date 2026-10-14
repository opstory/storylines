export type KpiType =
  | 'reminders'
  | 'done'
  | 'ongoing'
  | 'storylines'
  | 'tag'
  | 'nbCards'
  | 'nbCollections';

export interface KpiConfig {
  id: string;
  type: KpiType;
  label: string;
  icon: string;
  enabled: boolean;
  tagName?: string; // Only for 'tag' type
}

export interface KpiValue {
  config: KpiConfig;
  count: number;
}

// A KPI offered in the KPI selector, shown in the top bar when selected
export interface KpiOption extends KpiValue {
  selected: boolean;
}

export const DEFAULT_KPI_CONFIGS: KpiConfig[] = [
  {
    id: 'reminders',
    type: 'reminders',
    label: 'Rappels',
    icon: 'notifications',
    enabled: true,
  },
  {
    id: 'done',
    type: 'done',
    label: 'Done',
    icon: 'check_circle',
    enabled: true,
  },
  {
    id: 'ongoing',
    type: 'ongoing',
    label: 'Ongoing',
    icon: 'pending',
    enabled: true,
  },
  {
    id: 'storylines',
    type: 'storylines',
    label: 'Storylines',
    icon: 'timeline',
    enabled: true,
  },
  {
    id: 'nbCards',
    type: 'nbCards',
    label: 'Cartes',
    icon: 'collections',
    enabled: false,
  },
  {
    id: 'nbCollections',
    type: 'nbCollections',
    label: 'Collections',
    icon: 'category',
    enabled: false,
  },
];
