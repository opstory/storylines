"""
Tests for the MCP server (storylines.mcp): authentication at the HTTP level, the tool list and annotations,
and the tools themselves, called over HTTP (JSON-RPC) against an in-memory MongoDB (mongomock-motor).
"""

import asyncio
import json
from datetime import datetime

import pytest
from fastapi.testclient import TestClient
from starlette.applications import Starlette
from starlette.requests import Request
from starlette.routing import Route

from storylines.mcp import build_mcp_endpoint
from storylines.mcp.endpoint import authenticate
from storylines.mcp.tools import PARIS, _parse_datetime, _parse_reminder
from storylines.mcp.tools import ToolError
from storylines.models.attachment import Attachment
from storylines.models.audit_log import AuditLog
from storylines.models.card import Card
from storylines.models.completed_passing import CompletedPassing
from storylines.models.organization import Organization
from storylines.models.page import Page
from storylines.models.storyline import Storyline
from storylines.models.user import User
from storylines.models.workspace import Workspace
from storylines.utils.api_keys import ApiKeyCreation, create_api_key_async
from storylines.utils import config as config_module
from storylines.utils import dual_auth
from storylines.utils.config import Config
from storylines.utils.server import build_server
from storylines.utils.websocket_manager import websocket_manager

MCP_HEADERS = {"Accept": "application/json, text/event-stream", "Content-Type": "application/json"}


def run(awaitable):
    async def wait():
        return await awaitable

    return asyncio.run(wait())


################################################################################
# Fixtures


@pytest.fixture
def auth_enabled(monkeypatch, tmp_path):
    monkeypatch.setattr(config_module, "config", Config(str(tmp_path / "missing.ini")))
    monkeypatch.setattr(dual_auth, "is_auth_enabled", lambda: True)


@pytest.fixture
def db(auth_enabled):
    """In-memory MongoDB with an organization "Org" (workspaces "Main" and "Other"), an organization
    "Elsewhere" (workspace "Far"), and a user of "Org" with an organization-level API key and a
    workspace-level one (Main)."""
    mongomock_motor = pytest.importorskip("mongomock_motor")
    from beanie import init_beanie

    client = mongomock_motor.AsyncMongoMockClient()

    async def seed():
        await init_beanie(
            database=client["storylines_test"],
            document_models=[
                Card,
                Organization,
                Workspace,
                User,
                Storyline,
                Attachment,
                AuditLog,
                CompletedPassing,
                Page,
            ],
        )
        Workspace.model_rebuild()
        org = await Organization(name="Org").insert()
        elsewhere = await Organization(name="Elsewhere").insert()
        main = await Workspace(name="Main", organization_id=str(org.id)).insert()
        other = await Workspace(name="Other", organization_id=str(org.id)).insert()
        await Workspace(name="Far", organization_id=str(elsewhere.id)).insert()
        await User(
            user_id="user1", organization_ids=[str(org.id)], active_organization_id=str(org.id)
        ).insert()
        org_key = await create_api_key_async(
            ApiKeyCreation(title="Claude", level="organization", organization_id=str(org.id)), "user1"
        )
        workspace_key = await create_api_key_async(
            ApiKeyCreation(
                title="Main only", level="workspace", organization_id=str(org.id), workspace_id=str(main.id)
            ),
            "user1",
        )
        return {
            "org": str(org.id),
            "main": str(main.id),
            "other": str(other.id),
            "key": org_key,
            "workspace_key": workspace_key,
        }

    return run(seed())


@pytest.fixture
def client(db):
    endpoint = build_mcp_endpoint(version="test")
    app = Starlette(
        routes=[Route("/api/mcp", endpoint=endpoint, methods=["GET", "POST", "DELETE"])],
        lifespan=lambda app: endpoint.lifespan(),
    )
    with TestClient(app) as test_client:
        yield test_client


