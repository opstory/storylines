"""
The MCP tools. They take the organization and workspace by name, and cards, collections and storylines by
ID (the get_*_ids_by_* tools look IDs up). Each tool calls core's route handlers with the caller's
identity, so access checks, audit logs, WebSocket events and change listeners are the REST API's.

The docstrings are what the LLM reads to pick and call a tool: keep them precise.
"""

import functools
import re
from dataclasses import dataclass
from datetime import datetime
from typing import Annotated, Any, Awaitable, Callable, Literal, Optional

import pytz
from bson import ObjectId
from fastapi import HTTPException
from mcp.server.mcpserver import MCPServer
from mcp.server.mcpserver.exceptions import ToolError
from mcp.types import ToolAnnotations
from pydantic import Field

from storylines.mcp.endpoint import current_user
from storylines.models.card import (
    Card,
    CardCreation,
    CardResponse,
    CardSource,
    CardStatus,
    CardType,
    CardUpdate,
)
from storylines.models.collection import CollectionCreation, CollectionUpdate
from storylines.models.organization import Organization
from storylines.models.storyline import Storyline, StorylineCreation, StorylineUpdate
from storylines.models.workspace import Workspace
from storylines.routes import cards as cards_routes
from storylines.routes import organizations as organizations_routes
from storylines.routes import storylines as storylines_routes
from storylines.routes import workspaces as workspaces_routes
from storylines.services.database_service import CardService
from storylines.utils.datetime_utils import convert_utc_to_paris, convert_utc_to_paris_iso
from storylines.utils.dual_auth import verify_user_organization_access, verify_user_workspace_access

PARIS = pytz.timezone("Europe/Paris")

INSTRUCTIONS = """\
Storylines is a logbook for control room operators. An organization has workspaces; a workspace has cards
(events, notes and todos, with a title, description, tags and timestamp), collections (columns grouping
cards) and storylines (named threads of related cards).

Tools take the organization and workspace by name: use get_organizations and get_workspaces to find them.
Cards, collections and storylines are given by ID: look IDs up with get_card_ids_by_title, get_cards,
get_collection_ids_by_name and get_storyline_ids_by_name. Dates without a time zone are Paris time."""

# Tool annotations, so that clients can tell reads from writes and ask before destructive ones
READ = ToolAnnotations(read_only_hint=True, open_world_hint=False)
CREATE = ToolAnnotations(
    read_only_hint=False, destructive_hint=False, idempotent_hint=False, open_world_hint=False
)
UPDATE = ToolAnnotations(
    read_only_hint=False, destructive_hint=False, idempotent_hint=True, open_world_hint=False
)
DESTRUCTIVE = ToolAnnotations(
    read_only_hint=False, destructive_hint=True, idempotent_hint=True, open_world_hint=False
)

SourceType = Literal["manual", "mockup", "data", "smart_pen"]


################################################################################
# Helpers


@dataclass
class Scope:
    """A workspace the caller has access to."""

    organization_id: str
    organization_name: str
    workspace: Workspace

    @property
    def workspace_id(self) -> str:
        return str(self.workspace.id)


async def _organization(organization_name: str) -> Organization:
    organization = await Organization.find_one(Organization.name == organization_name)
    if organization is None:
        raise ToolError(f"There is no organization named {organization_name!r}")
    await verify_user_organization_access(current_user(), str(organization.id))
    return organization


async def _scope(organization_name: str, workspace_name: str) -> Scope:
    organization = await _organization(organization_name)
    organization_id = str(organization.id)
    workspace = await Workspace.find_one(
        Workspace.organization_id == organization_id, Workspace.name == workspace_name
    )
    if workspace is None:
        raise ToolError(
            f"There is no workspace named {workspace_name!r} in organization {organization_name!r}"
        )
    await verify_user_workspace_access(current_user(), organization_id, str(workspace.id))
    return Scope(organization_id, organization.name, workspace)


async def _card(scope: Scope, card_id: str) -> Card:
    try:
        card = await CardService.get_card_by_id(card_id)
    except HTTPException:
        card = None
    if card is None or card.workspace_id != scope.workspace_id:
        raise ToolError(f"There is no card with id {card_id!r} in this workspace")
    return card


def _collection(scope: Scope, collection_id: str):
    collection = next((c for c in scope.workspace.collections if c.id == collection_id), None)
    if collection is None:
        raise ToolError(f"There is no collection with id {collection_id!r} in this workspace")
    return collection


