"""
Tests for API key access-control logic
Location: backend/utils/dual_auth.py

Covers the parts of dual-auth that need no live database: building the
DualAuthUserInfo granted by an API key, and the org/workspace access checks
for the "api_key" auth method (the "bearer" branch and the "user"-level API
key branch both fetch a User document from the database and are exercised in
integration tests instead).
"""
import asyncio
import pytest
from fastapi import HTTPException
from storylines.models.user import ApiKey, DualAuthUserInfo
from storylines.utils.dual_auth import (
    build_dual_auth_user_info_for_api_key,
    get_organization_id_for_user,
    verify_admin_access,
    verify_api_key_management_access,
    verify_workspace_management_access,
    verify_user_organization_access,
    verify_user_workspace_access,
)


def run(coro):
    return asyncio.run(coro)


def make_api_key(level, organization_id=None, workspace_id=None, title="My key"):
    return ApiKey(
        id="key1",
        title=title,
        hashed_key="hashed",
        user_id="user1",
        level=level,
        organization_id=organization_id,
        workspace_id=workspace_id,
    )


class TestBuildDualAuthUserInfoForApiKey:
    def test_user_level_key_uses_the_passed_in_organizations(self):
        api_key = make_api_key("user")
        info = build_dual_auth_user_info_for_api_key(api_key, ["org1", "org2"], "org1")

        assert info.organization_ids == ["org1", "org2"]
        assert info.active_organization_id == "org1"
        assert info.auth_method == "api_key"
        assert info.api_key_level == "user"
        assert info.api_key_workspace_id is None

    def test_user_level_key_with_no_organizations(self):
        api_key = make_api_key("user")
        info = build_dual_auth_user_info_for_api_key(api_key, [], None)

        assert info.organization_ids == []
        assert info.active_organization_id is None

    def test_organization_level_key_ignores_passed_in_organizations(self):
        api_key = make_api_key("organization", organization_id="org1")
        # Even if the caller's real memberships include other orgs, an
        # organization-level key is still pinned to its own single org.
        info = build_dual_auth_user_info_for_api_key(api_key, ["org1", "org2"], "org2")

        assert info.organization_ids == ["org1"]
        assert info.active_organization_id == "org1"
        assert info.api_key_level == "organization"
        assert info.api_key_workspace_id is None

    def test_workspace_level_key_is_pinned_to_its_org_and_workspace(self):
        api_key = make_api_key("workspace", organization_id="org1", workspace_id="ws1")
        info = build_dual_auth_user_info_for_api_key(api_key, [], None)

        assert info.organization_ids == ["org1"]
        assert info.active_organization_id == "org1"
        assert info.api_key_level == "workspace"
        assert info.api_key_workspace_id == "ws1"

    def test_admin_level_key_uses_the_passed_in_organizations(self):
        api_key = make_api_key("admin")
        info = build_dual_auth_user_info_for_api_key(api_key, ["org1", "org2"], "org1", user_is_admin=True)

        assert info.organization_ids == ["org1", "org2"]
        assert info.active_organization_id == "org1"
        assert info.api_key_level == "admin"
        assert info.is_admin is True

    def test_admin_level_key_loses_admin_when_its_owner_is_no_longer_admin(self):
        api_key = make_api_key("admin")
        info = build_dual_auth_user_info_for_api_key(api_key, ["org1"], "org1", user_is_admin=False)

        assert info.is_admin is False
        assert info.organization_ids == ["org1"]

    @pytest.mark.parametrize(
        "level,organization_id,workspace_id",
        [("user", None, None), ("organization", "org1", None), ("workspace", "org1", "ws1")],
    )
    def test_other_levels_never_grant_admin_even_for_an_admin_owner(
        self, level, organization_id, workspace_id
    ):
        api_key = make_api_key(level, organization_id=organization_id, workspace_id=workspace_id)
        info = build_dual_auth_user_info_for_api_key(api_key, ["org1"], "org1", user_is_admin=True)

        assert info.is_admin is False

    def test_title_is_carried_over(self):
        api_key = make_api_key("organization", organization_id="org1", title="Prod key")
        info = build_dual_auth_user_info_for_api_key(api_key, [], None)

        assert info.api_key_title == "Prod key"