def rpc(client, method, params=None, headers=None):
    response = client.post(
        "/api/mcp",
        json={"jsonrpc": "2.0", "id": 1, "method": method, "params": params or {}},
        headers={**MCP_HEADERS, **(headers or {})},
    )
    return response


def call(client, db, tool, /, key=None, **arguments):
    """Calls a tool with the organization key; returns (is_error, result)."""
    response = rpc(
        client, "tools/call", {"name": tool, "arguments": arguments}, headers={"X-API-Key": key or db["key"]}
    )
    assert response.status_code == 200, response.text
    result = response.json()["result"]
    if result.get("isError"):
        return True, result["content"][0]["text"]
    structured = result.get("structuredContent")
    if structured is not None:
        return False, structured.get("result", structured) if set(structured) == {"result"} else structured
    return False, json.loads(result["content"][0]["text"])


def ok(client, db, tool, /, **arguments):
    is_error, result = call(client, db, tool, **arguments)
    assert not is_error, result
    return result


def where(**extra):
    return {"organization_name": "Org", "workspace_name": "Main", **extra}


################################################################################
# Authentication


def test_requests_without_credentials_are_refused_at_the_http_level(client):
    response = rpc(client, "tools/list")
    assert response.status_code == 401


def test_an_invalid_api_key_is_refused_at_the_http_level(client):
    # 403, like the REST API
    response = rpc(client, "tools/list", headers={"X-API-Key": "sk_not-a-key"})
    assert response.status_code == 403
    response = rpc(client, "tools/list", headers={"Authorization": "Bearer sk_not-a-key"})
    assert response.status_code == 403


@pytest.mark.parametrize("header", ["X-API-Key", "Authorization"])
def test_api_key_is_accepted_as_x_api_key_or_bearer(client, db, header):
    value = db["key"] if header == "X-API-Key" else f"Bearer {db['key']}"
    response = rpc(client, "tools/call", {"name": "get_profile", "arguments": {}}, headers={header: value})
    assert response.status_code == 200
    profile = json.loads(response.json()["result"]["content"][0]["text"])
    assert profile["id"] == "user1"
    assert profile["auth_method"] == "api_key"
    assert profile["api_key_level"] == "organization"


def test_a_non_api_key_bearer_token_goes_to_keycloak(monkeypatch):
    seen = {}

    async def fake_verify_dual_auth(credentials=None, api_key=None):
        seen.update(credentials=credentials, api_key=api_key)
        return "user"

    monkeypatch.setattr("storylines.mcp.endpoint.verify_dual_auth", fake_verify_dual_auth)
    scope = {"type": "http", "headers": [(b"authorization", b"Bearer eyJhbGciOi.jwt")]}
    run(authenticate(Request(scope)))
    assert seen["api_key"] is None
    assert seen["credentials"].credentials == "eyJhbGciOi.jwt"


@pytest.mark.parametrize("prefix, path", [("/api", "/api/mcp"), ("", "/mcp")])
def test_build_server_serves_the_mcp_endpoint_under_its_prefix(auth_enabled, prefix, path):
    test_client = TestClient(build_server(prefix=prefix))
    response = test_client.post(
        path, json={"jsonrpc": "2.0", "id": 1, "method": "tools/list"}, headers=MCP_HEADERS
    )
    assert response.status_code == 401


################################################################################
# Tool list


def test_tools_are_listed_with_their_annotations(client, db):
    response = rpc(client, "tools/list", headers={"X-API-Key": db["key"]})
    tools = {tool["name"]: tool for tool in response.json()["result"]["tools"]}

    assert len(tools) == 42
    assert "get_temp" not in tools
    assert not [name for name in tools if name.endswith("_mcp")]
    assert {"get_card", "set_card_description", "remove_card_from_storyline"} <= set(tools)
    assert tools["get_cards"]["annotations"]["readOnlyHint"] is True
    assert tools["delete_card"]["annotations"]["destructiveHint"] is True
    assert tools["create_card"]["annotations"]["destructiveHint"] is False
    assert "description" in tools["create_card"]["inputSchema"]["properties"]


