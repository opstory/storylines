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
  // Only in the workspace list (GET /organizations/{id}/workspaces)
  nb_storylines?: number;
  nb_open_storylines?: number;
  last_modified_at?: string | null;
  last_modified_by?: string | null;
  last_visited_at?: string | null;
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
