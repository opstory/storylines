from fastapi import APIRouter, Depends
from storylines.utils.auth import UserInfo
from storylines.utils.dual_auth import verify_dual_auth, verify_user_organization_access, verify_user_workspace_access
from storylines.utils.websocket_manager import websocket_manager
from storylines.services.database_service import (
    OrganizationService,
    StorylineService,
    CompletedPassingService,
    CardService,
)
from storylines.models.user import DualAuthUserInfo, User
from storylines.models.collection import Collection, CollectionCreation, CollectionUpdate
from storylines.models.workspace import WorkspaceDisplay, WorkspaceResponse
from storylines.models.organization import OrganizationDisplay
from storylines.models.completed_passing import (
    CompletedPassingCreation,
    CompletedPassingResponse,
)
from storylines.models.card import Card

router = APIRouter()


# Workspaces
@router.get(
    "/organizations/{organization_id}/workspaces",
    response_model=list[WorkspaceDisplay],
    tags=["Organizations", "API Key Access"],
)
async def api_get_organization_workspaces(
    organization_id: str, user_info: DualAuthUserInfo = Depends(verify_dual_auth)
):
    """
    Get a list of workspaces for a specific organization (display only).
    Supports both Bearer token and API key authentication.
    Returns 401 if user is not assigned to this organization or has no organization assigned.
    A workspace-level API key only ever sees the single workspace it's pinned to.
    """
    # Validate that the user has access to this organization
    await verify_user_organization_access(user_info, organization_id)
    workspaces = await OrganizationService.get_organization_workspaces(organization_id, user_info.id)

    if user_info.auth_method == "api_key" and user_info.api_key_level == "workspace":
        workspaces = [workspace for workspace in workspaces if workspace.id == user_info.api_key_workspace_id]

    return workspaces


@router.get(
    "/organizations/{organization_id}/workspaces/{workspace_id}",
    response_model=WorkspaceResponse,
    tags=["Organizations", "API Key Access"],
)
async def api_get_workspace_by_id(
    organization_id: str,
    workspace_id: str,
    user_info: UserInfo = Depends(verify_dual_auth),
):
    """
    Get a specific workspace by ID within an organization.
    Returns workspace with all cards and storylines in a single response.
    If the user doesn't have a preferred workspace, sets this workspace as their preferred one.
    """
    # Validate that the user has access to this organization and workspace
    await verify_user_workspace_access(user_info, organization_id, workspace_id)

    # Verify organization exists
    await OrganizationService.get_organization_by_id(organization_id)

    # Get the workspace to ensure it exists
    workspace = await OrganizationService.get_workspace_by_id(organization_id, workspace_id)

    # If user doesn't have a preferred workspace, set this one
    user = await User.find_one(User.user_id == user_info.id)
    if user and not user.preferred_workspace:
        user.preferred_workspace = workspace_id
        await user.save()
    if user:
        await OrganizationService.record_workspace_visit(user_info.id, workspace_id)

    # Get all cards for this workspace
    db_cards = await CardService.get_cards_by_workspace(workspace_id, organization_id)

    # Get the nb card
    card_count = await Card.find(Card.workspace_id == str(workspace.id)).count()

    # Get storylines for this workspace
    storylines = await StorylineService.get_storylines_by_workspace(workspace_id, organization_id)

    # Get completed passings for this workspace
    completed_passings = await CompletedPassingService.get_completed_passings_by_workspace(
        workspace_id, organization_id
    )

    # Convert cards to response format
    org = await OrganizationService.get_organization_by_id(organization_id)
    cards_response = [card.to_response(org.name, workspace.name) for card in db_cards]

    return WorkspaceResponse(
        _id=str(workspace.id),
        name=workspace.name,
        organization_id=workspace.organization_id,
        nb_cards=card_count,
        cards=cards_response,
        storylines=storylines,
        nb_storylines=len(storylines),
        collections=workspace.collections,
        completed_passings=[passing.model_dump() for passing in completed_passings],
        max_storylines=StorylineService.get_max_storylines(),
    )