class TestVerifyUserOrganizationAccessForApiKey:
    def test_matching_organization_is_allowed(self):
        info = DualAuthUserInfo(id="user1", email="", organization_ids=["org1"], auth_method="api_key")
        assert run(verify_user_organization_access(info, "org1")) == "org1"

    def test_non_matching_organization_is_rejected(self):
        info = DualAuthUserInfo(id="user1", email="", organization_ids=["org1"], auth_method="api_key")
        with pytest.raises(HTTPException) as exc_info:
            run(verify_user_organization_access(info, "org2"))
        assert exc_info.value.status_code == 401

    def test_user_level_key_with_multiple_organizations(self):
        info = DualAuthUserInfo(
            id="user1", email="", organization_ids=["org1", "org2"], auth_method="api_key"
        )
        assert run(verify_user_organization_access(info, "org1")) == "org1"
        assert run(verify_user_organization_access(info, "org2")) == "org2"

    def test_get_organization_id_for_user_delegates_the_same_way(self):
        info = DualAuthUserInfo(id="user1", email="", organization_ids=["org1"], auth_method="api_key")
        assert run(get_organization_id_for_user(info, "org1")) == "org1"
        with pytest.raises(HTTPException):
            run(get_organization_id_for_user(info, "org2"))


class TestVerifyUserWorkspaceAccess:
    def test_organization_level_key_can_access_any_workspace_in_its_org(self):
        info = DualAuthUserInfo(
            id="user1",
            email="",
            organization_ids=["org1"],
            auth_method="api_key",
            api_key_level="organization",
        )
        assert run(verify_user_workspace_access(info, "org1", "any-workspace")) == "any-workspace"

    def test_workspace_level_key_can_access_its_own_workspace(self):
        info = DualAuthUserInfo(
            id="user1",
            email="",
            organization_ids=["org1"],
            auth_method="api_key",
            api_key_level="workspace",
            api_key_workspace_id="ws1",
        )
        assert run(verify_user_workspace_access(info, "org1", "ws1")) == "ws1"

    def test_workspace_level_key_is_rejected_for_a_different_workspace(self):
        info = DualAuthUserInfo(
            id="user1",
            email="",
            organization_ids=["org1"],
            auth_method="api_key",
            api_key_level="workspace",
            api_key_workspace_id="ws1",
        )
        with pytest.raises(HTTPException) as exc_info:
            run(verify_user_workspace_access(info, "org1", "ws2"))
        assert exc_info.value.status_code == 403

    def test_workspace_level_key_is_rejected_for_a_different_organization(self):
        info = DualAuthUserInfo(
            id="user1",
            email="",
            organization_ids=["org1"],
            auth_method="api_key",
            api_key_level="workspace",
            api_key_workspace_id="ws1",
        )
        with pytest.raises(HTTPException) as exc_info:
            run(verify_user_workspace_access(info, "org2", "ws1"))
        assert exc_info.value.status_code == 401

    def test_user_level_key_can_access_any_workspace_in_an_allowed_org(self):
        info = DualAuthUserInfo(
            id="user1",
            email="",
            organization_ids=["org1", "org2"],
            auth_method="api_key",
            api_key_level="user",
        )
        assert run(verify_user_workspace_access(info, "org2", "any-workspace")) == "any-workspace"