async def _storyline(scope: Scope, storyline_id: str) -> Storyline:
    storyline = await Storyline.get(storyline_id) if ObjectId.is_valid(storyline_id) else None
    if storyline is None or storyline.workspace_id != scope.workspace_id:
        raise ToolError(f"There is no storyline with id {storyline_id!r} in this workspace")
    return storyline


def _parse_datetime(value: str, field: str) -> datetime:
    """An ISO 8601 date-time; without a time zone, it is Paris time."""
    try:
        parsed = datetime.fromisoformat(value.strip())
    except ValueError:
        raise ToolError(f"{field} must be an ISO 8601 date-time (e.g. 2026-01-31T14:30:00), not {value!r}")
    return PARIS.localize(parsed) if parsed.tzinfo is None else parsed


def _parse_reminder(date: str, time: str) -> datetime:
    """A reminder date ("DD/MM/YYYY") and time ("21h45m", "21h45m31s", "21h45" or "21:45"), in Paris time."""
    time_match = re.fullmatch(r"(\d{1,2})\s*[h:]\s*(\d{1,2})\s*m?\s*(?::?\s*(\d{1,2})\s*s?)?", time.strip())
    try:
        day = datetime.strptime(date.strip(), "%d/%m/%Y")
        if time_match is None:
            raise ValueError
        hours, minutes, seconds = (int(group or 0) for group in time_match.groups())
        reminder = day.replace(hour=hours, minute=minutes, second=seconds)
    except ValueError:
        raise ToolError(
            f"Invalid reminder {date!r} {time!r}: date is DD/MM/YYYY and time like 21h45m or 21h45m31s"
        )
    return PARIS.localize(reminder)


def _iso(value: Optional[datetime]) -> Optional[str]:
    return convert_utc_to_paris_iso(value)


def _card_item(card: Card) -> dict:
    """The short form of a card, used in card lists."""
    return {
        "id": str(card.id),
        "title": card.title,
        "type": card.type,
        "tags": card.tags,
        "timestamp": _iso(card.timestamp),
        "collection_id": card.collection_id,
        "status": card.status if card.type == "todo" else None,
    }


def _card_details(card: CardResponse) -> dict:
    details = card.model_dump(mode="json")
    details.pop("organization_id", None)
    details.pop("workspace_id", None)
    return details


async def _update_card(scope: Scope, card_id: str, **fields: Any) -> CardResponse:
    """Updates the given fields of a card (a None value clears the field) through the REST route."""
    await _card(scope, card_id)
    return await cards_routes.api_update_card(
        scope.organization_id, scope.workspace_id, card_id, CardUpdate(**fields), current_user()
    )


async def _set_storyline_cards(scope: Scope, storyline: Storyline, card_ids: list[str]):
    return await storylines_routes.update_storyline(
        scope.organization_id,
        scope.workspace_id,
        str(storyline.id),
        StorylineUpdate(card_ids=card_ids),
        current_user(),
    )


ToolFunction = Callable[..., Awaitable[Any]]


################################################################################
# Server


