from keycloak import KeycloakOpenID
from fastapi import HTTPException, Depends
from fastapi.security import HTTPBearer, HTTPAuthorizationCredentials
from models.user import UserInfo
from utils.config import get_config
from utils.logging_config import get_logger
from typing import Optional

logger = get_logger(__name__)


keycloak_openid: KeycloakOpenID | None = None
security = HTTPBearer(auto_error=False)

DEFAULT_NO_AUTH_USER_ID = "user@storylines.com"


def _parse_bool(value: str | bool | None, default: bool = True) -> bool:
    if value is None:
        return default
    if isinstance(value, bool):
        return value
    return str(value).strip().lower() in {"1", "true", "yes", "on"}


def is_auth_enabled() -> bool:
    config = get_config()
    auth_enabled = config.get("app", "AUTH_ENABLED", default="true")
    return _parse_bool(auth_enabled, default=True)


async def get_default_user_info() -> UserInfo:
    from models.user import User
    from services.database_service import OrganizationService
    from utils.datetime_utils import paris_now

    config = get_config()
    default_user_id = config.get(
        "app",
        "DEFAULT_USER_ID",
        default=DEFAULT_NO_AUTH_USER_ID,
    )
    default_organization = await OrganizationService.get_default_organization()
    now = paris_now()

    user = await User.find_one(User.user_id == default_user_id)
    if not user:
        user = User(
            user_id=default_user_id,
            organization_ids=[default_organization.id],
            active_organization_id=default_organization.id,
            is_admin=True,
            last_connection=now,
        )
        await user.insert()
    else:
        if not user.organization_ids:
            user.organization_ids = [default_organization.id]
        if not user.active_organization_id:
            user.active_organization_id = default_organization.id
        user.is_admin = True
        user.last_connection = now
        user.updated_at = now
        await user.save()

    return UserInfo(
        id=user.user_id,
        email=user.user_id,
        is_admin=user.is_admin,
        organization_ids=user.organization_ids,
        active_organization_id=user.active_organization_id,
        snooze_duration=user.snooze_duration,
        preferred_workspace=user.preferred_workspace,
    )


def setup_keycloak():
    global keycloak_openid
    if not is_auth_enabled():
        keycloak_openid = None
        logger.info("Authentication disabled, skipping Keycloak setup")
        return

    # Fetch configuration values
    config = get_config()
    KEYCLOAK_URL = config.get("keycloak", "URL")
    KEYCLOAK_REALM = config.get("keycloak", "REALM")
    KEYCLOAK_CLIENT_ID = config.get("keycloak", "CLIENT_ID")
    DEFAULT_ADMIN_USERNAME = config.get(
        "app",
        "DEFAULT_ADMIN_USERNAME",
        default=None,
    )

    logger.info("Setting up Keycloak connection")
    logger.info(f" - Keycloak URL: {KEYCLOAK_URL}")
    logger.info(f" - Realm: {KEYCLOAK_REALM}")
    logger.info(f" - Client ID: {KEYCLOAK_CLIENT_ID}")
    admin_username = DEFAULT_ADMIN_USERNAME if DEFAULT_ADMIN_USERNAME else "[Not Set]"
    logger.info(f" - Default Admin Username: {admin_username}")

    keycloak_openid = KeycloakOpenID(
        server_url=KEYCLOAK_URL,
        client_id=KEYCLOAK_CLIENT_ID,
        realm_name=KEYCLOAK_REALM,
        verify=True,
        custom_headers={"scope": "openid"},
    )

    # Get the OpenID configuration
    try:
        openid_config = keycloak_openid.well_known()
        logger.info(" - Successfully connected to Keycloak")
        auth_endpoint = openid_config["authorization_endpoint"]
        logger.info(f"   - Auth endpoint: {auth_endpoint}")
    except Exception as e:
        logger.error(f" - Failed to connect to Keycloak: {e}")
        raise e


async def verify_token(
    credentials: Optional[HTTPAuthorizationCredentials] = Depends(security),
) -> UserInfo:
    if not is_auth_enabled():
        return await get_default_user_info()

    # Check if the token is in the session
    token = credentials.credentials if credentials else None
    if not token:
        raise HTTPException(status_code=401, detail="Token is missing")

    # Verify the token with Keycloak
    user_info = await get_user_from_token(token)
    if not user_info:
        raise HTTPException(status_code=401, detail="Invalid token")

    return user_info


async def get_user_from_token(token: str | None) -> UserInfo | None:
    if not is_auth_enabled():
        return await get_default_user_info()

    if not token:
        return None

    if not keycloak_openid:
        raise HTTPException(status_code=500, detail="Keycloak not configured")
    try:
        from models.user import User
        from utils.datetime_utils import paris_now

        keycloak_user_info = keycloak_openid.userinfo(token)
        email = keycloak_user_info.get("email", "")
        user_id = email if email else keycloak_user_info["preferred_username"]

        # Get user from database to check admin status
        user = await User.find_one(User.user_id == user_id)
        is_admin = user.is_admin if user else False

        # Check if user matches the default admin username from config
        config = get_config()
        default_admin_username = config.get(
            "app",
            "DEFAULT_ADMIN_USERNAME",
            default=None,
        )
        if default_admin_username and user_id == default_admin_username:
            is_admin = True

        # Create user if doesn't exist
        if not user:
            user = User(
                user_id=user_id,
                organization_ids=[],
                active_organization_id=None,
                is_admin=is_admin,
                last_connection=paris_now(),
            )
            await user.insert()
        else:
            # Update admin status if needed
            if is_admin and not user.is_admin:
                user.is_admin = True

            # Update last_connection timestamp
            user.last_connection = paris_now()
            await user.save()

        user_info = UserInfo(
            id=user_id,
            email=email,
            is_admin=is_admin,
            organization_ids=user.organization_ids,
            active_organization_id=user.active_organization_id,
            snooze_duration=user.snooze_duration,
            preferred_workspace=user.preferred_workspace,
        )
        return user_info
    except Exception as e:
        logger.error(f"Error fetching user info: {e}")
        return None


async def verify_admin(
    user_info: UserInfo = Depends(verify_token),
) -> UserInfo:
    """Dependency to verify that the user is an admin"""
    if not user_info.is_admin:
        raise HTTPException(status_code=403, detail="Admin access required")
    return user_info
