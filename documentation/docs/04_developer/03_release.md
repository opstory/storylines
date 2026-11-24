---
sidebar_position: 3
---

# Versions and releases

## Version numbers

Storylines follows [semantic versioning](https://semver.org/), `X.Y.Z`:

- `X`, major: breaking changes (an API, a configuration or an edition extension point that is removed or behaves
  differently, a data migration that can't be undone...);
- `Y`, minor: new features, compatible with the previous minor versions of the same major version;
- `Z`, patch: bug fixes only.

The version is written in several files, which must always agree:

- `frontend/package.json` and `frontend/package-lock.json`: shown in the app (side nav and profile menu);
- `documentation/package.json`;
- `backend/pyproject.toml` and `VERSION` in `backend/storylines/utils/server.py`: reported by `/api/health`.

Never edit them by hand: `scripts/version.py` changes them all at once.

```bash
python3 scripts/version.py                 # current version (fails if the files disagree)
python3 scripts/version.py bump patch      # 1.45.0 -> 1.45.1
python3 scripts/version.py bump minor      # 1.45.0 -> 1.46.0
python3 scripts/version.py bump major      # 1.45.0 -> 2.0.0
python3 scripts/version.py set 1.50.0      # explicit version, higher than the current one
python3 scripts/version.py check           # ready to release? (files agree, release notes entry filled in if any)
```

The script only needs Python 3.10, without dependencies.

## Release notes

Users see the release notes in the app: the "Latest features" dialog opens by itself when a version they haven't
seen yet is deployed. They are written in `frontend/public/release_notes.yaml`, newest version first, in French:

```yaml
1.46.0:
  date: '2026-11-20'
  features:
    - title: 'Short title'
      description: 'Optional description'
  improvements:
    - title: '...'
  bugFixes:
    - title: '...'
```

`bump` and `set` add an empty entry for the new version, dated today. Fill it in, and set the date of the release,
or remove it when the release isn't worth a note for users (e.g. it only adds extension points for editions).
`check` fails as long as the entry is there but lists no change.

## Releasing

All changes are merged into the `dev` branch. A release is the change that bumps the version on `dev`. There are
no release tags.

1. Bump the version, in the merge request of the release's last change or in one of its own:
   `python3 scripts/version.py bump minor` (or `patch`, `major`).
2. Fill in its release notes entry with every change users can see since the previous release, and set the release
   date (or remove the entry when there is none).
3. Check: `python3 scripts/version.py check`.
4. Merge it into `dev`.

Editions pin a commit of `dev`, normally the release's. A release is what they upgrade to, so every change an
edition needs must be released first.

## Editions

An edition built on core (see [Editions and extension points](./04_editions.md)) has its own version, release
notes and release process, managed in its own repository. In the app it shows its version, with the core version it
is built on ("Based on Storylines 1.46.0"), and both release notes, sorted by date.