def build_mcp_server(version: str = "") -> MCPServer:
    server = MCPServer(name="Storylines", version=version, instructions=INSTRUCTIONS)

    def tool(annotations: ToolAnnotations) -> Callable[[ToolFunction], ToolFunction]:
        """Registers a tool. Core's errors (HTTPException) become tool errors with their message."""

        def register(function: ToolFunction) -> ToolFunction:
            @functools.wraps(function)
            async def wrapper(*args: Any, **kwargs: Any) -> Any:
                try:
                    return await function(*args, **kwargs)
                except HTTPException as exc:
                    raise ToolError(str(exc.detail)) from exc

            server.add_tool(wrapper, annotations=annotations)
            return function

        return register

    # Profile, organizations, workspaces

    @tool(READ)
    async def get_profile() -> dict:
        """Get the profile of the current user: ID, email, organizations, and how they are authenticated (with
        an API key: its level, and for a workspace-level key the only workspace it can access)."""
        user_info = current_user()
        return {
            "id": user_info.id,
            "email": user_info.email,
            "is_admin": user_info.is_admin,
            "organization_ids": user_info.organization_ids,
            "active_organization_id": user_info.active_organization_id,
            "preferred_workspace": user_info.preferred_workspace,
            "auth_method": user_info.auth_method,
            "api_key_level": user_info.api_key_level,
            "api_key_workspace_id": user_info.api_key_workspace_id,
        }

    @tool(READ)
    async def get_organizations() -> list[dict]:
        """Get all the organizations the current user has access to."""
        organizations = await organizations_routes.api_get_user_organizations(current_user())
        return [{"id": organization.id, "name": organization.name} for organization in organizations]

    @tool(READ)
    async def get_organization_by_name(name: str) -> dict:
        """Get an organization by its name."""
        organization = await _organization(name)
        return {"id": str(organization.id), "name": organization.name}

    @tool(READ)
    async def get_workspaces(organization_name: str) -> list[dict]:
        """Get all the workspaces of the given organization that the current user has access to."""
        organization = await _organization(organization_name)
        workspaces = await workspaces_routes.api_get_organization_workspaces(
            str(organization.id), current_user()
        )
        return [{"id": workspace.id, "name": workspace.name} for workspace in workspaces]

    # Cards: create, find, read, delete

    @tool(CREATE)
    async def create_card(
        organization_name: str,
        workspace_name: str,
        title: str,
        tags: Optional[list[str]] = None,
        description: Optional[str] = None,
    ) -> dict:
        """Creates a card in the given organization's workspace."""
        scope = await _scope(organization_name, workspace_name)
        card = await cards_routes.api_create_card(
            scope.organization_id,
            scope.workspace_id,
            CardCreation(title=title, tags=tags, description=description),
            current_user(),
        )
        return {"card_id": card.id, "title": card.title}

    @tool(CREATE)
    async def create_card_collection(
        organization_name: str,
        workspace_name: str,
        title: str,
        collection_id: str,
        tags: Optional[list[str]] = None,
        description: Optional[str] = None,
    ) -> dict:
        """Creates a card in a collection of the given organization's workspace, the collection found by its
        ID (see get_collection_ids_by_name)."""
        scope = await _scope(organization_name, workspace_name)
        collection = _collection(scope, collection_id)
        card = await cards_routes.api_create_card(
            scope.organization_id,
            scope.workspace_id,
            CardCreation(title=title, tags=tags, description=description, collection_id=collection.id),
            current_user(),
        )
        return {"card_id": card.id, "title": card.title, "collection_id": collection.id}

    @tool(READ)
    async def get_card_ids_by_title(organization_name: str, workspace_name: str, title: str) -> list[dict]:
        """Get the IDs of all cards with the given title. Use it to get the card_id needed by the other card
        tools. Several cards can share the same title, use tags/timestamp to pick the right one. An empty
        list means there is no card with this title, tell it to the user."""
        scope = await _scope(organization_name, workspace_name)
        cards = await Card.find(Card.workspace_id == scope.workspace_id, Card.title == title).to_list()
        return [
            {"id": str(card.id), "title": card.title, "tags": card.tags, "timestamp": _iso(card.timestamp)}
            for card in cards
        ]

    @tool(READ)
    async def get_card(organization_name: str, workspace_name: str, card_id: str) -> dict:
        """Get all the details of a card, found by its ID: title, description, type, tags, timestamp,
        collection, content, reminder, priority, status, deadline, source..."""
        scope = await _scope(organization_name, workspace_name)
        await _card(scope, card_id)
        return _card_details(await cards_routes.api_get_card_by_id(card_id, current_user()))

    @tool(READ)
    async def get_cards(
        organization_name: str,
        workspace_name: str,
        text: Optional[str] = None,
        tags: Optional[list[str]] = None,
        collection_id: Optional[str] = None,
        start: Optional[str] = None,
        end: Optional[str] = None,
        limit: Annotated[int, Field(ge=1, le=1000)] = 100,
    ) -> dict:
        """Get the cards of the given workspace, most recent first, optionally filtered:
        - text: contained in the title or the description (case-insensitive)
        - tags: cards having all these tags
        - collection_id: cards in this collection (see get_collection_ids_by_name)
        - start / end: card timestamp from / until these ISO 8601 date-times
        - limit: maximum number of cards returned.
        `total` is the number of matching cards, which can be more than the cards returned."""
        scope = await _scope(organization_name, workspace_name)
        start_date = _parse_datetime(start, "start") if start else None
        end_date = _parse_datetime(end, "end") if end else None
        needle = text.casefold() if text else None

        def matches(card: Card) -> bool:
            timestamp = convert_utc_to_paris(card.timestamp)
            return (
                (needle is None or needle in f"{card.title}\n{card.description or ''}".casefold())
                and (not tags or set(tags) <= set(card.tags))
                and (collection_id is None or card.collection_id == collection_id)
                and (start_date is None or timestamp >= start_date)
                and (end_date is None or timestamp <= end_date)
            )

        cards = await CardService.get_cards_by_workspace(scope.workspace_id, scope.organization_id)
        matching = sorted(
            (card for card in cards if matches(card)), key=lambda card: card.timestamp, reverse=True
        )
        return {
            "total": len(matching),
            "returned": min(len(matching), limit),
            "cards": [_card_item(card) for card in matching[:limit]],
        }

    @tool(READ)
    async def get_deleted_cards(organization_name: str, workspace_name: str) -> list[dict]:
        """Get all the deleted cards of the given workspace."""
        scope = await _scope(organization_name, workspace_name)
        return [
            {
                "id": str(card.id),
                "title": card.title,
                "type": card.type,
                "tags": card.tags,
                "deleted_at": _iso(card.deleted_at),
                "deleted_by": card.deleted_by,
            }
            for card in scope.workspace.deleted_cards
        ]

    @tool(DESTRUCTIVE)
    async def delete_card(organization_name: str, workspace_name: str, card_id: str) -> dict:
        """Deletes a card, found by its ID. It goes to the workspace's deleted cards, from where it can be
        restored in the application."""
        scope = await _scope(organization_name, workspace_name)
        card = await _card(scope, card_id)
        await cards_routes.api_delete_card(scope.organization_id, scope.workspace_id, card_id, current_user())
        return {"card_id": card_id, "title": card.title, "deleted": True}

    # Cards: one field each

    @tool(UPDATE)
    async def set_card_title(organization_name: str, workspace_name: str, card_id: str, title: str) -> dict:
        """Sets the title of a card, found by its ID."""
        card = await _update_card(await _scope(organization_name, workspace_name), card_id, title=title)
        return {"card_id": card.id, "title": card.title}

    @tool(UPDATE)
    async def set_card_description(
        organization_name: str, workspace_name: str, card_id: str, description: Optional[str]
    ) -> dict:
        """Sets the description of a card, found by its ID. null removes the description."""
        scope = await _scope(organization_name, workspace_name)
        card = await _update_card(scope, card_id, description=description or None)
        return {"card_id": card.id, "title": card.title, "description": card.description}

    @tool(UPDATE)
    async def add_card_type(
        organization_name: str, workspace_name: str, card_id: str, type_: CardType
    ) -> dict:
        """Sets the type of a card, found by its ID: "info" or "todo". Only todo cards have a status and a
        deadline; setting "info" removes them."""
        card = await _update_card(await _scope(organization_name, workspace_name), card_id, type=type_)
        return {"card_id": card.id, "title": card.title, "type": card.type}

    @tool(UPDATE)
    async def set_card_collection(
        organization_name: str, workspace_name: str, card_id: str, collection_id: str
    ) -> dict:
        """Moves a card, found by its ID, into a collection, found by its ID (see
        get_collection_ids_by_name)."""
        scope = await _scope(organization_name, workspace_name)
        collection = _collection(scope, collection_id)
        card = await _update_card(scope, card_id, collection_id=collection.id)
        return {"card_id": card.id, "title": card.title, "collection_id": card.collection_id}

    @tool(UPDATE)
    async def set_card_tags(
        organization_name: str, workspace_name: str, card_id: str, tags: list[str]
    ) -> dict:
        """Sets the tags of a card, found by its ID, replacing its current tags."""
        card = await _update_card(await _scope(organization_name, workspace_name), card_id, tags=tags)
        return {"card_id": card.id, "title": card.title, "tags": card.tags}

    @tool(UPDATE)
    async def add_card_tags(
        organization_name: str, workspace_name: str, card_id: str, tags: list[str]
    ) -> dict:
        """Adds tags to a card, found by its ID, keeping its current tags."""
        scope = await _scope(organization_name, workspace_name)
        current = await _card(scope, card_id)
        card = await _update_card(scope, card_id, tags=list(dict.fromkeys([*current.tags, *tags])))
        return {"card_id": card.id, "title": card.title, "tags": card.tags}

    @tool(UPDATE)
    async def set_card_timestamp(
        organization_name: str, workspace_name: str, card_id: str, timestamp: str
    ) -> dict:
        """Sets the timestamp of a card, found by its ID. timestamp is an ISO 8601 date-time (Paris time when
        it has no time zone)."""
        scope = await _scope(organization_name, workspace_name)
        card = await _update_card(scope, card_id, timestamp=_parse_datetime(timestamp, "timestamp"))
        return {"card_id": card.id, "title": card.title, "timestamp": card.timestamp}

    @tool(DESTRUCTIVE)
    async def set_card_content(
        organization_name: str, workspace_name: str, card_id: str, content: dict[str, Any]
    ) -> dict:
        """Sets the content of a card, found by its ID: free-form key/value data, replaced as a whole (keys
        used by the application or its integrations are lost if left out)."""
        card = await _update_card(await _scope(organization_name, workspace_name), card_id, content=content)
        return {"card_id": card.id, "title": card.title, "content": card.content}

    @tool(UPDATE)
    async def add_card_reminder(
        organization_name: str, workspace_name: str, card_id: str, date: str, time: str
    ) -> dict:
        """Sets a reminder on a card, found by its ID, replacing any previous one. Paris time:
        - date: day/month/year, e.g. "01/01/2001"
        - time: e.g. "21h45m" or "21h45m31s"."""
        scope = await _scope(organization_name, workspace_name)
        card = await _update_card(scope, card_id, reminder_date=_parse_reminder(date, time))
        return {"card_id": card.id, "title": card.title, "reminder_date": card.reminder_date}

    @tool(DESTRUCTIVE)
    async def delete_card_reminder(organization_name: str, workspace_name: str, card_id: str) -> dict:
        """Removes the reminder of a card, found by its ID."""
        card = await _update_card(
            await _scope(organization_name, workspace_name), card_id, reminder_date=None
        )
        return {"card_id": card.id, "title": card.title}

    @tool(UPDATE)
    async def set_card_reminder_acknowledged(
        organization_name: str, workspace_name: str, card_id: str, acknowledged: bool
    ) -> dict:
        """Sets whether the reminder of a card, found by its ID, has been acknowledged."""
        scope = await _scope(organization_name, workspace_name)
        card = await _update_card(scope, card_id, reminder_acknowledged=acknowledged)
        return {"card_id": card.id, "title": card.title, "reminder_acknowledged": card.reminder_acknowledged}

    @tool(UPDATE)
    async def set_card_high_priority(
        organization_name: str, workspace_name: str, card_id: str, high_priority: bool
    ) -> dict:
        """Sets whether a card, found by its ID, is high priority."""
        scope = await _scope(organization_name, workspace_name)
        card = await _update_card(scope, card_id, high_priority=high_priority)
        return {"card_id": card.id, "title": card.title, "high_priority": card.high_priority}

    @tool(UPDATE)
    async def set_card_unread(
        organization_name: str, workspace_name: str, card_id: str, is_unread: bool
    ) -> dict:
        """Sets whether a card, found by its ID, is unread. Changing any other field of a card marks it as
        read."""
        card = await _update_card(
            await _scope(organization_name, workspace_name), card_id, is_unread=is_unread
        )
        return {"card_id": card.id, "title": card.title, "is_unread": card.is_unread}

    @tool(UPDATE)
    async def set_card_sticky(
        organization_name: str, workspace_name: str, card_id: str, is_sticky: bool
    ) -> dict:
        """Sets whether a card, found by its ID, is sticky (pinned)."""
        card = await _update_card(
            await _scope(organization_name, workspace_name), card_id, is_sticky=is_sticky
        )
        return {"card_id": card.id, "title": card.title, "is_sticky": card.is_sticky}

    @tool(UPDATE)
    async def set_card_position(
        organization_name: str, workspace_name: str, card_id: str, position: int
    ) -> dict:
        """Sets the position of a card, found by its ID, in its collection (0 is the first)."""
        card = await _update_card(await _scope(organization_name, workspace_name), card_id, position=position)
        return {"card_id": card.id, "title": card.title, "position": card.position}

    @tool(UPDATE)
    async def set_card_source(
        organization_name: str,
        workspace_name: str,
        card_id: str,
        source_type: SourceType,
        metadata: Optional[dict[str, Any]] = None,
    ) -> dict:
        """Sets the source of a card, found by its ID: "data", "manual", "mockup" or "smart_pen", with
        optional metadata."""
        scope = await _scope(organization_name, workspace_name)
        source = CardSource(type=source_type, metadata=metadata or {})
        card = await _update_card(scope, card_id, source=source)
        return {"card_id": card.id, "title": card.title, "source_type": card.source.type}

    @tool(UPDATE)
    async def set_card_status(
        organization_name: str, workspace_name: str, card_id: str, status: CardStatus
    ) -> dict:
        """Sets the status of a todo card, found by its ID: "done", "expired" or "ongoing"."""
        card = await _update_card(await _scope(organization_name, workspace_name), card_id, status=status)
        return {"card_id": card.id, "title": card.title, "status": card.status}

    @tool(UPDATE)
    async def set_card_deadline(
        organization_name: str, workspace_name: str, card_id: str, deadline: str
    ) -> dict:
        """Sets the deadline of a todo card, found by its ID. deadline is an ISO 8601 date-time (Paris time
        when it has no time zone)."""
        scope = await _scope(organization_name, workspace_name)
        card = await _update_card(scope, card_id, deadline=_parse_datetime(deadline, "deadline"))
        return {"card_id": card.id, "title": card.title, "deadline": card.deadline}

    # Collections

    @tool(READ)
    async def get_collections(organization_name: str, workspace_name: str) -> list[dict]:
        """Get the collections of the given workspace. Dynamic collections show the cards matching their
        filters: cards can't be moved into them."""
        scope = await _scope(organization_name, workspace_name)
        return [{"id": c.id, "name": c.name, "is_dynamic": c.is_dynamic} for c in scope.workspace.collections]

    @tool(READ)
    async def get_collection_ids_by_name(
        organization_name: str, workspace_name: str, name: str
    ) -> list[dict]:
        """Get the IDs of all collections with the given name. Use it to get the collection_id needed by the
        other tools. An empty list means there is no collection with this name, tell it to the user."""
        scope = await _scope(organization_name, workspace_name)
        return [{"id": c.id, "name": c.name} for c in scope.workspace.collections if c.name == name]

    @tool(CREATE)
    async def create_collection(
        organization_name: str,
        workspace_name: str,
        name: str,
        is_dynamic: bool = False,
        filters: Optional[dict[str, Any]] = None,
    ) -> dict:
        """Creates a collection in the given workspace."""
        scope = await _scope(organization_name, workspace_name)
        collection = await workspaces_routes.api_create_workspace_collection(
            scope.organization_id,
            scope.workspace_id,
            CollectionCreation(name=name, is_dynamic=is_dynamic, filters=filters),
            current_user(),
        )
        return {"collection_id": collection.id, "name": collection.name}

    @tool(UPDATE)
    async def update_collection(
        organization_name: str,
        workspace_name: str,
        collection_id: str,
        name: str,
        filters: Optional[dict[str, Any]] = None,
    ) -> dict:
        """Updates a collection of the given workspace, found by its ID: its name, and the filters of a
        dynamic collection (left unchanged when not given)."""
        scope = await _scope(organization_name, workspace_name)
        _collection(scope, collection_id)
        collection = await workspaces_routes.api_update_workspace_collection(
            scope.organization_id,
            scope.workspace_id,
            collection_id,
            CollectionUpdate(name=name, filters=filters),
            current_user(),
        )
        return {"collection_id": collection.id, "name": collection.name}

    @tool(DESTRUCTIVE)
    async def delete_collection(organization_name: str, workspace_name: str, collection_id: str) -> dict:
        """Deletes a collection of the given workspace, found by its ID. Its cards are kept, outside any
        collection."""
        scope = await _scope(organization_name, workspace_name)
        collection = _collection(scope, collection_id)
        await workspaces_routes.api_delete_workspace_collection(
            scope.organization_id, scope.workspace_id, collection_id, current_user()
        )
        return {"collection_id": collection.id, "name": collection.name, "deleted": True}

    # Storylines

    @tool(READ)
    async def get_storyline_ids_by_name(organization_name: str, workspace_name: str, name: str) -> list[dict]:
        """Get the IDs of all storylines with the given name. Use it to get the storyline_id needed by the
        other storyline tools. An empty list means there is no storyline with this name, tell it to the
        user."""
        scope = await _scope(organization_name, workspace_name)
        storylines = await Storyline.find(
            Storyline.workspace_id == scope.workspace_id, Storyline.name == name
        ).to_list()
        return [{"id": str(storyline.id), "name": storyline.name} for storyline in storylines]

    @tool(READ)
    async def get_storyline_count(organization_name: str, workspace_name: str) -> dict:
        """Get the number of storylines in the given workspace, along with their IDs, names and whether they
        are closed."""
        scope = await _scope(organization_name, workspace_name)
        storylines = await Storyline.find(Storyline.workspace_id == scope.workspace_id).to_list()
        return {
            "count": len(storylines),
            "storylines": [{"id": str(s.id), "name": s.name, "closed": s.closed} for s in storylines],
        }

    @tool(READ)
    async def get_storyline_summary(organization_name: str, workspace_name: str, storyline_id: str) -> dict:
        """Get a summary of a storyline, found by its ID: its cards, in the storyline's order, with their ID,
        title and description."""
        scope = await _scope(organization_name, workspace_name)
        storyline = await _storyline(scope, storyline_id)
        cards = {
            str(card.id): card
            for card in await Card.find(Card.workspace_id == scope.workspace_id).to_list()
            if str(card.id) in storyline.card_ids
        }
        return {
            "storyline": storyline.name,
            "closed": storyline.closed,
            "cards": [
                {"id": card_id, "title": cards[card_id].title, "description": cards[card_id].description}
                for card_id in storyline.card_ids
                if card_id in cards
            ],
        }

    @tool(CREATE)
    async def create_storyline(
        organization_name: str,
        workspace_name: str,
        name: str,
        color_index: Annotated[Optional[int], Field(ge=0, le=7)] = None,
    ) -> dict:
        """Creates a storyline in the given workspace. color_index (0 to 7) must not be used by another
        storyline of the workspace; leave it out to get the first free color. A workspace has a maximum
        number of open storylines."""
        scope = await _scope(organization_name, workspace_name)
        storyline = await storylines_routes.create_storyline(
            scope.organization_id,
            scope.workspace_id,
            StorylineCreation(name=name, color_index=color_index),
            current_user(),
        )
        return {"id": storyline.id, "name": storyline.name}

    @tool(UPDATE)
    async def update_storyline(
        organization_name: str,
        workspace_name: str,
        storyline_id: str,
        name: Optional[str] = None,
        closed: Optional[bool] = None,
    ) -> dict:
        """Updates a storyline, found by its ID: renames it, closes it (closed=true) or reopens it
        (closed=false). Fields left out are unchanged."""
        scope = await _scope(organization_name, workspace_name)
        await _storyline(scope, storyline_id)
        storyline = await storylines_routes.update_storyline(
            scope.organization_id,
            scope.workspace_id,
            storyline_id,
            StorylineUpdate(name=name, closed=closed),
            current_user(),
        )
        return {"id": storyline.id, "name": storyline.name, "closed": storyline.closed}

    @tool(DESTRUCTIVE)
    async def delete_storyline(organization_name: str, workspace_name: str, storyline_id: str) -> dict:
        """Deletes a storyline, found by its ID. Its cards are kept."""
        scope = await _scope(organization_name, workspace_name)
        storyline = await _storyline(scope, storyline_id)
        await storylines_routes.delete_storyline(
            scope.organization_id, scope.workspace_id, storyline_id, current_user()
        )
        return {"id": storyline_id, "name": storyline.name, "deleted": True}

    @tool(UPDATE)
    async def add_card_to_storyline(
        organization_name: str, workspace_name: str, card_id: str, storyline_id: str
    ) -> dict:
        """Adds a card, found by its ID, at the end of a storyline, found by its ID."""
        scope = await _scope(organization_name, workspace_name)
        card = await _card(scope, card_id)
        storyline = await _storyline(scope, storyline_id)
        if card_id not in storyline.card_ids:
            await _set_storyline_cards(scope, storyline, [*storyline.card_ids, card_id])
        return {"card_id": card_id, "title": card.title, "storyline": storyline.name}

    @tool(DESTRUCTIVE)
    async def remove_card_from_storyline(
        organization_name: str, workspace_name: str, card_id: str, storyline_id: str
    ) -> dict:
        """Removes a card, found by its ID, from a storyline, found by its ID. The card itself is kept."""
        scope = await _scope(organization_name, workspace_name)
        storyline = await _storyline(scope, storyline_id)
        if card_id not in storyline.card_ids:
            raise ToolError(f"The card {card_id!r} is not in the storyline {storyline.name!r}")
        await _set_storyline_cards(scope, storyline, [cid for cid in storyline.card_ids if cid != card_id])
        return {"card_id": card_id, "storyline": storyline.name, "removed": True}

    return server
