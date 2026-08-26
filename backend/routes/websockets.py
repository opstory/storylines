from fastapi import WebSocket, APIRouter
from utils.websocket_manager import websocket_manager
from utils.auth import get_default_user_info, get_user_from_token, is_auth_enabled
from utils.api_keys import get_user_api_key_async
from utils.logging_config import get_logger
from models.user import UserInfo

logger = get_logger(__name__)
router = APIRouter()


async def _authenticate(websocket: WebSocket) -> UserInfo | None:
    """Authenticate a WebSocket connection using either a bearer token
    (Storylines web app) or an API key (Companion), passed as query params
    since the browser WebSocket API cannot set custom headers."""
    if not is_auth_enabled():
        return await get_default_user_info()

    api_key = websocket.query_params.get("api_key")
    if api_key:
        user_api_key = await get_user_api_key_async(api_key)
        if not user_api_key:
            return None
        org_id = user_api_key.organization_id
        return UserInfo(
            id=user_api_key.user_id,
            email="",
            organization_ids=[org_id] if org_id else [],
            active_organization_id=org_id,
        )

    token = websocket.query_params.get("token")
    return await get_user_from_token(token)


@router.websocket("")
async def websocket_endpoint(websocket: WebSocket):
    if is_auth_enabled() and not (
        websocket.query_params.get("token") or websocket.query_params.get("api_key")
    ):
        logger.warning("WebSocket connection attempt without credentials")
        await websocket.close(code=4001, reason="Token or API key is required")
        return

    user_info = await _authenticate(websocket)
    if not user_info:
        logger.warning("WebSocket connection attempt with invalid credentials")
        await websocket.close(code=4001, reason="Invalid credentials")
        return

    await websocket_manager.connect(websocket, user_info)
    try:
        while True:
            data = await websocket.receive_text()
            logger.debug(f"Received WebSocket data from {user_info.id}: {data}")
    except Exception as e:
        logger.debug(f"WebSocket closed for user {user_info.id}: {e}")
    finally:
        websocket_manager.disconnect(websocket)
