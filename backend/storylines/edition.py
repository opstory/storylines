from dataclasses import dataclass
from typing import Optional


@dataclass(frozen=True)
class Edition:
    """
    Identifies which build of Storylines is running.
    The open source core runs CORE_EDITION; other editions (e.g. storylines-rte) pass theirs to build_server.
    `version` is the edition's own version, reported by /health in place of the core version (which stays
    available as `core_version`). None for the core edition.
    """

    id: str
    name: str
    version: Optional[str] = None


CORE_EDITION = Edition(id="core", name="Storylines")
