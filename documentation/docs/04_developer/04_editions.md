---
sidebar_position: 4
---

# Editions and extension points

Storylines is built as an open source core that other editions (e.g. Storylines RTE) build on, from their own
repository, without forking it. The core stays fully standalone; it only exposes a few extension points:

## Backend

- `build_server(edition=Edition(...), extra_routers=[...])` in `backend/storylines/utils/server.py`: the edition
  name and id are reported by `/api/health`, extra routers are mounted under the API prefix. An edition with its
  own `Edition(version=...)` reports it as `version`; the core version stays available as `core_version`.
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
- `extraTranslations`: extra `/i18n/<lang>/<name>.json` files merged on top of the core translations.

Keep these extension points backward compatible: editions depend on them.
