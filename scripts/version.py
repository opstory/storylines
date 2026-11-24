#!/usr/bin/env python3
"""
Storylines version management (no dependencies).

The version lives in several files, listed in VERSION_FILES; they must always agree.

    python3 scripts/version.py                    show the version (and check that the files agree)
    python3 scripts/version.py bump patch         X.Y.Z -> X.Y.(Z+1)   bug fixes only
    python3 scripts/version.py bump minor         X.Y.Z -> X.(Y+1).0   new features, compatible
    python3 scripts/version.py bump major         X.Y.Z -> (X+1).0.0   breaking changes
    python3 scripts/version.py set 2.0.0          explicit version (must be higher than the current one)
    python3 scripts/version.py check              the files agree, and the version's release notes entry, if
                                                  any, is filled in

A bump adds an empty entry for the new version at the top of the release notes, to fill in before releasing, or
to remove when the release isn't worth a note (e.g. changes for editions only).
"""

import argparse
import datetime
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
RELEASE_NOTES = ROOT / "frontend/public/release_notes.yaml"

# (file, regex whose group 1 is the version); only the first match in each file is used
VERSION_FILES = [
    ("frontend/package.json", r'^  "version": "([^"]+)"'),
    # Lock file: the root package, then its entry under "packages" > ""
    ("frontend/package-lock.json", r'^  "version": "([^"]+)"'),
    (
        "frontend/package-lock.json",
        r'^  "packages": \{\n    "": \{\n(?:      .*\n)*?      "version": "([^"]+)"',
    ),
    ("documentation/package.json", r'^  "version": "([^"]+)"'),
    ("backend/pyproject.toml", r'^version = "([^"]+)"'),
    ("backend/storylines/utils/server.py", r'^VERSION = "([^"]+)"'),
]

SEMVER = re.compile(r"^(\d+)\.(\d+)\.(\d+)$")


def fail(message: str):
    print(f"error: {message}", file=sys.stderr)
    sys.exit(1)


def parse(version: str) -> tuple[int, int, int]:
    match = SEMVER.match(version)
    if not match:
        fail(f"'{version}' is not a X.Y.Z version")
    return tuple(int(part) for part in match.groups())


def read_versions() -> list[tuple[str, str]]:
    versions = []
    for path, pattern in VERSION_FILES:
        match = re.search(
            pattern, (ROOT / path).read_text(encoding="utf-8"), re.MULTILINE
        )
        if not match:
            fail(f"no version found in {path}")
        versions.append((path, match.group(1)))
    return versions


def current_version() -> str:
    versions = read_versions()
    found = {version for _, version in versions}
    if len(found) != 1:
        details = "\n".join(f"  {path}: {version}" for path, version in versions)
        fail(f"the version files disagree:\n{details}")
    return found.pop()


def write_version(new: str):
    for path, pattern in VERSION_FILES:
        file = ROOT / path
        text = file.read_text(encoding="utf-8")
        match = re.search(pattern, text, re.MULTILINE)
        start, end = match.span(1)
        file.write_text(text[:start] + new + text[end:], encoding="utf-8")
        print(f"  {path}")


def release_note_entry(version: str) -> str | None:
    """The release notes entry of `version` (its lines, without the version line), or None"""
    text = RELEASE_NOTES.read_text(encoding="utf-8")
    match = re.search(
        rf"^'?{re.escape(version)}'?:[ \t]*\n((?:[ \t#].*\n|\n)*)", text, re.MULTILINE
    )
    return match.group(1) if match else None


def add_release_note(version: str, extra_fields: dict[str, str]):
    if release_note_entry(version) is not None:
        print(f"  {RELEASE_NOTES.relative_to(ROOT)} already has an entry for {version}")
        return
    fields = "".join(f"  {key}: '{value}'\n" for key, value in extra_fields.items())
    entry = (
        f"{version}:\n"
        f"  date: '{datetime.date.today().isoformat()}'\n"
        f"{fields}"
        "  features: []\n"
        "  improvements: []\n"
        "  bugFixes: []\n"
    )
    text = RELEASE_NOTES.read_text(encoding="utf-8")
    # Above the first entry, after any leading comment
    first_entry = re.search(r"^[^\s#]", text, re.MULTILINE)
    position = first_entry.start() if first_entry else len(text)
    RELEASE_NOTES.write_text(
        text[:position] + entry + text[position:], encoding="utf-8"
    )
    print(f"  {RELEASE_NOTES.relative_to(ROOT)}: new entry for {version}, to fill in")


def bumped(version: str, part: str) -> str:
    major, minor, patch = parse(version)
    if part == "major":
        return f"{major + 1}.0.0"
    if part == "minor":
        return f"{major}.{minor + 1}.0"
    return f"{major}.{minor}.{patch + 1}"


def release_note_fields() -> dict[str, str]:
    """Extra fields of a new release notes entry"""
    return {}


def change_version(new: str):
    old = current_version()
    if parse(new) <= parse(old):
        fail(f"{new} is not higher than the current version {old}")
    print(f"{old} -> {new}")
    write_version(new)
    add_release_note(new, release_note_fields())


def check():
    version = current_version()
    entry = release_note_entry(version)
    if entry is None:
        # Release notes are optional: a release can have none
        print(f"{version}: ok (no release notes entry)")
        return
    if not re.search(r"^\s+- title:", entry, re.MULTILINE):
        fail(
            f"the {version} entry of {RELEASE_NOTES.relative_to(ROOT)} lists no change"
        )
    print(f"{version}: ok")


def main():
    parser = argparse.ArgumentParser(
        description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter
    )
    commands = parser.add_subparsers(dest="command")
    commands.add_parser("show", help="show the version")
    bump = commands.add_parser("bump", help="bump the major, minor or patch version")
    bump.add_argument("part", choices=["major", "minor", "patch"])
    set_version = commands.add_parser("set", help="set an explicit version")
    set_version.add_argument("version")
    commands.add_parser(
        "check", help="check the files and release notes before a release"
    )
    args = parser.parse_args()

    if args.command == "bump":
        change_version(bumped(current_version(), args.part))
    elif args.command == "set":
        change_version(args.version)
    elif args.command == "check":
        check()
    else:
        print(current_version())


if __name__ == "__main__":
    main()
