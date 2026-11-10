from fastapi import APIRouter, Depends
from storylines.utils.dual_auth import verify_dual_auth, get_organization_id_for_user, verify_user_workspace_access
from storylines.models.user import DualAuthUserInfo
from storylines.services.database_service import StorylineService
from storylines.models.storyline import (
    StorylineCreation,
    StorylineUpdate,
    StorylineResponse,
)

router = APIRouter()


# Storylines
@router.post(
    "/organizations/{organization_id}/workspaces/{workspace_id}/storylines",
    response_model=StorylineResponse,
    tags=["Storylines", "API Key Access"],
)
async def create_storyline(
    organization_id: str,
    workspace_id: str,
    storyline_data: StorylineCreation,
    user_info: DualAuthUserInfo = Depends(verify_dual_auth),
):
    """Create a new storyline in a workspace."""
    validated_org_id = await get_organization_id_for_user(user_info, organization_id)
    await verify_user_workspace_access(user_info, validated_org_id, workspace_id)
    return await StorylineService.create_storyline(storyline_data, workspace_id, validated_org_id)


@router.put(
    "/organizations/{organization_id}/workspaces/{workspace_id}/storylines/{storyline_id}",  # noqa: E501
    response_model=StorylineResponse,
    tags=["Storylines", "API Key Access"],
)
async def update_storyline(
    organization_id: str,
    workspace_id: str,
    storyline_id: str,
    storyline_data: StorylineUpdate,
    user_info: DualAuthUserInfo = Depends(verify_dual_auth),
):
    """Update a storyline.

    Only the fields that are sent are changed. `content` is free-form and replaced as a
    whole; its `text` is the Markdown summary the storyline can show instead of its cards.
    """
    validated_org_id = await get_organization_id_for_user(user_info, organization_id)
    await verify_user_workspace_access(user_info, validated_org_id, workspace_id)
    return await StorylineService.update_storyline(
        storyline_id, storyline_data, workspace_id, validated_org_id, user_info.id
    )


@router.delete(
    "/organizations/{organization_id}/workspaces/{workspace_id}/storylines/{storyline_id}",  # noqa: E501
    tags=["Storylines", "API Key Access"],
)
async def delete_storyline(
    organization_id: str,
    workspace_id: str,
    storyline_id: str,
    user_info: DualAuthUserInfo = Depends(verify_dual_auth),
):
    """Delete a storyline."""
    validated_org_id = await get_organization_id_for_user(user_info, organization_id)
    await verify_user_workspace_access(user_info, validated_org_id, workspace_id)
    await StorylineService.delete_storyline(storyline_id, workspace_id, validated_org_id, user_info.id)
    return {"message": "Storyline deleted successfully"}