################################################################################
# Tools


def test_organizations_and_workspaces(client, db):
    assert ok(client, db, "get_organizations") == [{"id": db["org"], "name": "Org"}]
    assert ok(client, db, "get_organization_by_name", name="Org") == {"id": db["org"], "name": "Org"}
    assert {w["name"] for w in ok(client, db, "get_workspaces", organization_name="Org")} == {"Main", "Other"}


def test_an_organization_without_access_is_a_tool_error(client, db):
    is_error, message = call(client, db, "get_workspaces", organization_name="Elsewhere")
    assert is_error
    assert "Unauthorized access to this organization" in message

    is_error, message = call(client, db, "get_workspaces", organization_name="Nowhere")
    assert is_error
    assert "no organization named 'Nowhere'" in message


def test_a_workspace_key_only_reaches_its_workspace(client, db):
    assert ok(client, db, "get_workspaces", key=db["workspace_key"], organization_name="Org") == [
        {"id": db["main"], "name": "Main"}
    ]
    is_error, message = call(
        client, db, "get_cards", key=db["workspace_key"], organization_name="Org", workspace_name="Other"
    )
    assert is_error
    assert "not authorized for this workspace" in message


def test_create_card_with_a_description_and_read_it_back(client, db, monkeypatch):
    events = []

    async def record(card, organization_id):
        events.append(card.title)

    monkeypatch.setattr(websocket_manager, "send_new_card_event", record)

    created = ok(
        client, db, "create_card", **where(title="Breaker opened", tags=["grid"], description="Line 4")
    )
    card = ok(client, db, "get_card", **where(card_id=created["card_id"]))

    assert card["title"] == "Breaker opened"
    assert card["description"] == "Line 4"
    assert card["tags"] == ["grid"]
    # Created with an API key, like on the REST API
    assert card["source"] == {"type": "data", "metadata": {"api_key_title": "Claude"}}
    assert events == ["Breaker opened"]


def test_an_unknown_card_is_a_tool_error(client, db):
    is_error, message = call(client, db, "set_card_title", **where(card_id="nope", title="x"))
    assert is_error
    assert message.endswith("There is no card with id 'nope' in this workspace")


def test_a_card_of_another_workspace_is_not_found(client, db):
    created = ok(
        client, db, "create_card", organization_name="Org", workspace_name="Other", title="Elsewhere"
    )
    is_error, _ = call(client, db, "get_card", **where(card_id=created["card_id"]))
    assert is_error


def test_card_field_tools(client, db):
    card_id = ok(client, db, "create_card", **where(title="Task", tags=["a"]))["card_id"]

    ok(client, db, "set_card_title", **where(card_id=card_id, title="Renamed"))
    ok(client, db, "set_card_description", **where(card_id=card_id, description="Some text"))
    ok(client, db, "add_card_tags", **where(card_id=card_id, tags=["b", "a"]))
    ok(client, db, "add_card_type", **where(card_id=card_id, type_="todo"))
    ok(client, db, "set_card_status", **where(card_id=card_id, status="done"))
    ok(client, db, "set_card_deadline", **where(card_id=card_id, deadline="2026-03-01T18:00:00"))
    ok(client, db, "set_card_high_priority", **where(card_id=card_id, high_priority=True))
    ok(client, db, "set_card_sticky", **where(card_id=card_id, is_sticky=True))
    ok(client, db, "set_card_content", **where(card_id=card_id, content={"k": 1}))
    ok(client, db, "set_card_source", **where(card_id=card_id, source_type="mockup"))
    card = ok(client, db, "get_card", **where(card_id=card_id))

    assert card["title"] == "Renamed"
    assert card["description"] == "Some text"
    assert card["tags"] == ["a", "b"]
    assert (card["type"], card["status"]) == ("todo", "done")
    assert card["deadline"].startswith("2026-03-01T18:00:00")
    assert card["high_priority"] and card["is_sticky"]
    assert card["content"] == {"k": 1}
    assert card["source"]["type"] == "mockup"

    ok(client, db, "set_card_description", **where(card_id=card_id, description=None))
    assert ok(client, db, "get_card", **where(card_id=card_id))["description"] is None


