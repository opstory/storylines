from fastapi import HTTPException, Depends, Header
from fastapi.security import HTTPBearer, HTTPAuthorizationCredentials
from typing import List, Optional
from storylines.utils.auth import (
    get_default_user_info,
    get_user_from_token,
    is_auth_enabled,
    is_default_admin,
)
from storylines.utils.api_keys import get_user_api_key_async
from storylines.utils.logging_config import get_logger
from storylines.models.user import ApiKey, DualAuthUserInfo, User

logger = get_logger(__name__)


def build_dual_auth_user_info_for_api_key(
    user_api_key: ApiKey,
    user_organization_ids: List[str],
    user_active_organization_id: Optional[str],
    user_is_admin: bool = False,
) -> DualAuthUserInfo:
    """Assemble the DualAuthUserInfo granted by an API key.

    A "user"-level key inherits whatever organizations the underlying user
    currently belongs to (passed in, since that can change after the key was
    created). "organization" and "workspace"-level keys are pinned to the
    single organization they were created for. An "admin"-level key is scoped
    like a "user"-level key and additionally grants admin rights - but only
    while its owner is still an admin (user_is_admin, re-checked on every
    request), so demoting the owner downgrades the key to "user" level. Kept as
    a pure function (no DB access) so it can be unit tested directly.
    """
    if user_api_key.level in ("admin", "user"):
        organization_ids = user_organization_ids
        active_organization_id = user_active_organization_id
    else:
        organization_ids = [user_api_key.organization_id] if user_api_key.organization_id else []
        active_organization_id = user_api_key.organization_id

    return DualAuthUserInfo(
        id=user_api_key.user_id,
        email="",  # API keys don't have email info
        organization_ids=organization_ids,
        active_organization_id=active_organization_id,
        is_admin=user_api_key.level == "admin" and user_is_admin,
        auth_method="api_key",
        api_key_title=user_api_key.title,
        api_key_level=user_api_key.level,
        api_key_workspace_id=user_api_key.workspace_id,
    )


async def build_dual_auth_user_info_for_api_key_async(user_api_key: ApiKey) -> DualAuthUserInfo:
    """Fetch what build_dual_auth_user_info_for_api_key needs from the key owner, then build it.

    Only "user" and "admin"-level keys need the owner's current org memberships
    (and, for "admin", their current admin status) - organization/workspace-level
    keys are already pinned to a fixed org.
    """
    user_organization_ids: List[str] = []
    user_active_organization_id: Optional[str] = None
    user_is_admin = False
    if user_api_key.level in ("admin", "user"):
        user = await User.find_one(User.user_id == user_api_key.user_id)
        user_organization_ids = user.organization_ids if user else []
        user_active_organization_id = user.active_organization_id if user else None
        user_is_admin = bool(user and user.is_admin) or is_default_admin(user_api_key.user_id)

    return build_dual_auth_user_info_for_api_key(
        user_api_key, user_organization_ids, user_active_organization_id, user_is_admin
    )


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
            organization_ids=default_user.organization_ids,
            active_organization_id=default_user.active_organization_id,
            is_admin=default_user.is_admin,
            snooze_duration=default_user.snooze_duration,
            preferred_workspace=default_user.preferred_workspace,
            highlight_linked_cards=default_user.highlight_linked_cards,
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

        # Fetch the user's organization memberships from the database
        user = await User.find_one(User.user_id == user_info.id)
        user_organization_ids = user.organization_ids if user else []
        user_active_organization_id = user.active_organization_id if user else None

        return DualAuthUserInfo(
            id=user_info.id,
            email=user_info.email,
            organization_ids=user_organization_ids,
            active_organization_id=user_active_organization_id,
            is_admin=user_info.is_admin,
            snooze_duration=user_info.snooze_duration,
            preferred_workspace=user_info.preferred_workspace,
            highlight_linked_cards=user_info.highlight_linked_cards,
            auth_method="bearer",
        )

    # Handle API key authentication
    if has_api_key:
        user_api_key = await get_user_api_key_async(api_key)
        if not user_api_key:
            raise HTTPException(status_code=403, detail="Invalid API key")

        return await build_dual_auth_user_info_for_api_key_async(user_api_key)

    # This should never be reached
    raise HTTPException(
        status_code=500,
        detail="Authentication processing error",
    )


