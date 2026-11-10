from dataclasses import dataclass


@dataclass(frozen=True)
class Edition:
    """
    Identifies which build of Storylines is running.
    The open source core runs CORE_EDITION; other editions (e.g. storylines-rte) pass theirs to build_server.
    """

    id: str
    name: str


CORE_EDITION = Edition(id="core", name="Storylines")