def test_an_invalid_enum_value_is_a_tool_error(client, db):
    card_id = ok(client, db, "create_card", **where(title="Task"))["card_id"]
    is_error, _ = call(client, db, "set_card_status", **where(card_id=card_id, status="finished"))
    assert is_error


def test_reminders(client, db):
    card_id = ok(client, db, "create_card", **where(title="Call"))["card_id"]

    ok(client, db, "add_card_reminder", **where(card_id=card_id, date="31/01/2026", time="21h45m"))
    assert ok(client, db, "get_card", **where(card_id=card_id))["reminder_date"].startswith(
        "2026-01-31T21:45:00"
    )

    ok(client, db, "set_card_reminder_acknowledged", **where(card_id=card_id, acknowledged=True))
    assert ok(client, db, "get_card", **where(card_id=card_id))["reminder_acknowledged"] is True

    ok(client, db, "delete_card_reminder", **where(card_id=card_id))
    assert ok(client, db, "get_card", **where(card_id=card_id))["reminder_date"] is None

    is_error, message = call(
        client, db, "add_card_reminder", **where(card_id=card_id, date="2026-01-31", time="9")
    )
    assert is_error
    assert "DD/MM/YYYY" in message


def test_get_cards_filters_sorts_and_limits(client, db):
    collection_id = ok(client, db, "create_collection", **where(name="Incidents"))["collection_id"]
    old = ok(client, db, "create_card", **where(title="Old storm", tags=["weather"]))["card_id"]
    ok(client, db, "set_card_timestamp", **where(card_id=old, timestamp="2025-01-01T10:00:00"))
    ok(
        client,
        db,
        "create_card_collection",
        **where(
            title="Fire", collection_id=collection_id, description="Storm damage", tags=["weather", "fire"]
        ),
    )
    ok(client, db, "create_card", **where(title="Lunch"))

    def titles(**filters):
        return [card["title"] for card in ok(client, db, "get_cards", **where(**filters))["cards"]]

    assert titles() == ["Lunch", "Fire", "Old storm"]
    assert titles(text="STORM") == ["Fire", "Old storm"]
    assert titles(tags=["weather", "fire"]) == ["Fire"]
    assert titles(collection_id=collection_id) == ["Fire"]
    assert titles(end="2025-12-31") == ["Old storm"]
    assert titles(start="2026-01-01T00:00:00+01:00") == ["Lunch", "Fire"]

    limited = ok(client, db, "get_cards", **where(limit=1))
    assert (limited["total"], limited["returned"], len(limited["cards"])) == (3, 1, 1)


def test_cards_by_title_delete_and_deleted_cards(client, db):
    card_id = ok(client, db, "create_card", **where(title="Twice"))["card_id"]
    ok(client, db, "create_card", **where(title="Twice"))
    assert len(ok(client, db, "get_card_ids_by_title", **where(title="Twice"))) == 2

    assert ok(client, db, "delete_card", **where(card_id=card_id))["deleted"] is True
    assert len(ok(client, db, "get_card_ids_by_title", **where(title="Twice"))) == 1
    deleted = ok(client, db, "get_deleted_cards", **where())
    assert [(card["id"], card["deleted_by"]) for card in deleted] == [(card_id, "user1")]


