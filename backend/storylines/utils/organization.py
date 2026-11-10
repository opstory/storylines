from storylines.models.organization import Organization
from storylines.models.workspace import Workspace
from storylines.services.database_service import OrganizationService


async def get_organization_by_id(organization_id: str) -> Organization:
    """Get organization by ID from MongoDB"""
    return await OrganizationService.get_organization_by_id(organization_id)


async def get_workspace_by_id(organization_id: str, workspace_id: str) -> Workspace:
    """Get workspace by ID within an organization from MongoDB"""
    return await OrganizationService.get_workspace_by_id(organization_id, workspace_id)


async def get_default_organization() -> Organization:
    """Get the default organization, create if doesn't exist"""
    return await OrganizationService.ensure_default_organization()
