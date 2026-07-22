import { Card } from './card';
import { DynamicCollectionFilters } from './backlog-filter';

export interface PassingStep {
  step_id: string;
  title: string;
  completed: boolean;
}

export interface CompletedPassing {
  _id: string;
  workspace_id: string;
  organization_id: string;
  username: string;
  completed_at: string;
  steps: PassingStep[];
}

export interface Collection {
  _id: string;
  name: string;
  is_dynamic?: boolean;
  filters?: DynamicCollectionFilters | null;
}

export interface Workspace {
  _id: string;
  name: string;
  organization_id: string;
  nb_cards: number;
  cards: Card[];
  storylines: any[];
  collections: Collection[];
  completed_passings: CompletedPassing[];
  max_storylines: number;
}

export interface Organization {
  _id: string;
  name: string;
}
