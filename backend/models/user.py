from pydantic import BaseModel, Field
from beanie import Document
from pymongo import IndexModel
from typing import List, Literal, Optional
from datetime import datetime
from pytz import timezone


def paris_now():
    return datetime.now(timezone("Europe/Paris"))


class ApiKeyBase(BaseModel):
    title: str
    organization_id: str
    type: Literal["mockup", "data", "smart_pen"]


class ApiKey(ApiKeyBase):
    id: str
    user_id: str
    hashed_key: str
    created_at: datetime = Field(default_factory=paris_now)


class User(Document):
    user_id: str  # The ID from Keycloak
    organization_ids: List[str] = Field(default_factory=list)
    active_organization_id: Optional[str] = None
    api_keys: List[ApiKey] = Field(default_factory=list)
    is_admin: bool = Field(default=False)
    snooze_duration: int = Field(default=5)  # Snooze duration in minutes
    preferred_workspace: Optional[str] = None  # User's preferred workspace ID
    created_at: datetime = Field(default_factory=paris_now)
    updated_at: datetime = Field(default_factory=paris_now)
    last_connection: Optional[datetime] = None

    class Settings:
        name = "users"
        indexes = [
            IndexModel([("user_id", 1)], unique=True),
            IndexModel([("api_keys.hashed_key", 1)], sparse=True),
        ]


class ApiKeyToSend(ApiKeyBase):
    id: str
    user_id: str
    organization_name: str
    created_at: datetime


class UserInfo(BaseModel):
    id: str
    email: str
    is_admin: bool = False
    organization_ids: List[str] = Field(default_factory=list)
    active_organization_id: Optional[str] = None
    snooze_duration: int = 5
    preferred_workspace: Optional[str] = None


class UserProfile(BaseModel):
    id: str
    user_id: str
    organization_ids: List[str] = Field(default_factory=list)
    active_organization_id: Optional[str] = None
    is_admin: bool
    snooze_duration: int = 5
    created_at: datetime
    last_connection: Optional[datetime] = None


class UpdateUserAdmin(BaseModel):
    is_admin: bool


class UpdateUserOrganizations(BaseModel):
    """Full-replace membership update: sets a user's entire set of organizations."""

    organization_ids: List[str] = Field(default_factory=list)
    active_organization_id: Optional[str] = None


class UpdateActiveOrganization(BaseModel):
    organization_id: str


class DualAuthUserInfo(UserInfo):
    """Extended UserInfo that includes organization_ids when using API key"""

    organization_ids: List[str] = Field(default_factory=list)
    active_organization_id: Optional[str] = None
    auth_method: Literal["bearer", "api_key"]
    api_key_type: Optional[Literal["mockup", "data", "smart_pen"]] = None
    api_key_title: Optional[str] = None
