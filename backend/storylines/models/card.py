from pydantic import BaseModel, Field
from typing import Optional, List, Dict, Any, Literal
from beanie import Document
from pymongo import IndexModel
from datetime import datetime
from storylines.utils.datetime_utils import convert_utc_to_paris_iso, convert_utc_to_paris_iso_not_none, paris_now


class CardSource(BaseModel):
    type: Literal["manual", "mockup", "data", "smart_pen"]
    metadata: Dict[str, Any] = Field(default_factory=dict)


CardStatus = Literal["ongoing", "done", "expired"]

CardType = Literal["info", "todo"]


class CardBase(BaseModel):
    title: str
    description: Optional[str] = None
    type: CardType = "info"
    collection_id: Optional[str] = None
    tags: List[str] = Field(default_factory=list)
    timestamp: datetime = Field(default_factory=paris_now)
    content: Dict[str, Any] = Field(default_factory=dict)
    reminder_date: Optional[datetime] = None
    reminder_acknowledged: bool = False
    high_priority: bool = False
    deleted_at: Optional[datetime] = None
    deleted_by: Optional[str] = None
    position: int = 0
    source: CardSource = Field(default_factory=lambda: CardSource(type="manual", metadata={}))
    is_unread: bool = True
    is_sticky: bool = False
    featured_attachment_id: Optional[str] = None

    # Todo cards:
    deadline: Optional[datetime] = None
    status: CardStatus = "ongoing"


class CardCreation(BaseModel):  # Used for creating new cards
    title: str
    description: Optional[str] = None
    type: Optional[CardType] = None
    collection_id: Optional[str] = None
    tags: Optional[List[str]] = None
    timestamp: Optional[datetime] = None
    content: Dict[str, Any] = Field(default_factory=dict)
    status: Optional[CardStatus] = None
    deadline: Optional[datetime] = None
    reminder_date: Optional[datetime] = None


class CardUpdate(BaseModel):  # Used for partial updates
    title: Optional[str] = None
    description: Optional[str] = None
    type: Optional[CardType] = None
    collection_id: Optional[str] = None
    tags: Optional[List[str]] = None
    timestamp: Optional[datetime] = None
    content: Optional[Dict[str, Any]] = None
    reminder_date: Optional[datetime] = None
    reminder_acknowledged: Optional[bool] = None
    high_priority: Optional[bool] = None
    is_unread: Optional[bool] = None
    is_sticky: Optional[bool] = None
    position: Optional[int] = None
    source: Optional[CardSource] = None
    status: Optional[CardStatus] = None
    deadline: Optional[datetime] = None
    featured_attachment_id: Optional[str] = None


class CardReorderRequest(BaseModel):  # Used for reordering cards
    collection_id: Optional[str] = None
    position: Optional[int] = None


class CardReorderBatchItem(BaseModel):  # Used for batch reordering cards
    card_id: str
    collection_id: Optional[str] = None
    position: Optional[int] = None


class CardReorderBatchRequest(BaseModel):  # Used for batch reordering cards
    cards: List[CardReorderBatchItem]


class CardUpdateBatchItem(BaseModel):  # Used for batch updating cards
    card_id: str
    update: CardUpdate


class CardUpdateBatchRequest(BaseModel):  # Used for batch updating cards
    cards: List[CardUpdateBatchItem]


class CardCopyRequest(BaseModel):  # Used for copying cards to another workspace/organization
    card_ids: List[str]
    target_organization_id: str
    target_workspace_id: str


class Card(Document, CardBase):  # Document for MongoDB
    user_id: Optional[str] = None
    workspace_id: str
    organization_id: str

    class Settings:
        name = "cards"
        indexes = [
            IndexModel([("workspace_id", 1)]),
            IndexModel([("organization_id", 1)]),
            IndexModel([("user_id", 1)]),
        ]

    def to_response(self, organization_name: str, workspace_name: str) -> "CardResponse":
        # Convert Card to CardResponse with proper timezone handling
        return CardResponse(
            _id=str(self.id),
            title=self.title,
            description=self.description,
            type=self.type,
            collection_id=self.collection_id,
            tags=self.tags,
            timestamp=convert_utc_to_paris_iso_not_none(self.timestamp),
            content=self.content,
            user_id=self.user_id,
            organization_id=self.organization_id,
            organization_name=organization_name,
            workspace_id=self.workspace_id,
            workspace_name=workspace_name,
            reminder_date=convert_utc_to_paris_iso(self.reminder_date),
            reminder_acknowledged=self.reminder_acknowledged,
            high_priority=self.high_priority,
            status=self.status,
            deadline=convert_utc_to_paris_iso(self.deadline),
            is_unread=self.is_unread,
            is_sticky=self.is_sticky,
            position=self.position,
            deleted_at=convert_utc_to_paris_iso(self.deleted_at),
            deleted_by=self.deleted_by,
            source=self.source,
            featured_attachment_id=self.featured_attachment_id,
        )


class CardResponse(BaseModel):  # Used for API responses
    id: str = Field(alias="_id")
    title: str
    description: Optional[str] = None
    type: CardType = "info"
    timestamp: str
    organization_id: str
    workspace_id: str

    collection_id: Optional[str] = None
    tags: List[str] = Field(default_factory=list)
    content: Dict[str, Any] = Field(default_factory=dict)
    user_id: Optional[str] = None
    workspace_name: Optional[str]
    organization_name: Optional[str]
    reminder_date: Optional[str] = None
    reminder_acknowledged: bool = False
    high_priority: bool = False
    status: CardStatus = "ongoing"
    deadline: Optional[str] = None
    is_unread: bool = True
    is_sticky: bool = False
    deleted_at: Optional[str] = None
    deleted_by: Optional[str] = None
    position: int = 0
    source: CardSource = Field(default_factory=lambda: CardSource(type="manual", metadata={}))
    featured_attachment_id: Optional[str] = None
