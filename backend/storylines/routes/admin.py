from fastapi import APIRouter, Depends, HTTPException, Query, Response, UploadFile, File
from fastapi.responses import StreamingResponse
from typing import List, Optional
import io
import re
from storylines.models.user import (
    User,
    UserProfile,
    UpdateUserAdmin,
    DualAuthUserInfo,
    UpdateUserOrganizations,
)
from storylines.models.workspace import WorkspaceAdmin, WorkspaceCreation, WorkspaceUpdate
from storylines.models.organization import OrganizationDisplay, Organization
from storylines.utils.dual_auth import (
    verify_admin_access,
    verify_workspace_management_access,
    verify_user_organization_access,
)
from storylines.utils.logging_config import get_logger
from storylines.utils.datetime_utils import paris_now, convert_utc_to_paris
from storylines.utils.websocket_manager import websocket_manager
from storylines.services.export_import_service import ExportImportService

logger = get_logger(__name__)

router = APIRouter()


USERS_DEFAULT_PAGE_SIZE = 50
USERS_MAX_PAGE_SIZE = 200
# Response header carrying the number of users matching the search, across all pages
USERS_TOTAL_COUNT_HEADER = "X-Total-Count"


def build_user_search_query(search: Optional[str]) -> dict:
    """Mongo filter matching users whose user_id contains `search` (case-insensitive, literal)."""
    if not search or not search.strip():
        return {}
    return {"user_id": {"$regex": re.escape(search.strip()), "$options": "i"}}


@router.get("/admin/users", response_model=List[UserProfile], tags=["Admin", "API Key Access"])
async def get_all_users(
    response: Response,
    search: Optional[str] = Query(None, description="Only users whose identifier contains this text"),
    page: int = Query(1, ge=1, description="1-based page number"),
    page_size: int = Query(USERS_DEFAULT_PAGE_SIZE, ge=1, le=USERS_MAX_PAGE_SIZE),
    admin_user: DualAuthUserInfo = Depends(verify_admin_access),
):
    """Get users, sorted by identifier and paginated - admin only.

    Without parameters, returns the first page of 50 users. The total number of
    matching users is returned in the X-Total-Count header.
    """
    try:
        query = User.find(build_user_search_query(search))
        total = await query.count()
        users = await query.sort("+user_id").skip((page - 1) * page_size).limit(page_size).to_list()
        response.headers[USERS_TOTAL_COUNT_HEADER] = str(total)

        # Convert to UserProfile format
        user_profiles = []
        for user in users:
            # For now, we'll use user_id as email since we have that info
            # In a real scenario, you might want to fetch email from Keycloak
            created_at = convert_utc_to_paris(user.created_at) or user.created_at
            user_profile = UserProfile(
                id=str(user.id),
                user_id=user.user_id,
                organization_ids=user.organization_ids,
                active_organization_id=user.active_organization_id,
                is_admin=user.is_admin,
                created_at=created_at,
                last_connection=convert_utc_to_paris(user.last_connection),
            )
            user_profiles.append(user_profile)

        return user_profiles
    except Exception as e:
        logger.error(f"Error fetching users: {e}")
        raise HTTPException(status_code=500, detail="Failed to fetch users")


@router.post("/admin/users/{user_id}", tags=["Admin", "API Key Access"])
async def create_user(
    user_id: str,
    admin_user: DualAuthUserInfo = Depends(verify_admin_access),
):
    """Create user - admin only"""
    try:
        user = await User.find_one(User.user_id == user_id)
        if not user:
            user = User(user_id=user_id)
            await user.insert()
        return user

    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"Error creating user: {e}")
        raise HTTPException(status_code=500, detail="Failed to creating user")


