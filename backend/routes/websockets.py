from fastapi import WebSocket, APIRouter
from utils.websocket_manager import websocket_manager
from utils.auth import get_user_from_token, is_auth_enabled
from utils.logging_config import get_logger

logger = get_logger(__name__)
router = APIRouter()


@router.websocket("")
async def websocket_endpoint(websocket: WebSocket):
    # Extract token from query parameters
    token = websocket.query_params.get("token")

    if is_auth_enabled() and not token:
        logger.warning("WebSocket connection attempt without token")
        await websocket.close(code=4001, reason="Token is required")
        return

    # Verify the token and get user info
    user_info = await get_user_from_token(token)
    if not user_info:
        logger.warning("WebSocket connection attempt with invalid token")
        await websocket.close(code=4001, reason="Invalid token")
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
