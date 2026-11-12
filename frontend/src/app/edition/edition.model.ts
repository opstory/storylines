import { Type } from '@angular/core';
import { Routes } from '@angular/router';
import { IconButtonComponent } from '@design-system-rte/angular';
import { Observable } from 'rxjs';
import { Card } from '../models/card';
import { Storyline } from '../models/storyline';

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
 * Another view of a storyline, shown in its panel instead of its cards (e.g. a summary). Each view gets a toggle
 * button in the storyline header and an item in its menu.
 */
export interface StorylineView {
  id: string;
  icon: ActionIcon;
  /** Translation key of the button that shows the view ("Show cards" brings the cards back). */
  labelKey: string;
  /** Whether the storyline has something to show in this view; the button is disabled otherwise. */
  available: (storyline: Storyline) => boolean;
  /** Rendered instead of the cards, with the input `storyline`. */
  component: Type<unknown>;
  /**
   * Optional ids of the storylines whose view is being updated: a spinner replaces their button meanwhile.
   * Called once per storyline panel, in an injection context, so it can `inject()` services.
   */
  busyIds?: () => Observable<ReadonlySet<string>>;
  /** Translation key of the spinner's label. */
  busyLabelKey?: string;
}

export type CardTextField = 'title' | 'description';

/**
 * Another rendering of a card's title or description in the card preview, in place of the plain Markdown (e.g.
 * highlighted keywords). A switch in the preview turns it on and off.
 */
export interface CardTextView {
  id: string;
  /** Translation key of the switch's label. */
  toggleLabelKey: string;
  /** Whether the switch starts on when a card is opened (default: true). */
  enabledByDefault?: boolean;
  /** Whether the view has something to show for this field of the card. */
  available: (card: Card, field: CardTextField) => boolean;
  /** Rendered in place of the field, with the inputs `card`, `field` and `text`. */
  component: Type<unknown>;
}

/**
 * A page of the Administration part of the settings, shown to admins only, at /settings?section=admin-<id>.
 */
export interface AdminSection {
  id: string;
  /** Material icon name, like the core administration pages. */
  icon: string;
  /** Translation key of its link in the settings navigation. */
  labelKey: string;
  /** The page's content, below the "Administration" title. */
  component: Type<unknown>;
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
  /** Other views of a storyline, shown instead of its cards. */
  storylineViews?: StorylineView[];
  /** Extra pages of the Administration part of the settings (admins only). */
  adminSections?: AdminSection[];
  /** Other renderings of a card's title and description in the card preview. The first available one is used. */
  cardTextViews?: CardTextView[];
}