@router.patch("/admin/users/{user_id}/admin", tags=["Admin", "API Key Access"])
async def update_user_admin_status(
    user_id: str,
    update_data: UpdateUserAdmin,
    admin_user: DualAuthUserInfo = Depends(verify_admin_access),
):
    """Update user admin status - admin only"""
    try:
        # Find user
        user = await User.get(user_id)
        if not user:
            raise HTTPException(status_code=404, detail="User not found")

        # Check if user is the default admin
        from storylines.utils.config import get_config

        config = get_config()
        default_admin_username = config.get("app", "DEFAULT_ADMIN_USERNAME", default=None)
        if default_admin_username and user.user_id == default_admin_username and not update_data.is_admin:
            raise HTTPException(
                status_code=400,
                detail=(f"Cannot revoke admin status from " f"default admin user '{default_admin_username}'"),
            )

        # Update admin status
        user.is_admin = update_data.is_admin
        await user.save()
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"Error updating user admin status: {e}")
        raise HTTPException(status_code=500, detail="Failed to update user")


@router.patch("/admin/users/{user_id}/organizations", tags=["Admin", "API Key Access"])
async def update_user_organizations(
    user_id: str,
    assign_data: UpdateUserOrganizations,
    admin_user: DualAuthUserInfo = Depends(verify_admin_access),
):
    """Set a user's organization memberships (full replace) - admin only"""
    try:
        # Find user
        user = await User.get(user_id)
        if not user:
            raise HTTPException(status_code=404, detail="User not found")

        # Verify every requested organization exists
        from storylines.services.database_service import OrganizationService

        for organization_id in assign_data.organization_ids:
            organization = await OrganizationService.get_organization_by_id(organization_id)
            if not organization:
                raise HTTPException(status_code=404, detail=f"Organization not found: {organization_id}")

        # Determine the active organization: honor an explicit, valid choice;
        # otherwise keep the current one if it's still a member; otherwise
        # fall back to the first membership, or None if there are none left.
        if assign_data.active_organization_id is not None:
            if assign_data.active_organization_id not in assign_data.organization_ids:
                raise HTTPException(
                    status_code=400,
                    detail="active_organization_id must be one of organization_ids",
                )
            new_active_organization_id = assign_data.active_organization_id
        elif user.active_organization_id in assign_data.organization_ids:
            new_active_organization_id = user.active_organization_id
        elif assign_data.organization_ids:
            new_active_organization_id = assign_data.organization_ids[0]
        else:
            new_active_organization_id = None

        # Update organization memberships
        user.organization_ids = assign_data.organization_ids
        user.active_organization_id = new_active_organization_id
        user.updated_at = paris_now()
        await user.save()

        # Notify user via WebSocket if they're connected
        message = {
            "type": "userOrganizationUpdated",
            "data": {
                "organization_ids": user.organization_ids,
                "active_organization_id": user.active_organization_id,
            },
        }
        await websocket_manager.send_message_to_user(user.user_id, message)

        return UserProfile(
            id=str(user.id),
            user_id=user.user_id,
            organization_ids=user.organization_ids,
            active_organization_id=user.active_organization_id,
            is_admin=user.is_admin,
            created_at=convert_utc_to_paris(user.created_at) or user.created_at,
            last_connection=convert_utc_to_paris(user.last_connection),
        )
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"Error updating user organizations: {e}")
        raise HTTPException(status_code=500, detail="Failed to update user organizations")


@router.delete("/admin/users/{user_id}", tags=["Admin", "API Key Access"])
async def delete_user(
    user_id: str,
    admin_user: DualAuthUserInfo = Depends(verify_admin_access),
):
    """Delete a user - admin only"""
    try:
        # Find user
        user = await User.get(user_id)
        if not user:
            raise HTTPException(status_code=404, detail="User not found")

        # Check if user is the default admin
        from storylines.utils.config import get_config

        config = get_config()
        default_admin_username = config.get("app", "DEFAULT_ADMIN_USERNAME", default=None)
        if default_admin_username and user.user_id == default_admin_username:
            raise HTTPException(
                status_code=400,
                detail=f"Cannot delete default admin user '{default_admin_username}'",
            )

        # Delete the user
        await user.delete()
        return {"detail": "User deleted successfully"}
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"Error deleting user: {e}")
        raise HTTPException(status_code=500, detail="Failed to delete user")


