# Unit Tests

## Setup

```bash
pip install -r requirements.txt
```

## Run Tests

```bash
# All tests
pytest

# Verbose output
pytest -v

# With coverage
pytest --cov=utils --cov-report=html

# Specific test file
pytest test_hashing.py -v
pytest test_api_keys.py -v
pytest test_datetime_utils.py -v

# Specific test class
pytest test_hashing.py::TestHashingUtilities -v

# Specific test function
pytest test_hashing.py::TestHashingUtilities::test_hash_key_returns_string -v

# Stop at first failure
pytest -x

# Run only failed tests
pytest --lf
```

## Test Coverage

| File | Functions | Tests |
|------|-----------|-------|
| test_hashing.py | hash_key(), verify_hash() | 11 |
| test_api_key_lookup.py | create_api_key_async(), UserService.get_user_by_api_key(), bcrypt key removal migration (in-memory MongoDB) | 4 |
| test_api_keys.py | generate_structured_token(), parse_structured_token() | 20 |
| test_datetime_utils.py | convert_utc_to_paris(), convert_utc_to_paris_iso(), convert_utc_to_paris_iso_not_none(), paris_now() | 25 |
| **Total** | **8 functions** | **56 tests** |

## Tests Without External Dependencies (No Mocking Required)

| Module | Function | Signature | Status |
|--------|----------|-----------|--------|
| utils/hashing.py | hash_key() | (secret: str) -> str | Ready |
| utils/hashing.py | verify_hash() | (secret: str, hashed_key: str) -> bool | Ready |
| utils/api_keys.py | generate_structured_token() | (user_id: str, api_key_id: str) -> str | Ready |
| utils/api_keys.py | parse_structured_token() | (token: str) -> tuple\[str, str\] \| None | Ready |
| utils/datetime_utils.py | convert_utc_to_paris() | (dt: datetime \| None) -> datetime \| None | Ready |
| utils/datetime_utils.py | convert_utc_to_paris_iso() | (dt: datetime \| None) -> str \| None | Ready |
| utils/datetime_utils.py | convert_utc_to_paris_iso_not_none() | (dt: datetime) -> str | Ready |
| utils/datetime_utils.py | paris_now() | () -> datetime | Ready |

## Tests Requiring Database Mocking (For Later)

| Module | Function | Dependency | Mock Required |
|--------|----------|------------|----------------|
| utils/api_keys.py | create_api_key_async() | UserService.create_api_key() | Database Mock |
| utils/api_keys.py | get_user_api_key_async() | UserService.get_user_by_api_key() | Database Mock |
| utils/auth.py | verify_token() | Keycloak API, Database lookup | Keycloak Mock + DB Mock |
| utils/auth.py | get_user_from_token() | Keycloak API, Database lookup | Keycloak Mock + DB Mock |
| services/database_service.py | All methods (OrganizationService, WorkspaceService, CardService, etc.) | MongoDB connection | Full Database Mock or TestDB |
| services/audit_service.py | All methods (log_card_edit, log_attachment_added, etc.) | Database insert/find operations | Database Mock |
| routes/cards.py | api_get_cards(), api_create_card(), etc. | CardService + Database | Service Mock + DB Mock |
| routes/workspaces.py | All endpoints | WorkspaceService + Database | Service Mock + DB Mock |
| routes/organizations.py | All endpoints | OrganizationService + Database | Service Mock + DB Mock |

### Why These Need Mocks

**Database Functions** (create_api_key_async, database_service.*):
- Call MongoDB directly via Beanie ORM
- Require running database instance
- Can't test without external service
- Need pytest-mock or unittest.mock to mock UserService, CardService, etc.

**Keycloak Functions** (verify_token, get_user_from_token):
- Call external Keycloak authentication service
- Require Keycloak server running
- Network-dependent, non-deterministic
- Need pytest-mock to mock KeycloakOpenID client

**Route Handlers** (api_get_cards, api_create_card, etc.):
- Mix route logic with database calls
- Each endpoint calls multiple services
- Hard to test in isolation
- Need mocks for all called services

### How to Test These (Later)

Install mocking dependencies:
```bash
pip install pytest-mock    # For mocking
pip install pytest-asyncio # For testing async functions
```

Example with mocks:
```python
import pytest
from unittest.mock import AsyncMock, patch

@pytest.mark.asyncio
async def test_create_api_key_with_mock(mocker):
    # Mock UserService
    mock_service = AsyncMock()
    mock_service.create_api_key.return_value = ("raw_key", api_key_obj)
    
    mocker.patch('utils.api_keys.UserService', mock_service)
    
    # Now can test create_api_key_async()
    result = await create_api_key_async(api_key, "user123")
    assert result.startswith("sk_")
```

