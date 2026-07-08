from fastapi import APIRouter, Depends
from models.user import UserInfo as UserInfoModel
from utils.auth import verify_token
from utils.dual_auth import verify_dual_auth
from utils.logging_config import get_logger
from pydantic import BaseModel

logger = get_logger(__name__)

router = APIRouter()


class UserPreferencesUpdate(BaseModel):
    snooze_duration: int | None = None
    preferred_workspace: str | None = None


@router.get("/auth/me", response_model=UserInfoModel, tags=["Auth", "API Key Access"])
async def get_current_user(current_user: UserInfoModel = Depends(verify_dual_auth)):
    """Get current user information"""
    return current_user


@router.patch("/auth/me/preferences", response_model=UserInfoModel, tags=["Auth"])
async def update_user_preferences(
    preferences: UserPreferencesUpdate,
    current_user: UserInfoModel = Depends(verify_token),
):
    """Update user preferences (snooze_duration, etc.)"""
    from models.user import User

    user = await User.find_one(User.user_id == current_user.id)
    if not user:
        from fastapi import HTTPException

        raise HTTPException(status_code=404, detail="User not found")

    # Update snooze_duration if provided
    if preferences.snooze_duration is not None:
        if preferences.snooze_duration < 1 or preferences.snooze_duration > 60:
            from fastapi import HTTPException

            raise HTTPException(status_code=400, detail="Snooze duration must be between 1 and 60 minutes")
        user.snooze_duration = preferences.snooze_duration

    # Update preferred_workspace if provided
    if preferences.preferred_workspace is not None:
        user.preferred_workspace = (
            preferences.preferred_workspace if preferences.preferred_workspace else None
        )

    await user.save()

    # Return updated user info
    updated_user_info = UserInfoModel(
        id=user.user_id,
        email=current_user.email,
        is_admin=user.is_admin,
        organization_id=user.organization_id,
        snooze_duration=user.snooze_duration,
        preferred_workspace=user.preferred_workspace,
    )
    return updated_user_info
