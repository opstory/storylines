from pydantic import BaseModel, Field
from beanie import Document
from pymongo import IndexModel
from typing import List, Optional
from datetime import datetime
from utils.datetime_utils import paris_now


class StorylineBase(BaseModel):
    name: str
    card_ids: List[str] = Field(default_factory=list)
    closed: bool = False
    summary: Optional[str] = None  # Markdown


class StorylineCreation(BaseModel):
    name: str
    color_index: Optional[int] = None


class StorylineUpdate(BaseModel):
    name: Optional[str] = None
    card_ids: Optional[List[str]] = None
    closed: Optional[bool] = None
    summary: Optional[str] = None  # Markdown, "" clears it


class Storyline(Document, StorylineBase):
    workspace_id: str
    organization_id: str
    color_index: Optional[int] = None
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
    color_index: int
    summary: Optional[str] = None

    class Config:
        populate_by_name = True


class StorylineWithCards(StorylineResponse):
    cards: List[dict] = Field(default_factory=list)  # Full card objects when needed
