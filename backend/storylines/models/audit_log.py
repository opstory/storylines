from pydantic import BaseModel, Field
from typing import Dict, Any, Optional
from beanie import Document
from pymongo import IndexModel
from datetime import datetime
from enum import Enum
from storylines.utils.datetime_utils import convert_utc_to_paris_iso, paris_now


class AuditActionType(str, Enum):
    CARD_EDITED = "card_edited"
    ATTACHMENT_ADDED = "attachment_added"
    ATTACHMENT_REMOVED = "attachment_removed"
    REMINDER_SET = "reminder_set"
    REMINDER_UNSET = "reminder_unset"
    REMINDER_ACKNOWLEDGED = "reminder_acknowledged"
    MARKED_DONE = "marked_done"
    MARKED_UNDONE = "marked_undone"
    MARKED_EXPIRED = "marked_expired"
    MARKED_OBSOLETE = "marked_obsolete"
    COMMENT_ADDED = "comment_added"
    CARD_COPIED = "card_copied"
    COLLECTION_CHANGED = "collection_changed"
    STORYLINE_ASSIGNED = "storyline_assigned"
    STORYLINE_UNASSIGNED = "storyline_unassigned"


class AuditLogBase(BaseModel):
    action_type: AuditActionType
    card_id: str
    user_id: str
    timestamp: datetime = Field(default_factory=paris_now)
    details: Dict[str, Any] = Field(default_factory=dict)
    previous_value: Optional[Dict[str, Any]] = None
    new_value: Optional[Dict[str, Any]] = None


class AuditLogCreation(BaseModel):
    action_type: AuditActionType
    card_id: str
    user_id: str
    details: Optional[Dict[str, Any]] = None
    previous_value: Optional[Dict[str, Any]] = None
    new_value: Optional[Dict[str, Any]] = None


class AuditLog(Document, AuditLogBase):
    organization_id: str
    workspace_id: str

    class Settings:
        name = "audit_logs"
        indexes = [
            IndexModel([("card_id", 1)]),
            IndexModel([("user_id", 1)]),
            IndexModel([("organization_id", 1)]),
            IndexModel([("workspace_id", 1)]),
            IndexModel([("timestamp", -1)]),
            IndexModel([("workspace_id", 1), ("timestamp", -1)]),
            IndexModel([("card_id", 1), ("timestamp", -1)]),
        ]

    def to_response(self) -> "AuditLogResponse":
        return AuditLogResponse(
            _id=str(self.id),
            action_type=self.action_type,
            card_id=self.card_id,
            user_id=self.user_id,
            timestamp=convert_utc_to_paris_iso(self.timestamp),
            details=self.details,
            previous_value=self.previous_value,
            new_value=self.new_value,
            organization_id=self.organization_id,
            workspace_id=self.workspace_id,
        )


class AuditLogResponse(BaseModel):
    id: str = Field(alias="_id")
    action_type: AuditActionType
    card_id: str
    user_id: str
    timestamp: str
    details: Dict[str, Any] = Field(default_factory=dict)
    previous_value: Optional[Dict[str, Any]] = None
    new_value: Optional[Dict[str, Any]] = None
    organization_id: str
    workspace_id: str
