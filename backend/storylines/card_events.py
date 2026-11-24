"""
Card change events: the extension point that lets other editions (e.g. storylines-rte) react to cards being
created, updated, deleted or restored, for example to enrich them.

Core's CardService reports each change with `emit_card_change`; editions register their listeners with
`build_server(card_listeners=[...])`.

During an HTTP request, the listeners are called once the response has been sent (see CardEventsMiddleware):
they see the card as the whole request left it (some callers save more fields after the CardService call) and
run after the request's WebSocket events. Outside a request, or from a task that outlives it, they are called
right away.

Listeners must be quick: start a task (asyncio.create_task) for slow work, re-read the card there, and write
only the fields they own. Their writes don't go through CardService, so they don't trigger new events. An
exception in a listener is logged; it doesn't affect the other listeners or the request.
"""

from contextvars import ContextVar
from dataclasses import dataclass, field
from typing import Any, Awaitable, Callable, Iterable, Literal, Optional

from storylines.utils.logging_config import get_logger

logger = get_logger(__name__)

CardAction = Literal["created", "updated", "deleted", "restored"]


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


CardListener = Callable[[CardChange], Awaitable[None]]

_listeners: list[CardListener] = []


def set_card_listeners(listeners: Iterable[CardListener]) -> None:
    """Replaces the registered listeners (build_server does it)."""
    _listeners[:] = list(listeners)


class _DeferredChanges:
    """The changes reported during one HTTP request, notified once its response has been sent."""

    def __init__(self) -> None:
        self.changes: list[CardChange] = []
        self.open = True


_deferred: ContextVar[Optional[_DeferredChanges]] = ContextVar("storylines_card_changes", default=None)


async def emit_card_change(change: CardChange) -> None:
    """Reports a change to the listeners: after the response during a request, right away otherwise."""
    deferred = _deferred.get()
    if deferred is not None and deferred.open:
        deferred.changes.append(change)
        return
    await _notify(change)


async def _notify(change: CardChange) -> None:
    for listener in list(_listeners):
        try:
            await listener(change)
        except Exception:
            logger.exception(f"Card listener {getattr(listener, '__name__', listener)} failed on {change}")


class CardEventsMiddleware:
    """ASGI middleware calling the card listeners once each HTTP response has been sent."""

    def __init__(self, app) -> None:
        self.app = app

    async def __call__(self, scope, receive, send) -> None:
        if scope["type"] != "http" or not _listeners:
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
