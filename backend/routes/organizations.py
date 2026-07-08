from fastapi import APIRouter, Depends, HTTPException
from utils.dual_auth import verify_dual_auth
from models.user import DualAuthUserInfo
from models.organization import OrganizationDisplay
from services.database_service import OrganizationService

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
    Get user's organization (display only).
    Supports both Bearer token and API key authentication.
    """

    if not user_info.organization_id:
        raise HTTPException(status_code=400, detail="User is not associated with any organization")

    print("User is associated with organization:", user_info.organization_id)

    organization = await OrganizationService.get_organization_by_id(user_info.organization_id)
    return OrganizationDisplay(_id=str(organization.id), name=organization.name)
