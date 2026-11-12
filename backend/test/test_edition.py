# Tests for the extension points other editions (e.g. storylines-rte) build on
from fastapi import APIRouter
from fastapi.testclient import TestClient

from storylines.edition import Edition
from storylines.utils.server import VERSION, build_server


def test_custom_edition_is_reported_by_health():
    app = build_server(edition=Edition(id="test", name="Storylines Test"))
    client = TestClient(app)

    response = client.get("/api/health")

    assert response.json() == {
        "name": "Storylines Test",
        "version": VERSION,
        "core_version": VERSION,
        "edition": "test",
        "status": "ok",
    }


def test_edition_version_is_reported_with_core_version():
    app = build_server(edition=Edition(id="test", name="Storylines Test", version="2.3.0"))
    client = TestClient(app)

    body = client.get("/api/health").json()

    assert body["version"] == "2.3.0"
    assert body["core_version"] == VERSION


def test_extra_routers_are_mounted_under_prefix():
    router = APIRouter()

    @router.get("/extra/ping")
    async def ping():
        return {"pong": True}

    app = build_server(prefix="/api", extra_routers=[router])
    client = TestClient(app)

    assert client.get("/api/extra/ping").json() == {"pong": True}


def test_extra_routers_take_precedence_over_spa_catch_all(tmp_path):
    (tmp_path / "index.html").write_text("<html></html>")
    router = APIRouter()

    @router.get("/extra/ping")
    async def ping():
        return {"pong": True}

    app = build_server(prefix="/api", extra_routers=[router], serve_dist=True, dist_dir=str(tmp_path))
    client = TestClient(app)

    assert client.get("/api/extra/ping").json() == {"pong": True}
    assert client.get("/some/spa/route").text == "<html></html>"


def test_unknown_edition_route_is_not_found_in_core():
    app = build_server(prefix="/api")
    client = TestClient(app)

    assert client.get("/api/rte/workspaces/abc/shift-schedule").status_code == 404


def test_unknown_api_route_is_not_found_when_serving_dist(tmp_path):
    (tmp_path / "index.html").write_text("<html></html>")
    app = build_server(prefix="/api", serve_dist=True, dist_dir=str(tmp_path))
    client = TestClient(app)

    assert client.get("/api/rte/workspaces/abc/shift-schedule").status_code == 404
