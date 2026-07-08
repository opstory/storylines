import json
import base64
import secrets
from pydantic import Field
from services.database_service import UserService
from models.user import ApiKey as ApiKeyModel, ApiKeyBase
import asyncio


class ApiKeyCreation(ApiKeyBase):
    title: str = Field(..., description="Title of the API key")
    organization_id: str = Field(
        ...,
        description="Organization ID associated with the API key",
    )


def generate_structured_token(user_id: str, api_key_id: str) -> str:
    """Generate a structured token that allows O(1) user lookup"""
    # Create token payload
    payload = {
        "user_id": user_id,
        "key_id": api_key_id,
        "random": secrets.token_hex(8),
    }

    # Encode payload
    payload_json = json.dumps(payload)
    payload_b64 = base64.urlsafe_b64encode(payload_json.encode()).decode()

    # Add random suffix for additional entropy
    random_suffix = secrets.token_hex(4)

    return f"sk_{payload_b64}_{random_suffix}"


def parse_structured_token(token: str) -> tuple[str, str] | None:
    """Parse structured token to extract user_id and key_id"""
    try:
        if not token.startswith("sk_"):
            return None

        # Remove prefix and suffix
        parts = token[3:].rsplit("_", 1)
        if len(parts) != 2:
            return None

        payload_b64 = parts[0]

        # Decode payload
        payload_json = base64.urlsafe_b64decode(payload_b64).decode()
        payload = json.loads(payload_json)

        return payload["user_id"], payload["key_id"]
    except Exception as e:
        print(f"Error parsing token: {e}")
        return None


async def create_api_key_async(api_key: ApiKeyCreation, user_id: str) -> str:
    """Async version of create_api_key that uses the database"""
    raw_key, api_key_obj = await UserService.create_api_key(api_key, user_id)
    # Generate the structured token instead of returning the raw key
    structured_token = generate_structured_token(user_id, api_key_obj.id)
    return structured_token


async def get_user_api_key_async(raw_key: str) -> ApiKeyModel | None:
    """Get user API key from the database"""
    result = await UserService.get_user_by_api_key(raw_key)
    if result:
        _, api_key = result
        return api_key
    return None


def get_user_api_key(raw_key: str) -> ApiKeyModel | None:
    """Sync wrapper for the async function"""
    loop = asyncio.get_event_loop()
    return loop.run_until_complete(get_user_api_key_async(raw_key))
