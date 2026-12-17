import json
import base64
from pydantic import Field
from storylines.services.database_service import UserService
from storylines.models.user import ApiKey as ApiKeyModel, ApiKeyBase
from storylines.utils.logging_config import get_logger
import asyncio

logger = get_logger(__name__)


class ApiKeyCreation(ApiKeyBase):
    title: str = Field(..., description="Title of the API key")


def validate_api_key_payload(api_key_data: ApiKeyBase) -> None:
    """Check organization_id/workspace_id are set consistently with the requested level.

    Raises ValueError (caller maps this to a 400) instead of an HTTPException so
    this stays a pure function, testable without any FastAPI/DB context.
    """
    if api_key_data.level in ("admin", "user"):
        if api_key_data.organization_id or api_key_data.workspace_id:
            raise ValueError(
                f"A {api_key_data.level}-level key must not specify an organization or workspace"
            )
    elif api_key_data.level == "organization":
        if not api_key_data.organization_id:
            raise ValueError("An organization-level key requires an organization")
        if api_key_data.workspace_id:
            raise ValueError("An organization-level key must not specify a workspace")
    elif api_key_data.level == "workspace":
        if not api_key_data.organization_id or not api_key_data.workspace_id:
            raise ValueError("A workspace-level key requires both an organization and a workspace")


def generate_structured_token(user_id: str, api_key_id: str, secret: str) -> str:
    """Generate a structured token: sk_<base64(user_id, key_id)>.<secret>

    The base64 part only carries what's needed for an O(1) lookup (which
    user, which key) - it is NOT what authenticates the request. The secret
    is the actual credential: it's checked against a SHA-256 hash server-side
    and is never stored anywhere in recoverable form.
    """
    payload = {"user_id": user_id, "key_id": api_key_id}
    payload_b64 = base64.urlsafe_b64encode(json.dumps(payload).encode()).decode()
    return f"sk_{payload_b64}.{secret}"


def parse_structured_token(token: str) -> tuple[str, str, str] | None:
    """Parse a structured token into (user_id, key_id, secret)"""
    try:
        if not token.startswith("sk_"):
            return None

        payload_b64, sep, secret = token[3:].partition(".")
        if not sep or not secret:
            return None

        payload = json.loads(base64.urlsafe_b64decode(payload_b64).decode())
        return payload["user_id"], payload["key_id"], secret
    except Exception as e:
        logger.warning(f"Error parsing API key token: {e}")
        return None


async def create_api_key_async(api_key: ApiKeyCreation, user_id: str) -> str:
    """Async version of create_api_key that uses the database"""
    raw_secret, api_key_obj = await UserService.create_api_key(api_key, user_id)
    # Embed the raw secret in the token; only its hash was persisted to the database
    return generate_structured_token(user_id, api_key_obj.id, raw_secret)


async def get_user_api_key_async(token: str) -> ApiKeyModel | None:
    """Get user API key from the database"""
    result = await UserService.get_user_by_api_key(token)
    if result:
        _, api_key = result
        return api_key
    return None


def get_user_api_key(token: str) -> ApiKeyModel | None:
    """Sync wrapper for the async function"""
    loop = asyncio.get_event_loop()
    return loop.run_until_complete(get_user_api_key_async(token))
