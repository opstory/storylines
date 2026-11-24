"""
Change events: the extension point that lets other editions (e.g. storylines-rte) react to cards and
storylines being created, updated or deleted, for example to enrich them.

Core's services report each change (CardService with `emit_card_change`, StorylineService with
`emit_storyline_change`); editions register their listeners with
`build_server(card_listeners=[...], storyline_listeners=[...])`.

During an HTTP request, the listeners are called once the response has been sent (see ChangeEventsMiddleware):
they see the objects as the whole request left them (some callers save more fields after the service call) and
run after the request's WebSocket events. Outside a request, or from a task that outlives it, they are called
right away. Changes are notified in the order they were made.

Listeners must be quick: start a task (asyncio.create_task) for slow work, re-read the object there, and write
only the fields they own. Their writes don't go through the services, so they don't trigger new events. An
exception in a listener is logged; it doesn't affect the other listeners or the request.
"""

from contextvars import ContextVar
from dataclasses import dataclass, field
from typing import Any, Awaitable, Callable, Iterable, Literal, Optional, Union

from storylines.utils.logging_config import get_logger

logger = get_logger(__name__)

CardAction = Literal["created", "updated", "deleted", "restored"]
StorylineAction = Literal["created", "updated", "deleted"]


@dataclass(frozen=True)
class CardChange:
    action: CardAction
    card_id: str
    organization_id: str
    workspace_id: str
    # "created": the fields given a value. "updated": the fields whose value changed, among the ones the audit
    # log tracks (title, description, type, tags, collection_id, status, deadline, reminders, is_unread,
    # is_sticky). Empty for "deleted" and "restored".
    changed_fields: frozenset[str] = frozenset()
    # "updated": the value each changed field had before
    previous_values: dict[str, Any] = field(default_factory=dict)
    # Who made the change, when known
    user_id: Optional[str] = None


@dataclass(frozen=True)
class StorylineChange:
    action: StorylineAction
    storyline_id: str
    organization_id: str
    workspace_id: str
    # "created": the fields given a value. "updated": the fields whose value changed, among name, card_ids,
    # closed and content. Empty for "deleted".
    changed_fields: frozenset[str] = frozenset()
    # "updated": the value each changed field had before
    previous_values: dict[str, Any] = field(default_factory=dict)
    # The cards added to and removed from the storyline ("deleted": all its cards are removed)
    added_card_ids: tuple[str, ...] = ()
    removed_card_ids: tuple[str, ...] = ()
    # Who made the change, when known
    user_id: Optional[str] = None


Change = Union[CardChange, StorylineChange]
CardListener = Callable[[CardChange], Awaitable[None]]
StorylineListener = Callable[[StorylineChange], Awaitable[None]]

_card_listeners: list[CardListener] = []
_storyline_listeners: list[StorylineListener] = []


def set_card_listeners(listeners: Iterable[CardListener]) -> None:
    """Replaces the registered card listeners (build_server does it)."""
    _card_listeners[:] = list(listeners)


def set_storyline_listeners(listeners: Iterable[StorylineListener]) -> None:
    """Replaces the registered storyline listeners (build_server does it)."""
    _storyline_listeners[:] = list(listeners)


class _DeferredChanges:
    """The changes reported during one HTTP request, notified once its response has been sent."""

    def __init__(self) -> None:
        self.changes: list[Change] = []
        self.open = True


_deferred: ContextVar[Optional[_DeferredChanges]] = ContextVar("storylines_changes", default=None)


async def emit_card_change(change: CardChange) -> None:
    """Reports a card change to the listeners: after the response during a request, right away otherwise."""
    await _emit(change)


async def emit_storyline_change(change: StorylineChange) -> None:
    """Reports a storyline change to the listeners: after the response during a request, right away
    otherwise."""
    await _emit(change)


async def _emit(change: Change) -> None:
    deferred = _deferred.get()
    if deferred is not None and deferred.open:
        deferred.changes.append(change)
        return
    await _notify(change)


async def _notify(change: Change) -> None:
    listeners = _card_listeners if isinstance(change, CardChange) else _storyline_listeners
    for listener in list(listeners):
        try:
            await listener(change)
        except Exception:
            logger.exception(f"Change listener {getattr(listener, '__name__', listener)} failed on {change}")


class ChangeEventsMiddleware:
    """ASGI middleware calling the change listeners once each HTTP response has been sent."""

    def __init__(self, app) -> None:
        self.app = app

    async def __call__(self, scope, receive, send) -> None:
        if scope["type"] != "http" or not (_card_listeners or _storyline_listeners):
            await self.app(scope, receive, send)
            return

        deferred = _DeferredChanges()
        token = _deferred.set(deferred)
        try:
            await self.app(scope, receive, send)
        finally:
            _deferred.reset(token)
            # Tasks started by the request share its context: their changes are now notified right away
            deferred.open = False
            for change in deferred.changes:
                await _notify(change)
