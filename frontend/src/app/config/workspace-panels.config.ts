import { SplitAreaSize } from 'angular-split';

/**
 * Panel configuration for angular-split
 */
export interface PanelConfig {
  size: SplitAreaSize; // Initial size in pixels, or '*' for flexible
  minSize: number;
  maxSize?: number; // Maximum size in pixels
  collapsedSize: number;
  isFlexible?: boolean; // If true, uses '*' for size when expanded
  isCollapsed?: boolean;
}

export type WorkspacePanelSettings = Record<string, PanelConfig>;

export const DEFAULT_WORKSPACE_PANEL_SETTINGS: WorkspacePanelSettings = {
  backlog: {
    size: 380,
    minSize: 340,
    maxSize: 600,
    collapsedSize: 40,
  },
  collections: {
    size: '*',
    minSize: 330,
    collapsedSize: 40,
    isFlexible: true,
    isCollapsed: true, // Start with collections panel collapsed
  },
  timeline: {
    size: 210,
    minSize: 200,
    maxSize: 500,
    collapsedSize: 40,
  },
  storyline: {
    size: 400,
    minSize: 400,
    collapsedSize: 40,
  },
};

export const WORKSPACE_PANELS_STORAGE_KEY = 'workspace-panels-state';

export interface PanelState {
  size?: number; // Only stored for non-flexible panels
  isCollapsed: boolean;
}

export type WorkspacePanelsState = Record<string, PanelState>;
