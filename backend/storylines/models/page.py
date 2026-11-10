from pydantic import BaseModel, Field
from beanie import Document
from pymongo import IndexModel
from typing import List, Optional, Any
from datetime import datetime
from storylines.utils.datetime_utils import paris_now, convert_utc_to_paris_iso


class PageBase(BaseModel):
    page_id: str
    segments: List[Any] = Field(default_factory=list)
    strips: List[Any] = Field(default_factory=list)
    last_update: datetime = Field(default_factory=paris_now)
    asset_id: str


class Page(Document, PageBase):  # Document for MongoDB
    workspace_id: str
    organization_id: str
    user_id: Optional[str] = None

    class Settings:
        name = "pages"
        indexes = [
            IndexModel([("workspace_id", 1)]),
            IndexModel([("organization_id", 1)]),
            IndexModel([("user_id", 1)]),
        ]

    def to_response(self, organization_name: str, workspace_name: str) -> "PageResponse":
        return PageResponse(
            id=str(self.id),
            organization_id=self.organization_id,
            workspace_id=self.workspace_id,
            user_id=self.user_id,
            page_id=self.page_id,
            segments=self.segments,
            strips=self.strips,
            last_update=convert_utc_to_paris_iso(self.last_update),
            asset_id=self.asset_id,
        )


class PageResponse(BaseModel):  # Used for API responses
    id: str = Field(alias="_id")
    organization_id: str
    workspace_id: str
    user_id: Optional[str] = None
    page_id: str
    segments: List[Any] = Field(default_factory=list)
    strips: List[Any] = Field(default_factory=list)
    last_update: str
    asset_id: str
