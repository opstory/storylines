"""
Tests for API key token generation, parsing, and creation-payload validation
Location: backend/utils/api_keys.py

Pure functions - NO database calls:
- generate_structured_token()
- parse_structured_token()
- validate_api_key_payload()
"""
import pytest
from models.user import ApiKeyBase
from utils.api_keys import (
    generate_structured_token,
    parse_structured_token,
    validate_api_key_payload,
)


class TestGenerateStructuredToken:
    """Test token generation function"""

    def test_generate_token_returns_string(self):
        """Test that generated token is a string"""
        user_id = "user_123"
        api_key_id = "key_456"
        secret = "s3cr3t"
        token = generate_structured_token(user_id, api_key_id, secret)

        assert isinstance(token, str)
        assert len(token) > 0

    def test_token_starts_with_sk_prefix(self):
        """Test that token starts with 'sk_' prefix"""
        user_id = "user_123"
        api_key_id = "key_456"
        secret = "s3cr3t"
        token = generate_structured_token(user_id, api_key_id, secret)

        assert token.startswith("sk_")

    def test_token_contains_the_secret_verbatim(self):
        """The secret must be recoverable - it's the credential"""
        user_id = "user_123"
        api_key_id = "key_456"
        secret = "s3cr3t"
        token = generate_structured_token(user_id, api_key_id, secret)

        assert token.endswith(f".{secret}")

    def test_generate_token_is_unique_each_time_with_different_secrets(self):
        """Different secrets produce different tokens"""
        user_id = "user_123"
        api_key_id = "key_456"

        token1 = generate_structured_token(user_id, api_key_id, "secret_one")
        token2 = generate_structured_token(user_id, api_key_id, "secret_two")

        assert token1 != token2

    def test_generate_token_with_long_ids(self):
        """Test token generation with long user_id and api_key_id"""
        user_id = "user_" + "x" * 100
        api_key_id = "key_" + "y" * 100
        token = generate_structured_token(user_id, api_key_id, "s3cr3t")

        assert token.startswith("sk_")
        assert len(token) > 50

    def test_generate_token_with_special_characters_in_ids(self):
        """Test token generation with special characters in IDs"""
        user_id = "user_!@#$%^&*()"
        api_key_id = "key_[]{}|;:,.<>?"
        token = generate_structured_token(user_id, api_key_id, "s3cr3t")

        assert token.startswith("sk_")
        assert len(token) > 0

    def test_generate_token_with_uuid_format_ids(self):
        """Test token generation with realistic UUID-like IDs"""
        user_id = "550e8400-e29b-41d4-a716-446655440000"
        api_key_id = "6ba7b810-9dad-11d1-80b4-00c04fd430c8"
        token = generate_structured_token(user_id, api_key_id, "s3cr3t")

        assert token.startswith("sk_")
        assert len(token) > 0


class TestParseStructuredToken:
    """Test token parsing function"""

    def test_parse_valid_token(self):
        """Test parsing a valid generated token"""
        user_id = "user_123"
        api_key_id = "key_456"
        secret = "s3cr3t"
        token = generate_structured_token(user_id, api_key_id, secret)

        result = parse_structured_token(token)

        assert result is not None
        assert len(result) == 3
        parsed_user_id, parsed_key_id, parsed_secret = result
        assert parsed_user_id == user_id
        assert parsed_key_id == api_key_id
        assert parsed_secret == secret

    def test_parse_token_without_sk_prefix(self):
        """Test parsing token without 'sk_' prefix returns None"""
        token = "invalid_token_without_prefix"
        result = parse_structured_token(token)

        assert result is None

    def test_parse_malformed_token_returns_none(self):
        """Test parsing malformed token returns None"""
        malformed_tokens = [
            "sk_invalid",
            "sk_",
            "sk_no_separator",
            "",
            "sk_a",
            "sk_payload.",  # missing secret
        ]

        for token in malformed_tokens:
            result = parse_structured_token(token)
            assert result is None

    def test_parse_token_with_invalid_base64(self):
        """Test parsing token with invalid base64 payload returns None"""
        token = "sk_!!!invalid_base64!!!.somesecret"
        result = parse_structured_token(token)

        assert result is None

    def test_parse_legacy_token_format_is_rejected(self):
        """Tokens from the old (unsigned, no-secret) format must not parse"""
        import base64
        import json

        payload = {"user_id": "user_123", "key_id": "key_456"}
        payload_json = json.dumps(payload).encode()
        payload_b64 = base64.urlsafe_b64encode(payload_json).decode()
        legacy_token = f"sk_{payload_b64}_abcd1234"

        result = parse_structured_token(legacy_token)

        assert result is None

    def test_roundtrip_generation_and_parsing(self):
        """Test that we can generate and parse multiple times correctly"""
        test_cases = [
            ("user_alice", "api_key_1", "secret_a"),
            ("user_bob", "api_key_2", "secret_b"),
            ("550e8400-e29b-41d4-a716", "6ba7b810-9dad-11d1-80b4", "secret_c"),
            ("user_with_spaces ", " api_key_with_spaces", "secret_d"),
        ]

        for user_id, api_key_id, secret in test_cases:
            token = generate_structured_token(user_id, api_key_id, secret)
            result = parse_structured_token(token)

            assert result is not None
            parsed_user_id, parsed_key_id, parsed_secret = result
            assert parsed_user_id == user_id
            assert parsed_key_id == api_key_id
            assert parsed_secret == secret

    def test_parse_token_with_multiple_underscores(self):
        """Test parsing token where IDs contain underscores"""
        user_id = "user_with_many_underscores_123"
        api_key_id = "key_with_many_underscores_456"
        token = generate_structured_token(user_id, api_key_id, "s3cr3t")

        result = parse_structured_token(token)

        assert result is not None
        parsed_user_id, parsed_key_id, parsed_secret = result
        assert parsed_user_id == user_id
        assert parsed_key_id == api_key_id
        assert parsed_secret == "s3cr3t"

    def test_parse_token_case_sensitive(self):
        """Test that parsing is case-sensitive for the prefix"""
        user_id = "user_123"
        api_key_id = "key_456"
        token = generate_structured_token(user_id, api_key_id, "s3cr3t")

        # Modify prefix to lowercase 'SK'
        modified_token = "SK_" + token[3:]
        result = parse_structured_token(modified_token)

        assert result is None

    def test_parse_token_empty_string(self):
        """Test parsing empty string"""
        result = parse_structured_token("")
        assert result is None

    def test_parse_token_none_value(self):
        """Test parsing None value"""
        # This might raise an exception, which is acceptable
        try:
            result = parse_structured_token(None)
            # If it doesn't raise, it should return None
            assert result is None
        except (TypeError, AttributeError):
            # This is also acceptable behavior
            pass


