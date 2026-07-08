from fastapi import HTTPException, Depends, Header
from fastapi.security import HTTPBearer, HTTPAuthorizationCredentials
from typing import Optional
from utils.auth import (
    get_default_user_info,
    get_user_from_token,
    is_auth_enabled,
)
from utils.api_keys import get_user_api_key_async
from utils.logging_config import get_logger
from models.user import DualAuthUserInfo, User

logger = get_logger(__name__)

security = HTTPBearer(auto_error=False)


async def verify_dual_auth(
    credentials: Optional[HTTPAuthorizationCredentials] = Depends(security),
    api_key: Optional[str] = Header(None, alias="X-API-Key"),
) -> DualAuthUserInfo:
    """
    Verify authentication using either bearer token or API key.
    Exactly one must be provided, not both.
    """
    if not is_auth_enabled():
        default_user = await get_default_user_info()
        return DualAuthUserInfo(
            id=default_user.id,
            email=default_user.email,
            organization_id=default_user.organization_id,
            is_admin=default_user.is_admin,
            snooze_duration=default_user.snooze_duration,
            preferred_workspace=default_user.preferred_workspace,
            auth_method="bearer",
        )

    has_bearer = credentials is not None
    has_api_key = api_key is not None

    # Check that exactly one auth method is provided
    if not has_bearer and not has_api_key:
        raise HTTPException(
            status_code=401,
            detail=("Authentication required. Provide either Bearer token " "or X-API-Key header."),
        )

    if has_bearer and has_api_key:
        raise HTTPException(
            status_code=400,
            detail=("Cannot use both Bearer token and API key. " "Use only one authentication method."),
        )

    # Handle Bearer token authentication
    if has_bearer:
        token = credentials.credentials
        if not token:
            raise HTTPException(
                status_code=401,
                detail="Bearer token is empty",
            )

        user_info = await get_user_from_token(token)
        if not user_info:
            raise HTTPException(status_code=401, detail="Invalid bearer token")

        # Fetch the user's assigned organization from the database
        user = await User.find_one(User.user_id == user_info.id)
        user_organization_id = user.organization_id if user else None

        return DualAuthUserInfo(
            id=user_info.id,
            email=user_info.email,
            organization_id=user_organization_id,
            is_admin=user_info.is_admin,
            snooze_duration=user_info.snooze_duration,
            preferred_workspace=user_info.preferred_workspace,
            auth_method="bearer",
        )

    # Handle API key authentication
    if has_api_key:
        user_api_key = await get_user_api_key_async(api_key)
        if not user_api_key:
            raise HTTPException(status_code=403, detail="Invalid API key")

        return DualAuthUserInfo(
            id=user_api_key.user_id,
            email="",  # API keys don't have email info
            organization_id=user_api_key.organization_id,
            auth_method="api_key",
            api_key_type=user_api_key.type,
            api_key_title=user_api_key.title,
        )

    # This should never be reached
    raise HTTPException(
        status_code=500,
        detail="Authentication processing error",
    )


async def get_organization_id_for_user(
    user_info: DualAuthUserInfo, organization_id: Optional[str] = None
) -> str:
    """
    Get the organization ID for a user based on their authentication method.
    For bearer tokens, use the provided organization_id parameter.
    For API keys, use the organization_id from the key.
    """
    if user_info.auth_method == "api_key":
        if organization_id and organization_id != user_info.organization_id:
            raise HTTPException(
                status_code=403,
                detail="API key is not authorized for this organization",
            )
        if user_info.organization_id is None:
            raise HTTPException(
                status_code=500,
                detail="API key missing organization ID",
            )
        return user_info.organization_id

    # For bearer tokens, organization_id must be provided
    if not organization_id:
        raise HTTPException(
            status_code=400,
            detail=("Organization ID is required when using bearer token " "authentication"),
        )

    return organization_id


async def verify_user_organization_access(
    user_info: DualAuthUserInfo,
    organization_id: str,
) -> str:
    """
    Verify that a user has access to a specific organization.
    Returns the organization_id if access is granted, otherwise raises 401.

    For API keys: Check if the key's organization matches the requested
    organization.
    For bearer tokens: Check if the user is assigned to this organization.
    """
    if user_info.auth_method == "api_key":
        # API keys have a specific organization
        if user_info.organization_id != organization_id:
            raise HTTPException(
                status_code=401,
                detail="Unauthorized access to this organization",
            )
        return organization_id

    # For bearer tokens: fetch user and check their organization assignment
    user = await User.find_one(User.user_id == user_info.id)
    if not user:
        raise HTTPException(status_code=404, detail="User not found")

    # If user has no organization assigned, return 401
    if user.organization_id is None:
        raise HTTPException(
            status_code=401,
            detail="User is not assigned to any organization",
        )

    # If user's organization doesn't match requested organization, return 401
    if user.organization_id != organization_id:
        raise HTTPException(
            status_code=401,
            detail="Unauthorized access to this organization",
        )

    return organization_id
