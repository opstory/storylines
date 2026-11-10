from pydantic import BaseModel, Field
from beanie import Document
from pymongo import IndexModel
from typing import List, Optional
from storylines.models.storyline import StorylineResponse
from storylines.models.collection import Collection, default_collections
from storylines.models.card import Card, CardResponse


# Workspaces
class WorkspaceDisplay(BaseModel):
    id: str = Field(alias="_id")
    name: str
    organization_id: str
    nb_cards: int
    nb_storylines: int
    nb_open_storylines: int = 0
    # Latest card activity (card creation or audited change), as Paris ISO strings
    last_modified_at: Optional[str] = None
    last_modified_by: Optional[str] = None
    # When the requesting user last opened this workspace
    last_visited_at: Optional[str] = None

    class Config:
        populate_by_name = True


class WorkspaceResponse(WorkspaceDisplay):  # Full details of a workspace
    cards: List[CardResponse] = Field(default_factory=list)
    storylines: List[StorylineResponse] = Field(default_factory=list)
    collections: List[Collection] = Field(default_factory=list)
    completed_passings: List[dict] = Field(default_factory=list)
    max_storylines: int


class Workspace(Document):
    name: str
    organization_id: str
    collections: List[Collection] = Field(default_factory=default_collections)
    deleted_cards: List["Card"] = Field(default_factory=list)

    class Settings:
        name = "workspaces"
        indexes = [
            IndexModel([("organization_id", 1)]),
        ]


# Admin workspace management models
class WorkspaceCreation(BaseModel):
    name: str
    organization_id: str


class WorkspaceUpdate(BaseModel):
    name: Optional[str] = None
    organization_id: Optional[str] = None


class WorkspaceAdmin(BaseModel):
    """Workspace model for admin panel"""

    id: str = Field(alias="_id")
    name: str
    organization_id: str
    organization_name: str
    nb_cards: int
    nb_storylines: int
    created_at: Optional[str] = None

    class Config:
        populate_by_name = True
