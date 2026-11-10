from typing import List
from fastapi import APIRouter, Depends, HTTPException
from storylines.utils.dual_auth import verify_dual_auth
from storylines.models.user import DualAuthUserInfo
from storylines.models.organization import OrganizationDisplay
from storylines.services.database_service import OrganizationService

router = APIRouter()


@router.get(
    "/userOrganization",
    response_model=OrganizationDisplay,
    tags=["Organizations", "API Key Access"],
)
async def api_get_user_organization(
    user_info: DualAuthUserInfo = Depends(verify_dual_auth),
):
    """
    Get user's currently active organization (display only).
    """

    if not user_info.active_organization_id:
        raise HTTPException(status_code=400, detail="User is not associated with any organization")

    organization = await OrganizationService.get_organization_by_id(user_info.active_organization_id)
    return OrganizationDisplay(_id=str(organization.id), name=organization.name)


@router.get(
    "/userOrganizations",
    response_model=List[OrganizationDisplay],
    tags=["Organizations", "API Key Access"],
)
async def api_get_user_organizations(
    user_info: DualAuthUserInfo = Depends(verify_dual_auth),
):
    """
    Get every organization the caller belongs to.
    """

    organizations = [
        await OrganizationService.get_organization_by_id(organization_id)
        for organization_id in user_info.organization_ids
    ]
    return [
        OrganizationDisplay(_id=str(organization.id), name=organization.name)
        for organization in organizations
        if organization
    ]