class TestTokenRoundtrip:
    """Integration tests for generation -> parsing -> validation"""

    def test_multiple_tokens_from_same_ids_differ_only_by_secret(self):
        """Same ids with different secrets parse back to their own secret"""
        user_id = "user_test_123"
        api_key_id = "key_test_456"

        tokens = [generate_structured_token(user_id, api_key_id, f"secret_{i}") for i in range(5)]

        assert len(set(tokens)) == 5
        for i, token in enumerate(tokens):
            result = parse_structured_token(token)
            assert result is not None
            parsed_user_id, parsed_key_id, parsed_secret = result
            assert parsed_user_id == user_id
            assert parsed_key_id == api_key_id
            assert parsed_secret == f"secret_{i}"

    def test_tampering_with_the_secret_is_detectable(self):
        """Swapping the secret portion of a token yields a different secret,
        so downstream hash verification rejects it"""
        user_id = "user_123"
        api_key_id = "key_456"
        token = generate_structured_token(user_id, api_key_id, "real_secret")

        forged_token = token.rsplit(".", 1)[0] + ".guessed_secret"
        result = parse_structured_token(forged_token)

        assert result is not None
        _, _, parsed_secret = result
        assert parsed_secret != "real_secret"

    def test_realistic_scenario_with_uuids(self):
        """Test realistic scenario with UUID4-style IDs"""
        import uuid
        import secrets

        user_id = str(uuid.uuid4())
        api_key_id = str(uuid.uuid4())
        secret = secrets.token_urlsafe(32)

        # Generate and parse
        token = generate_structured_token(user_id, api_key_id, secret)
        result = parse_structured_token(token)

        assert result is not None
        parsed_user_id, parsed_key_id, parsed_secret = result
        assert parsed_user_id == user_id
        assert parsed_key_id == api_key_id
        assert parsed_secret == secret


class TestValidateApiKeyPayload:
    """Test the level/organization_id/workspace_id consistency checks"""

    def test_user_level_with_no_org_or_workspace_is_valid(self):
        payload = ApiKeyBase(title="k", level="user")
        validate_api_key_payload(payload)  # should not raise

    def test_user_level_with_organization_id_is_rejected(self):
        payload = ApiKeyBase(title="k", level="user", organization_id="org1")
        with pytest.raises(ValueError):
            validate_api_key_payload(payload)

    def test_user_level_with_workspace_id_is_rejected(self):
        payload = ApiKeyBase(title="k", level="user", workspace_id="ws1")
        with pytest.raises(ValueError):
            validate_api_key_payload(payload)

    def test_organization_level_with_organization_id_is_valid(self):
        payload = ApiKeyBase(title="k", level="organization", organization_id="org1")
        validate_api_key_payload(payload)  # should not raise

    def test_organization_level_without_organization_id_is_rejected(self):
        payload = ApiKeyBase(title="k", level="organization")
        with pytest.raises(ValueError):
            validate_api_key_payload(payload)

    def test_organization_level_with_workspace_id_is_rejected(self):
        payload = ApiKeyBase(
            title="k", level="organization", organization_id="org1", workspace_id="ws1"
        )
        with pytest.raises(ValueError):
            validate_api_key_payload(payload)

    def test_workspace_level_with_organization_and_workspace_id_is_valid(self):
        payload = ApiKeyBase(
            title="k", level="workspace", organization_id="org1", workspace_id="ws1"
        )
        validate_api_key_payload(payload)  # should not raise

    def test_workspace_level_without_workspace_id_is_rejected(self):
        payload = ApiKeyBase(title="k", level="workspace", organization_id="org1")
        with pytest.raises(ValueError):
            validate_api_key_payload(payload)

    def test_workspace_level_without_organization_id_is_rejected(self):
        payload = ApiKeyBase(title="k", level="workspace", workspace_id="ws1")
        with pytest.raises(ValueError):
            validate_api_key_payload(payload)

    def test_workspace_level_with_neither_id_is_rejected(self):
        payload = ApiKeyBase(title="k", level="workspace")
        with pytest.raises(ValueError):
            validate_api_key_payload(payload)

    def test_admin_level_with_no_org_or_workspace_is_valid(self):
        payload = ApiKeyBase(title="k", level="admin")
        validate_api_key_payload(payload)  # should not raise

    def test_admin_level_with_organization_id_is_rejected(self):
        payload = ApiKeyBase(title="k", level="admin", organization_id="org1")
        with pytest.raises(ValueError):
            validate_api_key_payload(payload)

    def test_admin_level_with_workspace_id_is_rejected(self):
        payload = ApiKeyBase(title="k", level="admin", workspace_id="ws1")
        with pytest.raises(ValueError):
            validate_api_key_payload(payload)
