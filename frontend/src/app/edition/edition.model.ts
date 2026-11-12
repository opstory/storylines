import { Routes } from '@angular/router';
import { IconButtonComponent } from '@design-system-rte/angular';

export type ActionIcon = ReturnType<IconButtonComponent['name']>;

/**
 * An action shown as an icon button on each row of the workspaces list.
 * When `path` is set the action is available and navigates to /workspaces/:workspaceId/<path>,
 * otherwise it is shown locked and opens `unavailableUrl` in a new tab.
 */
export interface WorkspaceAction {
  id: string;
  icon: ActionIcon;
  labelKey: string;
  path?: string;
  unavailableUrl?: string;
}

/**
 * Describes what a build of Storylines adds on top of the core app.
 * Core code imports the active edition through the `@edition` path alias (see tsconfig.json);
 * other editions (e.g. storylines-rte) remap that alias to their own file at build time.
 */
export interface Edition {
  id: string;
  /** Appended to the app name, e.g. "Storylines RTE". Empty for the core edition. */
  label: string;
  /** Optional logo URL (e.g. an asset of the edition), shown in the side nav above the profile item. */
  logo?: string;
  /**
   * The edition's own version, shown in place of the core version (which stays visible as "Based on Storylines
   * <core version>"). Unset for the core edition.
   */
  version?: string;
  /**
   * Optional URL of the edition's release notes (same YAML format as release_notes.yaml). They are shown in the
   * release notes dialog together with the core ones, sorted by date.
   */
  releaseNotes?: string;
  /** Extra routes, added next to the core routes (behind the same auth guard). */
  routes: Routes;
  workspaceActions: WorkspaceAction[];
  /** Extra translation files merged on top of the core ones: /i18n/<lang>/<name>.json */
  extraTranslations: string[];
}