@router.get(
    "/workspaces/{workspace_id}/organization",
    response_model=OrganizationDisplay,
    tags=["Organizations", "API Key Access"],
)
async def api_get_workspace_organization(
    workspace_id: str,
    user_info: DualAuthUserInfo = Depends(verify_dual_auth),
):
    """
    Resolve which organization owns a workspace.
    Workspace links carry no organization, so this lets a client open one while
    a different organization is active - it switches to the owning organization
    instead of requesting the workspace under the wrong one (a 404).
    Returns 404 if the workspace doesn't exist, 401/403 if the caller has no
    access to the organization that owns it.
    """
    workspace = await OrganizationService.get_workspace_by_id_any_organization(workspace_id)

    # The caller must actually have access to the organization behind the link
    await verify_user_workspace_access(user_info, workspace.organization_id, workspace_id)

    organization = await OrganizationService.get_organization_by_id(workspace.organization_id)
    return OrganizationDisplay(_id=str(organization.id), name=organization.name)


@router.get(
    "/organizations/{organization_id}/users",
    response_model=list[str],
    tags=["Organizations", "API Key Access"],
)
async def api_get_organization_users(
    organization_id: str,
    user_info: DualAuthUserInfo = Depends(verify_dual_auth),
):
    """
    List the user IDs of everyone with access to this organization.
    """
    await verify_user_organization_access(user_info, organization_id)
    users = await User.find(User.organization_ids == organization_id).to_list()
    return [user.user_id for user in users]


# Collections
@router.post(
    "/organizations/{organization_id}/workspaces/{workspace_id}/collections",
    response_model=Collection,
    tags=["Collections", "API Key Access"],
)
async def api_create_workspace_collection(
    organization_id: str,
    workspace_id: str,
    collection_data: CollectionCreation,
    user_info: UserInfo = Depends(verify_dual_auth),
):
    """
    Create a new collection in a workspace.
    """
    await verify_user_workspace_access(user_info, organization_id, workspace_id)
    new_collection = await OrganizationService.create_workspace_collection(
        organization_id, workspace_id, collection_data
    )

    # Send WebSocket notification for collection creation
    await websocket_manager.send_new_collection_event(workspace_id, new_collection, organization_id)

    return new_collection


@router.patch(
    "/organizations/{organization_id}/workspaces/{workspace_id}/collections/{collection_id}",  # noqa: E501
    response_model=Collection,
    tags=["Collections", "API Key Access"],
)
async def api_update_workspace_collection(
    organization_id: str,
    workspace_id: str,
    collection_id: str,
    collection_data: CollectionUpdate,
    user_info: UserInfo = Depends(verify_dual_auth),
):
    """
    Update a collection in a workspace.
    """
    await verify_user_workspace_access(user_info, organization_id, workspace_id)
    updated_collection = await OrganizationService.update_workspace_collection(
        organization_id, workspace_id, collection_id, collection_data
    )

    # Send WebSocket notification for collection update
    await websocket_manager.send_update_collection_event(workspace_id, updated_collection, organization_id)

    return updated_collection


@router.delete(
    "/organizations/{organization_id}/workspaces/{workspace_id}/collections/{collection_id}",
    tags=["Collections", "API Key Access"],
)
async def api_delete_workspace_collection(
    organization_id: str,
    workspace_id: str,
    collection_id: str,
    user_info: UserInfo = Depends(verify_dual_auth),
):
    """
    Delete a collection from a workspace.
    """
    await verify_user_workspace_access(user_info, organization_id, workspace_id)
    await OrganizationService.delete_workspace_collection(
        organization_id, workspace_id, collection_id, user_info.id
    )

    # Send WebSocket notification for collection deletion
    await websocket_manager.send_delete_collection_event(workspace_id, collection_id, organization_id)

    return {"detail": "Collection deleted successfully"}


# Completed Passings
@router.post(
    "/organizations/{organization_id}/workspaces/{workspace_id}/completed-passings",
    response_model=CompletedPassingResponse,
    tags=["Completed Passings", "API Key Access"],
)
async def api_create_completed_passing(
    organization_id: str,
    workspace_id: str,
    passing_data: CompletedPassingCreation,
    user_info: UserInfo = Depends(verify_dual_auth),
):
    """
    Record a completed passing with all steps status.
    """
    await verify_user_workspace_access(user_info, organization_id, workspace_id)
    passing = await CompletedPassingService.create_completed_passing(
        organization_id,
        workspace_id,
        user_info.email,
        passing_data,
    )

    # Send WebSocket notification for passing creation
    await websocket_manager.send_passing_created_event(workspace_id, passing, organization_id)

    return passing
