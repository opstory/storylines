from pydantic import BaseModel, Field
from beanie import Document
from pymongo import IndexModel
from typing import Any, Dict, List, Optional
from datetime import datetime
from storylines.utils.datetime_utils import paris_now


class StorylineBase(BaseModel):
    name: str
    card_ids: List[str] = Field(default_factory=list)
    closed: bool = False
    content: Dict[str, Any] = Field(default_factory=dict)  # Free-form, "text" is the Markdown summary


class StorylineCreation(BaseModel):
    name: str
    color_index: Optional[int] = None


class StorylineUpdate(BaseModel):
    name: Optional[str] = None
    card_ids: Optional[List[str]] = None
    closed: Optional[bool] = None
    content: Optional[Dict[str, Any]] = None  # Replaces the whole content


class Storyline(Document, StorylineBase):
    workspace_id: str
    organization_id: str
    color_index: Optional[int] = None
    closed_at: Optional[datetime] = None  # Set when closed, cleared when reopened
    created_at: datetime = Field(default_factory=paris_now)
    updated_at: datetime = Field(default_factory=paris_now)

    class Settings:
        name = "storylines"
        indexes = [
            IndexModel([("workspace_id", 1)]),
            IndexModel([("organization_id", 1)]),
            IndexModel([("workspace_id", 1), ("name", 1)], unique=True),
        ]


class StorylineResponse(BaseModel):
    id: str = Field(alias="_id")
    name: str
    card_ids: List[str]
    workspace_id: str
    organization_id: str
    created_at: datetime
    updated_at: datetime
    closed: bool
    closed_at: Optional[datetime] = None
    color_index: int
    content: Dict[str, Any] = Field(default_factory=dict)

    class Config:
        populate_by_name = True


class StorylineWithCards(StorylineResponse):
    cards: List[dict] = Field(default_factory=list)  # Full card objects when needed
