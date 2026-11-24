---
sidebar_position: 4
---

# Editions and extension points

Storylines is built as an open source core that other editions (e.g. Storylines RTE) build on, from their own
repository, without forking it. The core stays fully standalone; it only exposes a few extension points:

## Backend

- `build_server(edition=Edition(...), extra_routers=[...], extra_document_models=[...])` in
  `backend/storylines/utils/server.py`: the edition name and id are reported by `/api/health`, extra routers are
  mounted under the API prefix, and extra Beanie documents (the edition's own MongoDB collections) are initialized
  with the core ones. An edition with its own `Edition(version=...)` reports it as `version`; the core version stays
  available as `core_version`.
- `storylines.cli.main(server_factory=...)` reuses the command line with another app factory.
- The backend is an installable package (`pip install -e backend`), imported as `storylines.*`.

## Frontend

Core code imports the active edition from the `@edition` path alias (`tsconfig.json`), which points to
`src/app/edition/core.edition.ts`. An edition remaps the alias to its own file at build time to add:

- `routes`: extra pages, next to the core routes;
- `workspaceActions`: icon buttons on each row of the workspaces list. An action without `path` is shown locked
  and opens `unavailableUrl` (the documentation) in a new tab;
- `label`: appended to the app name ("Storylines RTE");
- `logo`: optional image URL shown in the side nav, above the profile item;
- `version`: the edition's own version, shown in place of the core one, with "Based on Storylines `<core version>`";
- `releaseNotes`: URL of the edition's release notes (same format as `release_notes.yaml`), shown with the core
  release notes, sorted by date;
- `extraTranslations`: extra `/i18n/<lang>/<name>.json` files merged on top of the core translations;
- `storylineViews`: other views of a storyline, shown in its panel instead of its cards (e.g. a summary). Each view
  gets a toggle button in the storyline header and a menu item, disabled while `available(storyline)` is false. Its
  `component` gets the input `storyline`. `busyIds` (optional, called in an injection context) gives the ids of the
  storylines whose view is being updated: a spinner replaces their button meanwhile;
- `adminSections`: extra pages of the Administration part of the settings, shown to admins only, at
  `/settings?section=admin-<id>` (`id`, Material `icon`, `labelKey`, `component`). Their API must check admin
  rights itself (`Depends(verify_admin_access)`);
- `cardTextViews`: other renderings of a card's title and description in the card preview (e.g. highlighted
  keywords), each with an on/off switch, on when the card opens unless `enabledByDefault` is false. The first view
  turned on and `available` for a field renders it, with the inputs `card`, `field` and `text`;
- `workspaceMenuItems`: extra items of the menu of each row of the workspaces list, after "Set as default". `run`
  gets the workspace and is called in an injection context, so it can `inject()` services (e.g. to open a dialog);
- `workspaceViews`: other views of a workspace, shown instead of its board. The workspace toolbar then shows a
  toggle button per view, after a "Board" button. The active view is in the URL (`?view=<id>`) and its `component`
  gets the inputs `organizationId` and `workspaceId`;
- `cardDecorations`: marks on some cards in the card lists: a top border in `color` and, before the timestamp, an
  `icon` and a label (`labelKey`). The first decoration whose `applies(card)` is true is used;
- `cardSourceFilters`: extra options of the cards' source filter (backlog and dynamic collections), finer than the
  source type, e.g. on `source.metadata`. They are stored in the filter as `edition:<id>`, and a card matches when
  `matches(card)` is true.

Editions often build on the free-form `content` of storylines and cards. `StorylineService.storylineEvents$` tells
them when a storyline is updated by the server (with its previous content and whether cards were added or removed),
deleted, or when the storylines are reset; `StorylineService.updateStorylineContent()` saves a storyline's content.

Keep these extension points backward compatible: editions depend on them.
