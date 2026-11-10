from pydantic import BaseModel, Field
from beanie import Document
from pymongo import IndexModel
from typing import List
from datetime import datetime
from storylines.utils.datetime_utils import paris_now, convert_utc_to_paris_iso


class PassingStep(BaseModel):
    """Represents a step's completion status in a passing"""

    step_id: str
    title: str
    completed: bool


class CompletedPassing(Document):
    """Record of a completed passing with all steps status"""

    workspace_id: str
    organization_id: str
    username: str
    completed_at: datetime = Field(default_factory=paris_now)
    steps: List[PassingStep] = Field(default_factory=list)

    class Settings:
        name = "completed_passings"
        indexes = [
            IndexModel([("workspace_id", 1)]),
            IndexModel([("organization_id", 1)]),
            IndexModel([("completed_at", -1)]),
        ]

    def to_response(self) -> "CompletedPassingResponse":
        """Convert to response model with timezone conversion"""
        return CompletedPassingResponse(
            _id=str(self.id),
            workspace_id=self.workspace_id,
            organization_id=self.organization_id,
            username=self.username,
            completed_at=convert_utc_to_paris_iso(self.completed_at) or "",
            steps=self.steps,
        )


class CompletedPassingResponse(BaseModel):
    """Response model for completed passing"""

    id: str = Field(alias="_id")
    workspace_id: str
    organization_id: str
    username: str
    completed_at: str
    steps: List[PassingStep]

    class Config:
        populate_by_name = True


class CompletedPassingCreation(BaseModel):
    """Input model for creating a completed passing"""

    steps: List[PassingStep]
