import json
from typing import Dict, List
from fastapi import WebSocket
from models.card import CardResponse
from models.user import UserInfo
from utils.logging_config import get_logger

logger = get_logger(__name__)


class WebSocketManager:
    def __init__(self):
        self.active_connections: Dict[WebSocket, UserInfo] = {}

    async def connect(self, websocket: WebSocket, user_info: UserInfo):
        await websocket.accept()
        self.active_connections[websocket] = user_info
        logger.info(
            f"WebSocket connected: user={user_info.id} orgs={user_info.organization_ids} "
            f"(active={len(self.active_connections)})"
        )

    def disconnect(self, websocket: WebSocket):
        user_info = self.active_connections.pop(websocket, None)
        if user_info:
            logger.info(
                f"WebSocket disconnected: user={user_info.id} orgs={user_info.organization_ids} "
                f"(active={len(self.active_connections)})"
            )

    async def _send_to_connections(self, connections: List[WebSocket], message: dict):
        try:
            text = json.dumps(message)
        except (TypeError, ValueError):
            logger.error(f"Failed to encode WebSocket message, dropping broadcast: {message!r}")
            return

        if not connections:
            logger.debug(f"No active WebSocket connections for message type '{message.get('type')}'")
            return

        logger.debug(f"Broadcasting '{message.get('type')}' to {len(connections)} connection(s)")

        for connection in connections:
            try:
                await connection.send_text(text)
            except Exception as exc:
                user_info = self.active_connections.get(connection)
                user_id = user_info.id if user_info else "unknown"
                logger.warning(
                    f"WebSocket send failed for user {user_id}, disconnecting: {exc}"
                )
                self.disconnect(connection)

    async def broadcast(self, message: dict):
        await self._send_to_connections(list(self.active_connections.keys()), message)

    async def broadcast_to_organization(self, organization_id: str, message: dict):
        """Broadcast a message only to users who are members of a specific organization"""
        connections = [
            connection
            for connection, user_info in list(self.active_connections.items())
            if organization_id in user_info.organization_ids
        ]
        await self._send_to_connections(connections, message)

    async def send_message_to_user(self, user_id: str, message: dict):
        """Send a message to all active WebSocket connections for a specific user"""
        connections = [
            connection
            for connection, user_info in list(self.active_connections.items())
            if user_info.id == user_id
        ]
        await self._send_to_connections(connections, message)

    async def send_new_card_event(self, card: CardResponse, organization_id: str):
        message = {
            "type": "cardAdded",
            "data": card.model_dump(by_alias=True),
        }
        await self.broadcast_to_organization(organization_id, message)

    async def send_update_card_event(self, card: CardResponse, organization_id: str):
        message = {
            "type": "cardUpdated",
            "data": card.model_dump(by_alias=True),
        }
        await self.broadcast_to_organization(organization_id, message)

    async def send_open_card_event(self, card: CardResponse, organization_id: str):
        """Ask the clients of an organization to open this card's detail dialog.
        Clients ignore the event unless they currently have the card's workspace open."""
        message = {
            "type": "openCard",
            "data": card.model_dump(by_alias=True),
        }
        await self.broadcast_to_organization(organization_id, message)

    async def send_delete_card_event(self, card_id: str, organization_id: str):
        message = {
            "type": "cardDeleted",
            "data": {"card_id": card_id},
        }
        await self.broadcast_to_organization(organization_id, message)

    async def send_new_collection_event(self, workspace_id: str, collection, organization_id: str):
        message = {
            "type": "collectionAdded",
            "data": {
                "workspace_id": workspace_id,
                "collection": collection.model_dump(by_alias=True),
            },
        }
        await self.broadcast_to_organization(organization_id, message)

    async def send_delete_collection_event(self, workspace_id: str, collection_id: str, organization_id: str):
        message = {
            "type": "collectionDeleted",
            "data": {
                "workspace_id": workspace_id,
                "collection_id": collection_id,
            },
        }
        await self.broadcast_to_organization(organization_id, message)

    async def send_update_collection_event(self, workspace_id: str, collection, organization_id: str):
        message = {
            "type": "collectionUpdated",
            "data": {
                "workspace_id": workspace_id,
                "collection": collection.model_dump(by_alias=True),
            },
        }
        await self.broadcast_to_organization(organization_id, message)

    async def send_update_storyline_event(self, storyline, organization_id: str):
        message = {
            "type": "storylineUpdated",
            # mode="json": StorylineResponse carries created_at/updated_at as
            # datetime (fine for HTTP responses, which go through FastAPI's
            # encoder) but broadcasts are encoded with plain json.dumps,
            # which can't serialize datetime and would otherwise raise.
            "data": storyline.model_dump(mode="json", by_alias=True),
        }
        await self.broadcast_to_organization(organization_id, message)

    async def send_delete_storyline_event(self, workspace_id: str, storyline_id: str, organization_id: str):
        message = {
            "type": "storylineDeleted",
            "data": {
                "workspace_id": workspace_id,
                "storyline_id": storyline_id,
            },
        }
        await self.broadcast_to_organization(organization_id, message)

    async def send_passing_created_event(self, workspace_id: str, passing, organization_id: str):
        message = {
            "type": "passingCreated",
            "data": {
                "workspace_id": workspace_id,
                "passing": passing.model_dump(by_alias=True),
            },
        }
        await self.broadcast_to_organization(organization_id, message)

    async def send_update_multiple_cards_event(self, cards: list[CardResponse], organization_id: str):
        message = {
            "type": "cardsUpdated",
            "data": {
                "cards": [card.model_dump(by_alias=True) for card in cards],
            },
        }
        await self.broadcast_to_organization(organization_id, message)

    async def send_comment_added_event(self, card_id: str, audit_log, organization_id: str):
        message = {
            "type": "commentAdded",
            "data": {
                "card_id": card_id,
                "audit_log": audit_log.model_dump(mode="json", by_alias=True),
            },
        }
        await self.broadcast_to_organization(organization_id, message)


websocket_manager = WebSocketManager()