async def verify_admin_access(
    user_info: DualAuthUserInfo = Depends(verify_dual_auth),
) -> DualAuthUserInfo:
    """Authorize the admin routes, for admins and admin-level API keys.

    An API key's is_admin is only ever set for an "admin"-level key whose owner
    is still an admin (see build_dual_auth_user_info_for_api_key), so a single
    flag check covers both auth methods.
    """
    if not user_info.is_admin:
        if user_info.auth_method == "api_key":
            raise HTTPException(
                status_code=403,
                detail="An admin-level API key owned by an admin is required",
            )
        raise HTTPException(status_code=403, detail="Admin access required")
    return user_info


async def verify_api_key_management_access(
    user_info: DualAuthUserInfo = Depends(verify_dual_auth),
) -> DualAuthUserInfo:
    """Authorize the /api-keys routes, for bearer tokens and admin-level API keys.

    Any logged-in user may manage their own keys. Among API keys, only an
    "admin"-level key whose owner is still an admin qualifies. The routes
    themselves stop such a key from minting further admin-level keys.
    """
    if user_info.auth_method == "api_key" and not user_info.is_admin:
        raise HTTPException(
            status_code=403,
            detail="An admin-level API key owned by an admin is required to manage API keys",
        )
    return user_info


async def verify_workspace_management_access(
    user_info: DualAuthUserInfo = Depends(verify_dual_auth),
) -> DualAuthUserInfo:
    """Authorize creating/deleting workspaces, for admins and organization-level API keys.

    Admins qualify whether they come in with a bearer token or an admin-level
    API key. Otherwise an API key only qualifies at "organization" level: a
    "workspace" key is pinned to a single workspace and a "user" key carries no
    organization scope of its own, so neither may create or delete workspaces.

    This only decides *who* may manage workspaces - which organization a caller
    may act in is a separate check (verify_user_organization_access), so an
    organization-level key stays confined to the organization it is pinned to.
    """
    if user_info.is_admin:
        return user_info

    if user_info.auth_method == "api_key":
        if user_info.api_key_level != "organization":
            raise HTTPException(
                status_code=403,
                detail="An organization-level API key is required to manage workspaces",
            )
        return user_info

    raise HTTPException(status_code=403, detail="Admin access required")


async def get_organization_id_for_user(user_info: DualAuthUserInfo, organization_id: str) -> str:
    """
    Get the organization ID for a user, verifying they have access to it.

    A "user"-level API key may belong to several organizations (like a bearer
    token), so both auth methods are checked the same way here.
    """
    return await verify_user_organization_access(user_info, organization_id)


async def verify_user_organization_access(
    user_info: DualAuthUserInfo,
    organization_id: str,
) -> str:
    """
    Verify that a user has access to a specific organization.
    Returns the organization_id if access is granted, otherwise raises 401.

    For API keys: Check if the key's organization matches the requested
    organization.
    For bearer tokens: Check if the user is a member of this organization.
    """
    if user_info.auth_method == "api_key":
        # API keys have a specific organization
        if organization_id not in user_info.organization_ids:
            raise HTTPException(
                status_code=401,
                detail="Unauthorized access to this organization",
            )
        return organization_id

    # For bearer tokens: fetch user and check their organization memberships
    user = await User.find_one(User.user_id == user_info.id)
    if not user:
        raise HTTPException(status_code=404, detail="User not found")

    # If user has no organization memberships, return 401
    if not user.organization_ids:
        raise HTTPException(
            status_code=401,
            detail="User is not assigned to any organization",
        )

    # If the requested organization isn't one of the user's memberships, return 401
    if organization_id not in user.organization_ids:
        raise HTTPException(
            status_code=401,
            detail="Unauthorized access to this organization",
        )

    return organization_id


async def verify_user_workspace_access(
    user_info: DualAuthUserInfo,
    organization_id: str,
    workspace_id: str,
) -> str:
    """
    Verify that a user has access to a specific workspace.
    Returns the workspace_id if access is granted, otherwise raises.

    Checks organization access first, then - for a "workspace"-level API key
    only - that the requested workspace matches the one the key is pinned to.
    Bearer tokens and "admin"/"user"/"organization"-level API keys have no additional
    workspace restriction beyond their organization access.
    """
    await verify_user_organization_access(user_info, organization_id)

    if user_info.auth_method == "api_key" and user_info.api_key_level == "workspace":
        if workspace_id != user_info.api_key_workspace_id:
            raise HTTPException(
                status_code=403,
                detail="API key is not authorized for this workspace",
            )

    return workspace_id