# Organization admin routes
@router.get(
    "/admin/organizations", response_model=List[OrganizationDisplay], tags=["Admin", "API Key Access"]
)
async def get_all_organizations(admin_user: DualAuthUserInfo = Depends(verify_admin_access)):
    """Get all organizations - admin only"""
    from storylines.services.database_service import OrganizationService

    try:
        return await OrganizationService.get_all_organizations()
    except Exception as e:
        logger.error(f"Error fetching organizations: {e}")
        raise HTTPException(status_code=500, detail="Failed to fetch organizations")


@router.post("/admin/organizations", response_model=OrganizationDisplay, tags=["Admin", "API Key Access"])
async def create_organization(
    org_data: dict,
    admin_user: DualAuthUserInfo = Depends(verify_admin_access),
):
    """Create a new organization - admin only"""
    from storylines.services.database_service import OrganizationService

    try:
        if "name" not in org_data or not org_data["name"].strip():
            raise HTTPException(status_code=400, detail="Organization name is required")

        # Check if organization with this name already exists
        existing_org = await Organization.find_one(Organization.name == org_data["name"])
        if existing_org:
            raise HTTPException(status_code=400, detail="Organization with this name already exists")

        organization = await OrganizationService.create_organization(org_data["name"])
        return OrganizationDisplay(_id=str(organization.id), name=organization.name)
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"Error creating organization: {e}")
        raise HTTPException(status_code=500, detail="Failed to create organization")


@router.patch(
    "/admin/organizations/{org_id}", response_model=OrganizationDisplay, tags=["Admin", "API Key Access"]
)
async def update_organization(
    org_id: str,
    org_data: dict,
    admin_user: DualAuthUserInfo = Depends(verify_admin_access),
):
    """Update (rename) an organization - admin only"""
    try:
        if "name" not in org_data or not org_data["name"].strip():
            raise HTTPException(status_code=400, detail="Organization name is required")

        organization = await Organization.get(org_id)
        if not organization:
            raise HTTPException(status_code=404, detail="Organization not found")

        # Check if another organization with this name already exists
        existing_org = await Organization.find_one(Organization.name == org_data["name"])
        if existing_org and str(existing_org.id) != org_id:
            raise HTTPException(status_code=400, detail="Organization with this name already exists")

        organization.name = org_data["name"]
        await organization.save()

        return OrganizationDisplay(_id=str(organization.id), name=organization.name)
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"Error updating organization: {e}")
        # Print stack trace for debugging
        import traceback

        traceback.print_exc()
        raise HTTPException(status_code=500, detail="Failed to update organization")


@router.delete("/admin/organizations/{org_id}", tags=["Admin", "API Key Access"])
async def delete_organization(
    org_id: str,
    admin_user: DualAuthUserInfo = Depends(verify_admin_access),
):
    """Delete an organization and all its workspaces - admin only"""
    try:
        organization = await Organization.get(org_id)
        if not organization:
            raise HTTPException(status_code=404, detail="Organization not found")

        # Check if organization has any workspaces
        from storylines.models.workspace import Workspace

        workspaces = await Workspace.find(Workspace.organization_id == org_id).to_list()
        if workspaces:
            raise HTTPException(
                status_code=400,
                detail="Cannot delete organization with existing workspaces. Delete all workspaces first.",
            )

        # Delete the organization
        await organization.delete()
        return {"detail": "Organization deleted successfully"}
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"Error deleting organization: {e}")
        raise HTTPException(status_code=500, detail="Failed to delete organization")


# Workspace admin routes
@router.get("/admin/workspaces", response_model=List[WorkspaceAdmin], tags=["Admin", "API Key Access"])
async def get_all_workspaces(admin_user: DualAuthUserInfo = Depends(verify_admin_access)):
    """Get all workspaces across all organizations - admin only"""
    from storylines.services.database_service import OrganizationService

    try:
        return await OrganizationService.get_all_workspaces_admin()
    except Exception as e:
        logger.error(f"Error fetching workspaces: {e}")
        raise HTTPException(status_code=500, detail="Failed to fetch workspaces")