def test_collections(client, db):
    collection_id = ok(client, db, "create_collection", **where(name="Watch"))["collection_id"]
    assert ok(client, db, "get_collection_ids_by_name", **where(name="Watch")) == [
        {"id": collection_id, "name": "Watch"}
    ]
    card_id = ok(client, db, "create_card", **where(title="Card"))["card_id"]
    ok(client, db, "set_card_collection", **where(card_id=card_id, collection_id=collection_id))
    assert ok(client, db, "get_card", **where(card_id=card_id))["collection_id"] == collection_id

    ok(client, db, "update_collection", **where(collection_id=collection_id, name="Watch list"))
    names = [c["name"] for c in ok(client, db, "get_collections", **where())]
    assert "Watch list" in names

    ok(client, db, "delete_collection", **where(collection_id=collection_id))
    assert ok(client, db, "get_collection_ids_by_name", **where(name="Watch list")) == []
    assert ok(client, db, "get_card", **where(card_id=card_id))["collection_id"] is None

    is_error, _ = call(client, db, "set_card_collection", **where(card_id=card_id, collection_id="gone"))
    assert is_error


def test_storylines(client, db):
    first = ok(client, db, "create_card", **where(title="First", description="One"))["card_id"]
    second = ok(client, db, "create_card", **where(title="Second"))["card_id"]
    storyline_id = ok(client, db, "create_storyline", **where(name="Outage"))["id"]
    assert ok(client, db, "get_storyline_ids_by_name", **where(name="Outage")) == [
        {"id": storyline_id, "name": "Outage"}
    ]

    ok(client, db, "add_card_to_storyline", **where(card_id=second, storyline_id=storyline_id))
    ok(client, db, "add_card_to_storyline", **where(card_id=first, storyline_id=storyline_id))
    ok(client, db, "add_card_to_storyline", **where(card_id=first, storyline_id=storyline_id))
    summary = ok(client, db, "get_storyline_summary", **where(storyline_id=storyline_id))
    assert summary["storyline"] == "Outage"
    assert [(c["title"], c["description"]) for c in summary["cards"]] == [("Second", None), ("First", "One")]

    ok(client, db, "remove_card_from_storyline", **where(card_id=second, storyline_id=storyline_id))
    summary = ok(client, db, "get_storyline_summary", **where(storyline_id=storyline_id))
    assert [c["id"] for c in summary["cards"]] == [first]
    is_error, _ = call(
        client, db, "remove_card_from_storyline", **where(card_id=second, storyline_id=storyline_id)
    )
    assert is_error

    updated = ok(
        client, db, "update_storyline", **where(storyline_id=storyline_id, name="Big outage", closed=True)
    )
    assert (updated["name"], updated["closed"]) == ("Big outage", True)
    assert ok(client, db, "get_storyline_count", **where())["count"] == 1

    ok(client, db, "delete_storyline", **where(storyline_id=storyline_id))
    assert ok(client, db, "get_storyline_count", **where())["count"] == 0


def test_core_errors_are_tool_errors_with_their_message(client, db):
    ok(client, db, "create_storyline", **where(name="Twin"))
    is_error, message = call(client, db, "create_storyline", **where(name="Twin"))
    assert is_error
    assert message.endswith(": Storyline with name 'Twin' already exists in this workspace")


################################################################################
# Date parsing


def test_datetimes_without_a_time_zone_are_paris_time():
    parsed = _parse_datetime("2026-07-01T12:00:00", "timestamp")
    assert parsed == PARIS.localize(datetime(2026, 7, 1, 12))
    assert _parse_datetime("2026-07-01T12:00:00+00:00", "timestamp").utcoffset().total_seconds() == 0
    with pytest.raises(ToolError):
        _parse_datetime("tomorrow", "timestamp")


@pytest.mark.parametrize(
    "time, expected",
    [("21h45m", (21, 45, 0)), ("21h45m31s", (21, 45, 31)), ("21h45", (21, 45, 0)), ("9:05", (9, 5, 0))],
)
def test_reminder_times(time, expected):
    reminder = _parse_reminder("01/02/2026", time)
    assert (reminder.day, reminder.month, reminder.year) == (1, 2, 2026)
    assert (reminder.hour, reminder.minute, reminder.second) == expected
    assert reminder.tzinfo is not None
