# Tests for the /health route
from fastapi.testclient import TestClient

from storylines.utils.server import NAME, VERSION, build_server


def test_health_returns_name_version_and_status():
    app = build_server()
    client = TestClient(app)

    response = client.get("/api/health")

    assert response.status_code == 200
    assert response.json() == {
        "name": NAME,
        "version": VERSION,
        "core_version": VERSION,
        "edition": "core",
        "status": "ok",
    }


def test_health_available_outside_api_prefix():
    app = build_server(prefix="/api", serve_dist=False)
    client = TestClient(app)

    assert client.get("/api/health").status_code == 200
