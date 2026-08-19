from fastapi import APIRouter, Depends, HTTPException
from utils.auth import verify_token, UserInfo
from utils.api_keys import ApiKeyCreation, create_api_key_async, validate_api_key_payload
from models.user import ApiKeyToSend
from services.database_service import OrganizationService, UserService

router = APIRouter()


@router.get("/api-keys", tags=["API Keys"])
async def api_get_api_keys(
    userInfo: UserInfo = Depends(verify_token),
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


@router.post("/api-keys", tags=["API Keys"])
async def api_create_api_key(
    api_key_data: ApiKeyCreation,
    userInfo: UserInfo = Depends(verify_token),
) -> str:
    try:
        validate_api_key_payload(api_key_data)
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))

    if api_key_data.organization_id and api_key_data.organization_id not in userInfo.organization_ids:
        raise HTTPException(status_code=403, detail="You are not a member of this organization")

    if api_key_data.level == "workspace":
        # Raises 404 if the workspace doesn't exist or isn't in this organization
        await OrganizationService.get_workspace_by_id(api_key_data.organization_id, api_key_data.workspace_id)

    # Generate a structured token
    structured_token = await create_api_key_async(api_key_data, userInfo.id)
    return structured_token


@router.delete("/api-keys/{key_id}", tags=["API Keys"])
async def api_delete_api_key(
    key_id: str,
    userInfo: UserInfo = Depends(verify_token),
) -> None:
    # Delete the key using the database service
    await UserService.delete_api_key(userInfo.id, key_id)
