from typing import Dict
from fastapi import WebSocket
from models.card import CardResponse
from models.user import UserInfo


class WebSocketManager:
    def __init__(self):
        self.active_connections: Dict[WebSocket, UserInfo] = {}

    async def connect(self, websocket: WebSocket, user_info: UserInfo):
        await websocket.accept()
        self.active_connections[websocket] = user_info

    def disconnect(self, websocket: WebSocket):
        self.active_connections.pop(websocket, None)

    async def broadcast(self, message: dict):
        for connection in self.active_connections.keys():
            try:
                await connection.send_json(message)
            except Exception:
                # Connection may have closed, remove it
                self.disconnect(connection)

    async def broadcast_to_organization(self, organization_id: str, message: dict):
        """Broadcast a message only to users in a specific organization"""
        for connection, user_info in self.active_connections.items():
            if user_info.organization_id == organization_id:
                try:
                    await connection.send_json(message)
                except Exception:
                    # Connection may have closed, remove it
                    self.disconnect(connection)

    async def send_message_to_user(self, user_id: str, message: dict):
        """Send a message to all active WebSocket connections for a specific user"""
        for connection, user_info in list(self.active_connections.items()):
            if user_info.id == user_id:
                try:
                    await connection.send_json(message)
                except Exception:
                    # Connection may have closed, remove it
                    self.disconnect(connection)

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

    async def send_delete_card_event(self, card_id: str, organization_id: str):
        message = {
            "type": "cardDeleted",
            "data": {"card_id": card_id},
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


websocket_manager = WebSocketManager()