## Testing Routes with Starlette TestClient (Phase 2)

Starlette TestClient (built into FastAPI) lets you test HTTP endpoints without running a server.

### Setup

```python
from starlette.testclient import TestClient
from app import app  # Your FastAPI app

client = TestClient(app)
```

### Example Route Test with Mocking

```python
import pytest
from unittest.mock import AsyncMock, patch
from starlette.testclient import TestClient
from app import app

client = TestClient(app)

def test_get_cards_endpoint(mocker):
    # Mock CardService
    mock_service = AsyncMock()
    mock_service.get_cards.return_value = [
        {"id": "card1", "title": "Test Card", "workspace_id": "ws1"}
    ]
    
    mocker.patch('routes.cards.CardService', mock_service)
    
    # Make HTTP request
    response = client.get("/api/organizations/org1/workspaces/ws1/cards")
    
    # Assert response
    assert response.status_code == 200
    assert len(response.json()) == 1
    assert response.json()[0]["title"] == "Test Card"

def test_create_card_endpoint(mocker):
    # Mock CardService
    mock_service = AsyncMock()
    mock_service.create_card.return_value = {
        "id": "card123",
        "title": "New Card",
        "organization_id": "org1"
    }
    
    mocker.patch('routes.cards.CardService', mock_service)
    
    # Make POST request
    response = client.post(
        "/api/organizations/org1/workspaces/ws1/cards",
        json={"title": "New Card", "workspace_id": "ws1"}
    )
    
    # Assert response
    assert response.status_code == 201
    assert response.json()["title"] == "New Card"
```

### Why TestClient Still Needs Mocks

TestClient makes HTTP calls to your endpoint, but the endpoint still:
- Calls database services (CardService, UserService, etc.)
- Queries MongoDB
- Calls external APIs (Keycloak)

**Solution**: Mock the services, not the HTTP call itself.

```python
def test_route_with_service_mock(mocker):
    # Mock the service layer
    mocker.patch('routes.cards.CardService.get_cards', return_value=[...])
    
    # TestClient makes real HTTP call
    response = client.get("/api/cards")
    
    # Endpoint uses mocked service, returns response
    assert response.status_code == 200
```

### Dependencies for Route Testing

```bash
pip install pytest-mock
pip install httpx  # Alternative async HTTP client
```

### Current Phase Focus

**Phase 1 (NOW)**: Test 8 pure functions without any mocks (56 tests)
**Phase 2 (LATER)**: Add database mocks + TestClient for route testing
**Phase 3 (FUTURE)**: Integration tests with real or in-memory database

## Pure Functions (No External Dependencies)

### hashing.py
- `hash_key(secret: str) -> str` - Hash an API key secret with SHA-256
- `verify_hash(secret: str, hashed_key: str) -> bool` - Verify a secret against its hash, in constant time

### api_keys.py
- `generate_structured_token(user_id: str, api_key_id: str) -> str` - Generate token with embedded data
- `parse_structured_token(token: str) -> tuple[str, str] | None` - Parse token to extract user_id and key_id

### datetime_utils.py
- `convert_utc_to_paris(dt: Optional[datetime]) -> Optional[datetime]` - Convert UTC to Paris timezone
- `convert_utc_to_paris_iso(dt: Optional[datetime]) -> Optional[str]` - Convert to ISO format string
- `convert_utc_to_paris_iso_not_none(dt: datetime) -> str` - Convert to ISO format (raises if None)
- `paris_now() -> datetime` - Get current time in Paris timezone

## Not Tested (Requires Database Mocking)

Functions in api_keys.py that depend on database (`create_api_key_async()` is covered by
test_api_key_lookup.py, with mongomock-motor):
- `get_user_api_key_async()` - Calls UserService
- `get_user_api_key()` - Async wrapper

Test these later with pytest-mock.

## Example

```bash
$ pytest -v

test_hashing.py::TestHashingUtilities::test_hash_key_returns_string PASSED
test_hashing.py::TestHashingUtilities::test_verify_hash_returns_true_for_valid_key PASSED
test_api_keys.py::TestGenerateStructuredToken::test_generate_token_returns_string PASSED
test_datetime_utils.py::TestConvertUtcToParis::test_convert_naive_utc_datetime PASSED
...

============================== 56 passed in 2.35s ==============================
```

## Dependencies

- pytest 7.4.0
- pytest-cov 4.1.0
- pytz 2024.1