@router.post("/admin/workspaces", response_model=WorkspaceAdmin, tags=["Admin", "API Key Access"])
async def create_workspace(
    workspace_data: WorkspaceCreation,
    caller: DualAuthUserInfo = Depends(verify_workspace_management_access),
):
    """Create a new workspace - admins (bearer or admin-level API key) and organization-level API keys.

    An organization-level API key may only create workspaces in the organization
    it is pinned to.
    """
    from storylines.services.database_service import OrganizationService

    try:
        if not caller.is_admin:
            await verify_user_organization_access(caller, workspace_data.organization_id)

        return await OrganizationService.create_workspace_admin(workspace_data)
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"Error creating workspace: {e}")
        raise HTTPException(status_code=500, detail="Failed to create workspace")


@router.patch(
    "/admin/workspaces/{workspace_id}", response_model=WorkspaceAdmin, tags=["Admin", "API Key Access"]
)
async def update_workspace(
    workspace_id: str,
    workspace_data: WorkspaceUpdate,
    admin_user: DualAuthUserInfo = Depends(verify_admin_access),
):
    """Update a workspace - admin only"""
    from storylines.services.database_service import OrganizationService

    try:
        return await OrganizationService.update_workspace_admin(workspace_id, workspace_data)
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"Error updating workspace: {e}")
        raise HTTPException(status_code=500, detail="Failed to update workspace")


@router.delete("/admin/workspaces/{workspace_id}", tags=["Admin", "API Key Access"])
async def delete_workspace(
    workspace_id: str,
    caller: DualAuthUserInfo = Depends(verify_workspace_management_access),
):
    """Delete a workspace and all its content.

    An admin (bearer or admin-level API key) may delete any workspace; an
    organization-level API key may only delete workspaces belonging to the
    organization it is pinned to.
    """
    from storylines.services.database_service import OrganizationService

    try:
        if not caller.is_admin:
            workspace = await OrganizationService.get_workspace_by_id_any_organization(workspace_id)
            await verify_user_organization_access(caller, workspace.organization_id)

        success = await OrganizationService.delete_workspace_admin(workspace_id)
        if success:
            return {"detail": "Workspace deleted successfully"}
        else:
            raise HTTPException(status_code=404, detail="Workspace not found")
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"Error deleting workspace: {e}")
        raise HTTPException(status_code=500, detail="Failed to delete workspace")


# Export/Import admin routes
@router.get("/admin/export", tags=["Admin", "API Key Access"])
async def export_data(admin_user: DualAuthUserInfo = Depends(verify_admin_access)):
    """Export all data as a ZIP file - admin only"""
    try:
        zip_content = await ExportImportService.export_all_data()
        return StreamingResponse(
            io.BytesIO(zip_content),
            media_type="application/zip",
            headers={"Content-Disposition": 'attachment; filename="storylines_export.zip"'},
        )
    except Exception as e:
        logger.error(f"Error exporting data: {e}")
        raise HTTPException(status_code=500, detail="Failed to export data")


@router.post("/admin/import", tags=["Admin", "API Key Access"])
async def import_data(
    file: UploadFile = File(...),
    admin_user: DualAuthUserInfo = Depends(verify_admin_access),
):
    """Import data from a ZIP file - admin only"""
    try:
        # Read file content
        file_content = await file.read()

        # Validate file size (max 500MB)
        max_size = 500 * 1024 * 1024
        if len(file_content) > max_size:
            raise HTTPException(status_code=413, detail="File too large. Maximum size is 500MB.")

        # Import data
        import_summary = await ExportImportService.import_data(file_content)

        return {
            "message": "Data imported successfully",
            "summary": import_summary,
        }
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"Error importing data: {e}")
        raise HTTPException(status_code=500, detail=f"Failed to import data: {str(e)}")
