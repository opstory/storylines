from fastapi import APIRouter, Depends
from utils.auth import UserInfo, verify_token
from services.database_service import StorylineService
from models.storyline import (
    StorylineCreation,
    StorylineUpdate,
    StorylineResponse,
)

router = APIRouter()


# Storylines
@router.post(
    "/organizations/{organization_id}/workspaces/{workspace_id}/storylines",
    response_model=StorylineResponse,
    tags=["Storylines"],
)
async def create_storyline(
    organization_id: str,
    workspace_id: str,
    storyline_data: StorylineCreation,
    user_info: UserInfo = Depends(verify_token),
):
    """Create a new storyline in a workspace."""
    return await StorylineService.create_storyline(storyline_data, workspace_id, organization_id)


@router.put(
    "/organizations/{organization_id}/workspaces/{workspace_id}/storylines/{storyline_id}",  # noqa: E501
    response_model=StorylineResponse,
    tags=["Storylines"],
)
async def update_storyline(
    organization_id: str,
    workspace_id: str,
    storyline_id: str,
    storyline_data: StorylineUpdate,
    user_info: UserInfo = Depends(verify_token),
):
    """Update a storyline."""
    return await StorylineService.update_storyline(
        storyline_id, storyline_data, workspace_id, organization_id
    )


@router.delete(
    "/organizations/{organization_id}/workspaces/{workspace_id}/storylines/{storyline_id}",  # noqa: E501
    tags=["Storylines"],
)
async def delete_storyline(
    organization_id: str,
    workspace_id: str,
    storyline_id: str,
    user_info: UserInfo = Depends(verify_token),
):
    """Delete a storyline."""
    await StorylineService.delete_storyline(storyline_id, workspace_id, organization_id)
    return {"message": "Storyline deleted successfully"}
