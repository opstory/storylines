"""
Tests for API key token generation and parsing
Location: backend/utils/api_keys.py

Pure functions - NO database calls:
- generate_structured_token()
- parse_structured_token()
"""
from utils.api_keys import generate_structured_token, parse_structured_token


class TestGenerateStructuredToken:
    """Test token generation function"""

    def test_generate_token_returns_string(self):
        """Test that generated token is a string"""
        user_id = "user_123"
        api_key_id = "key_456"
        token = generate_structured_token(user_id, api_key_id)

        assert isinstance(token, str)
        assert len(token) > 0

    def test_token_starts_with_sk_prefix(self):
        """Test that token starts with 'sk_' prefix"""
        user_id = "user_123"
        api_key_id = "key_456"
        token = generate_structured_token(user_id, api_key_id)

        assert token.startswith("sk_")

    def test_generate_token_is_unique_each_time(self):
        """Test that same inputs produce different tokens (due to random suffix)"""
        user_id = "user_123"
        api_key_id = "key_456"

        token1 = generate_structured_token(user_id, api_key_id)
        token2 = generate_structured_token(user_id, api_key_id)

        # Tokens should be different due to random suffix and random bytes
        assert token1 != token2

    def test_generate_token_with_long_ids(self):
        """Test token generation with long user_id and api_key_id"""
        user_id = "user_" + "x" * 100
        api_key_id = "key_" + "y" * 100
        token = generate_structured_token(user_id, api_key_id)

        assert token.startswith("sk_")
        assert len(token) > 50

    def test_generate_token_with_special_characters_in_ids(self):
        """Test token generation with special characters in IDs"""
        user_id = "user_!@#$%^&*()"
        api_key_id = "key_[]{}|;:,.<>?"
        token = generate_structured_token(user_id, api_key_id)

        assert token.startswith("sk_")
        assert len(token) > 0

    def test_generate_token_with_uuid_format_ids(self):
        """Test token generation with realistic UUID-like IDs"""
        user_id = "550e8400-e29b-41d4-a716-446655440000"
        api_key_id = "6ba7b810-9dad-11d1-80b4-00c04fd430c8"
        token = generate_structured_token(user_id, api_key_id)

        assert token.startswith("sk_")
        assert len(token) > 0


class TestParseStructuredToken:
    """Test token parsing function"""

    def test_parse_valid_token(self):
        """Test parsing a valid generated token"""
        user_id = "user_123"
        api_key_id = "key_456"
        token = generate_structured_token(user_id, api_key_id)

        result = parse_structured_token(token)

        assert result is not None
        assert len(result) == 2
        parsed_user_id, parsed_key_id = result
        assert parsed_user_id == user_id
        assert parsed_key_id == api_key_id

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
            "sk_just_one_part",
            "",
            "sk_a",
        ]

        for token in malformed_tokens:
            result = parse_structured_token(token)
            assert result is None

    def test_parse_token_with_invalid_base64(self):
        """Test parsing token with invalid base64 returns None"""
        token = "sk_!!!invalid_base64!!!_suffix"
        result = parse_structured_token(token)

        assert result is None

    def test_roundtrip_generation_and_parsing(self):
        """Test that we can generate and parse multiple times correctly"""
        test_cases = [
            ("user_alice", "api_key_1"),
            ("user_bob", "api_key_2"),
            ("550e8400-e29b-41d4-a716", "6ba7b810-9dad-11d1-80b4"),
            ("user_with_spaces ", " api_key_with_spaces"),
        ]

        for user_id, api_key_id in test_cases:
            token = generate_structured_token(user_id, api_key_id)
            result = parse_structured_token(token)

            assert result is not None
            parsed_user_id, parsed_key_id = result
            assert parsed_user_id == user_id
            assert parsed_key_id == api_key_id

    def test_parse_token_with_multiple_underscores(self):
        """Test parsing token where IDs contain underscores"""
        user_id = "user_with_many_underscores_123"
        api_key_id = "key_with_many_underscores_456"
        token = generate_structured_token(user_id, api_key_id)

        result = parse_structured_token(token)

        assert result is not None
        parsed_user_id, parsed_key_id = result
        assert parsed_user_id == user_id
        assert parsed_key_id == api_key_id

    def test_parse_token_case_sensitive(self):
        """Test that parsing is case-sensitive for the prefix"""
        user_id = "user_123"
        api_key_id = "key_456"
        token = generate_structured_token(user_id, api_key_id)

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

    def test_multiple_tokens_from_same_ids_parse_identically(self):
        """Test that different tokens from same IDs parse to same values"""
        user_id = "user_test_123"
        api_key_id = "key_test_456"

        # Generate multiple tokens
        tokens = [generate_structured_token(user_id, api_key_id) for _ in range(5)]

        # Each should parse to the same user_id and api_key_id
        for token in tokens:
            result = parse_structured_token(token)
            assert result is not None
            parsed_user_id, parsed_key_id = result
            assert parsed_user_id == user_id
            assert parsed_key_id == api_key_id

    def test_tokens_are_unique_despite_same_payload(self):
        """Test that tokens are unique due to random component"""
        user_id = "user_123"
        api_key_id = "key_456"

        tokens = set()
        for _ in range(10):
            token = generate_structured_token(user_id, api_key_id)
            tokens.add(token)

        # Should have 10 unique tokens
        assert len(tokens) == 10

    def test_realistic_scenario_with_uuids(self):
        """Test realistic scenario with UUID4-style IDs"""
        import uuid

        user_id = str(uuid.uuid4())
        api_key_id = str(uuid.uuid4())

        # Generate and parse
        token = generate_structured_token(user_id, api_key_id)
        result = parse_structured_token(token)

        assert result is not None
        parsed_user_id, parsed_key_id = result
        assert parsed_user_id == user_id
        assert parsed_key_id == api_key_id