class TestVerifyWorkspaceManagementAccess:
    def test_organization_level_api_key_is_allowed(self):
        info = DualAuthUserInfo(
            id="user1",
            email="",
            organization_ids=["org1"],
            auth_method="api_key",
            api_key_level="organization",
        )
        assert run(verify_workspace_management_access(info)) is info

    @pytest.mark.parametrize("level", ["user", "workspace"])
    def test_other_api_key_levels_are_rejected(self, level):
        info = DualAuthUserInfo(
            id="user1",
            email="",
            organization_ids=["org1"],
            auth_method="api_key",
            api_key_level=level,
        )
        with pytest.raises(HTTPException) as exc_info:
            run(verify_workspace_management_access(info))
        assert exc_info.value.status_code == 403

    def test_admin_bearer_token_is_allowed(self):
        info = DualAuthUserInfo(id="user1", email="a@b.c", auth_method="bearer", is_admin=True)
        assert run(verify_workspace_management_access(info)) is info

    def test_non_admin_bearer_token_is_rejected(self):
        info = DualAuthUserInfo(id="user1", email="a@b.c", auth_method="bearer", is_admin=False)
        with pytest.raises(HTTPException) as exc_info:
            run(verify_workspace_management_access(info))
        assert exc_info.value.status_code == 403

    def test_an_organization_key_may_only_manage_its_own_organization(self):
        # The dependency grants the right to manage workspaces; the organization
        # acted in is still narrowed by verify_user_organization_access.
        info = DualAuthUserInfo(
            id="user1",
            email="",
            organization_ids=["org1"],
            auth_method="api_key",
            api_key_level="organization",
        )
        run(verify_workspace_management_access(info))
        assert run(verify_user_organization_access(info, "org1")) == "org1"
        with pytest.raises(HTTPException) as exc_info:
            run(verify_user_organization_access(info, "org2"))
        assert exc_info.value.status_code == 401

    def test_admin_level_api_key_may_manage_any_organization(self):
        info = DualAuthUserInfo(
            id="user1",
            email="",
            organization_ids=["org1"],
            auth_method="api_key",
            api_key_level="admin",
            is_admin=True,
        )
        assert run(verify_workspace_management_access(info)) is info

    def test_demoted_admin_level_api_key_is_rejected(self):
        info = DualAuthUserInfo(
            id="user1",
            email="",
            organization_ids=["org1"],
            auth_method="api_key",
            api_key_level="admin",
            is_admin=False,
        )
        with pytest.raises(HTTPException) as exc_info:
            run(verify_workspace_management_access(info))
        assert exc_info.value.status_code == 403


class TestVerifyAdminAccess:
    def test_admin_bearer_token_is_allowed(self):
        info = DualAuthUserInfo(id="user1", email="a@b.c", auth_method="bearer", is_admin=True)
        assert run(verify_admin_access(info)) is info

    def test_non_admin_bearer_token_is_rejected(self):
        info = DualAuthUserInfo(id="user1", email="a@b.c", auth_method="bearer", is_admin=False)
        with pytest.raises(HTTPException) as exc_info:
            run(verify_admin_access(info))
        assert exc_info.value.status_code == 403

    def test_admin_level_api_key_is_allowed(self):
        info = DualAuthUserInfo(
            id="user1", email="", auth_method="api_key", api_key_level="admin", is_admin=True
        )
        assert run(verify_admin_access(info)) is info

    @pytest.mark.parametrize("level", ["admin", "user", "organization", "workspace"])
    def test_api_keys_without_admin_rights_are_rejected(self, level):
        # "admin" here is a key whose owner has since been demoted
        info = DualAuthUserInfo(id="user1", email="", auth_method="api_key", api_key_level=level)
        with pytest.raises(HTTPException) as exc_info:
            run(verify_admin_access(info))
        assert exc_info.value.status_code == 403


class TestVerifyApiKeyManagementAccess:
    @pytest.mark.parametrize("is_admin", [True, False])
    def test_any_bearer_token_is_allowed(self, is_admin):
        info = DualAuthUserInfo(id="user1", email="a@b.c", auth_method="bearer", is_admin=is_admin)
        assert run(verify_api_key_management_access(info)) is info

    def test_admin_level_api_key_is_allowed(self):
        info = DualAuthUserInfo(
            id="user1", email="", auth_method="api_key", api_key_level="admin", is_admin=True
        )
        assert run(verify_api_key_management_access(info)) is info

    @pytest.mark.parametrize("level", ["admin", "user", "organization", "workspace"])
    def test_api_keys_without_admin_rights_are_rejected(self, level):
        info = DualAuthUserInfo(id="user1", email="", auth_method="api_key", api_key_level=level)
        with pytest.raises(HTTPException) as exc_info:
            run(verify_api_key_management_access(info))
        assert exc_info.value.status_code == 403
