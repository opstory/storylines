# Tests for the card listeners extension point (storylines.card_events)
import asyncio

import pytest
from fastapi import APIRouter
from fastapi.testclient import TestClient

from storylines.card_events import CardChange, emit_card_change, set_card_listeners
from storylines.utils.server import build_server


def change(card_id="card-1", action="updated") -> CardChange:
    return CardChange(
        action=action,
        card_id=card_id,
        organization_id="org",
        workspace_id="ws",
        changed_fields=frozenset({"title"}),
        previous_values={"title": "Before"},
    )


@pytest.fixture(autouse=True)
def no_listeners_left():
    yield
    set_card_listeners([])


def app_emitting(log: list, listeners) -> TestClient:
    """A server with the listeners and a route that reports two changes."""
    router = APIRouter()

    @router.post("/emit")
    async def emit():
        await emit_card_change(change("card-1"))
        await emit_card_change(change("card-2"))
        log.append("route done")
        return {"ok": True}

    return TestClient(build_server(extra_routers=[router], card_listeners=listeners))


def test_listeners_are_called_after_the_response_in_order():
    log: list = []

    async def listener(card_change: CardChange):
        log.append(card_change.card_id)

    response = app_emitting(log, [listener]).post("/api/emit")

    assert response.status_code == 200
    assert log == ["route done", "card-1", "card-2"]


def test_a_failing_listener_affects_neither_the_others_nor_the_request():
    log: list = []

    async def failing(card_change: CardChange):
        raise RuntimeError("boom")

    async def listener(card_change: CardChange):
        log.append(card_change.card_id)

    response = app_emitting(log, [failing, listener]).post("/api/emit")

    assert response.status_code == 200
    assert log == ["route done", "card-1", "card-2"]


def test_listeners_are_called_right_away_outside_a_request():
    received: list[CardChange] = []

    async def listener(card_change: CardChange):
        received.append(card_change)

    set_card_listeners([listener])
    asyncio.run(emit_card_change(change()))

    assert [c.previous_values for c in received] == [{"title": "Before"}]


def test_building_a_server_without_listeners_clears_them():
    received: list[CardChange] = []

    async def listener(card_change: CardChange):
        received.append(card_change)

    build_server(card_listeners=[listener])
    build_server()
    asyncio.run(emit_card_change(change()))

    assert received == []
