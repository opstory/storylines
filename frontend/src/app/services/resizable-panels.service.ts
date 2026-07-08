import { Injectable } from '@angular/core';
import { BehaviorSubject } from 'rxjs';
import {
  WORKSPACE_PANELS_STORAGE_KEY,
  WorkspacePanelsState,
  DEFAULT_WORKSPACE_PANEL_SETTINGS,
} from '../config/workspace-panels.config';
import { SplitAreaSize } from 'angular-split';
import { L } from '@angular/cdk/keycodes';

/**
 * Service providing state management and localStorage persistence for workspace panels using angular-split.
 * This service is simplified compared to the previous implementation - angular-split handles all the
 * DOM manipulation and drag logic, we only need to manage the panel state and persistence.
 */
@Injectable({
  providedIn: 'root',
})
export class WorkspacePanelsService {
  private panelState = new BehaviorSubject<WorkspacePanelsState>(this.buildDefaultState());

  readonly panelState$ = this.panelState.asObservable();

  constructor() {
    this.loadFromLocalStorage();
  }

  // Build default state from settings
  private buildDefaultState(): WorkspacePanelsState {
    const state: WorkspacePanelsState = {};
    for (const [panelId, config] of Object.entries(DEFAULT_WORKSPACE_PANEL_SETTINGS)) {
      state[panelId] = {
        size: config.isFlexible ? undefined : (config.size as number),
        isCollapsed: config.isCollapsed ?? false,
      };
    }
    return state;
  }

  // Get current panel state
  getState(): WorkspacePanelsState {
    return this.panelState.value;
  }

  // Get collapsed state for a panel
  isCollapsed(panelId: string): boolean {
    return this.panelState.value[panelId]?.isCollapsed ?? false;
  }

  // Toggle panel collapsed state
  toggleCollapsed(panelId: string): void {
    const currentState = { ...this.panelState.value };
    if (currentState[panelId]) {
      currentState[panelId] = {
        ...currentState[panelId],
        isCollapsed: !currentState[panelId].isCollapsed,
      };
      this.panelState.next(currentState);
      this.saveToLocalStorage();
    }
  }

  // Set panel collapsed state
  setCollapsed(panelId: string, isCollapsed: boolean): void {
    const currentState = { ...this.panelState.value };
    if (currentState[panelId]) {
      currentState[panelId] = {
        ...currentState[panelId],
        isCollapsed,
      };
      this.panelState.next(currentState);
      this.saveToLocalStorage();
    }
  }

  // Update sizes from angular-split dragEnd event
  // panelIds should be in the same order as the split areas
  updateSizes(sizes: SplitAreaSize[], panelIds: string[]): void {
    const currentState = { ...this.panelState.value };

    panelIds.forEach((panelId, index) => {
      const config = DEFAULT_WORKSPACE_PANEL_SETTINGS[panelId];
      // Only store size for non-flexible panels and non-collapsed panels
      if (config && !config.isFlexible && typeof sizes[index] === 'number') {
        const size = sizes[index] as number;
        // Don't save collapsed size as the expanded size
        if (size > config.collapsedSize) {
          currentState[panelId] = {
            ...currentState[panelId],
            size,
          };
        }
      }
    });

    this.panelState.next(currentState);
    this.saveToLocalStorage();
  }

  // Get size for a panel (for binding to angular-split)
  getSize(panelId: string): number | undefined {
    return this.panelState.value[panelId]?.size;
  }

  // Save state to localStorage
  private saveToLocalStorage(): void {
    try {
      localStorage.setItem(WORKSPACE_PANELS_STORAGE_KEY, JSON.stringify(this.panelState.value));
    } catch (error) {
      console.warn('Failed to save panel state to localStorage:', error);
    }
  }

  // Load state from localStorage
  private loadFromLocalStorage(): void {
    try {
      const saved = localStorage.getItem(WORKSPACE_PANELS_STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved) as WorkspacePanelsState;
        const state = { ...this.panelState.value };

        for (const [panelId, savedPanelState] of Object.entries(parsed)) {
          if (state[panelId] && savedPanelState) {
            const config = DEFAULT_WORKSPACE_PANEL_SETTINGS[panelId];
            state[panelId] = {
              size:
                !config?.isFlexible &&
                typeof savedPanelState.size === 'number' &&
                savedPanelState.size > 0
                  ? savedPanelState.size
                  : state[panelId].size,
              isCollapsed: savedPanelState.isCollapsed ?? false,
            };
          }
        }

        this.panelState.next(state);
      }
    } catch (error) {
      console.warn('Failed to load panel state from localStorage:', error);
    }
  }

  // Reset to defaults
  resetToDefaults(): void {
    this.panelState.next(this.buildDefaultState());
    this.saveToLocalStorage();
  }
}
