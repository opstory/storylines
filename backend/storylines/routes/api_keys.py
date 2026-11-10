from fastapi import APIRouter, Depends, HTTPException
from storylines.utils.dual_auth import verify_api_key_management_access
from storylines.utils.api_keys import ApiKeyCreation, create_api_key_async, validate_api_key_payload
from storylines.models.user import ApiKeyToSend, DualAuthUserInfo
from storylines.services.database_service import OrganizationService, UserService

router = APIRouter()


@router.get("/api-keys", tags=["API Keys", "API Key Access"])
async def api_get_api_keys(
    userInfo: DualAuthUserInfo = Depends(verify_api_key_management_access),
) -> list[ApiKeyToSend]:
    # Get all keys for this user from the database
    api_keys_list = await UserService.get_api_keys(userInfo.id)
    if not api_keys_list:
        return []

    api_keys_response: list[ApiKeyToSend] = []
    for key in api_keys_list:
        # Get the organization/workspace names for each key, when it has one
        organization = None
        if key.organization_id:
            organization = await OrganizationService.get_organization_by_id(key.organization_id)
        workspace = None
        if key.workspace_id and key.organization_id:
            workspace = await OrganizationService.get_workspace_by_id(key.organization_id, key.workspace_id)

        # Convert to response model
        api_keys_response.append(
            ApiKeyToSend(
                id=key.id,
                title=key.title,
                user_id=key.user_id,
                key_preview=key.key_preview,
                level=key.level,
                organization_id=key.organization_id,
                workspace_id=key.workspace_id,
                organization_name=organization.name if organization else None,
                workspace_name=workspace.name if workspace else None,
                created_at=key.created_at,
            )
        )

    return api_keys_response


@router.post("/api-keys", tags=["API Keys", "API Key Access"])
async def api_create_api_key(
    api_key_data: ApiKeyCreation,
    userInfo: DualAuthUserInfo = Depends(verify_api_key_management_access),
) -> str:
    try:
        validate_api_key_payload(api_key_data)
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))

    if api_key_data.level == "admin":
        if userInfo.auth_method == "api_key":
            # Otherwise a leaked admin key could keep copying itself
            raise HTTPException(status_code=403, detail="An API key cannot create admin-level keys")
        if not userInfo.is_admin:
            raise HTTPException(status_code=403, detail="Only admins can create admin-level keys")

    if api_key_data.organization_id and api_key_data.organization_id not in userInfo.organization_ids:
        raise HTTPException(status_code=403, detail="You are not a member of this organization")

    if api_key_data.level == "workspace":
        # Raises 404 if the workspace doesn't exist or isn't in this organization
        await OrganizationService.get_workspace_by_id(api_key_data.organization_id, api_key_data.workspace_id)

    # Generate a structured token
    structured_token = await create_api_key_async(api_key_data, userInfo.id)
    return structured_token


@router.delete("/api-keys/{key_id}", tags=["API Keys", "API Key Access"])
async def api_delete_api_key(
    key_id: str,
    userInfo: DualAuthUserInfo = Depends(verify_api_key_management_access),
) -> None:
    # Delete the key using the database service
    await UserService.delete_api_key(userInfo.id, key_id)
