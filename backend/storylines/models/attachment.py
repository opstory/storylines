from pydantic import BaseModel, Field
from typing import Optional
from beanie import Document
from pymongo import IndexModel
from datetime import datetime
from zoneinfo import ZoneInfo
import uuid
from storylines.utils.datetime_utils import convert_utc_to_paris_iso


class AttachmentBase(BaseModel):
    filename: str
    original_filename: str
    content_type: str
    file_size: int
    description: Optional[str] = None


class AttachmentCreation(BaseModel):
    filename: str
    original_filename: str
    content_type: str
    file_size: int
    description: Optional[str] = None


class Attachment(Document, AttachmentBase):
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    card_id: str
    object_key: str  # Key in MinIO storage
    uploaded_by: Optional[str] = None
    uploaded_at: datetime = Field(default_factory=lambda: datetime.now(ZoneInfo("Europe/Paris")))
    is_image: bool = False
    thumbnail_object_key: Optional[str] = None

    class Settings:
        name = "attachments"
        indexes = [
            IndexModel([("card_id", 1)]),
            IndexModel([("uploaded_by", 1)]),
            IndexModel([("uploaded_at", -1)]),
        ]

    def to_response(self) -> "AttachmentResponse":
        return AttachmentResponse(
            id=self.id,
            card_id=self.card_id,
            filename=self.filename,
            original_filename=self.original_filename,
            content_type=self.content_type,
            file_size=self.file_size,
            description=self.description,
            uploaded_by=self.uploaded_by,
            uploaded_at=convert_utc_to_paris_iso(self.uploaded_at),
            is_image=self.is_image,
            has_thumbnail=self.thumbnail_object_key is not None,
        )


class AttachmentResponse(AttachmentBase):
    id: str
    card_id: str
    uploaded_by: Optional[str] = None
    uploaded_at: Optional[str]
    is_image: bool = False
    has_thumbnail: bool = False
