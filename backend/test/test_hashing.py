"""
Tests for hashing utilities
Location: backend/utils/hashing.py

No external dependencies needed - only hashlib
"""
from storylines.utils.hashing import hash_key, verify_hash


class TestHashingUtilities:
    """Test API key secret hashing functions"""

    def test_hash_key_returns_a_sha256_hex_digest(self):
        hashed = hash_key("my_secret_api_key_12345")

        assert isinstance(hashed, str)
        assert len(hashed) == 64
        int(hashed, 16)

    def test_hash_key_is_deterministic(self):
        """Same secret, same hash: no salt is needed for a random 32-byte secret"""
        assert hash_key("my_secret_api_key_12345") == hash_key("my_secret_api_key_12345")

    def test_verify_hash_returns_true_for_valid_key(self):
        key = "my_secret_api_key_12345"

        assert verify_hash(key, hash_key(key)) is True

    def test_verify_hash_returns_false_for_invalid_key(self):
        assert verify_hash("different_api_key_99999", hash_key("my_secret_api_key_12345")) is False

    def test_verify_hash_with_empty_string(self):
        hashed = hash_key("")

        assert verify_hash("", hashed) is True
        assert verify_hash("not_empty", hashed) is False

    def test_verify_hash_case_sensitive(self):
        key = "MySecretKey123"
        hashed = hash_key(key)

        assert verify_hash("mySecretKey123", hashed) is False
        assert verify_hash("MYSECRETKEY123", hashed) is False
        assert verify_hash(key, hashed) is True

    def test_hash_key_with_special_characters(self):
        key = "sk_abc123!@#$%^&*()_+-=[]{}|;:,.<>?"
        hashed = hash_key(key)

        assert verify_hash(key, hashed) is True
        assert verify_hash("sk_abc123!@#$%^&*()_+-=[]{}|;:,.<>", hashed) is False

    def test_hash_key_with_unicode_characters(self):
        key = "secret_key_ñ_中文_🔑"
        hashed = hash_key(key)

        assert verify_hash(key, hashed) is True
        assert verify_hash("secret_key_ñ_中文", hashed) is False

    def test_hash_key_looks_at_the_whole_secret(self):
        """Unlike bcrypt, no 72-byte limit: a difference at the very end is detected"""
        key = "a" * 1000
        hashed = hash_key(key)

        assert verify_hash(key, hashed) is True
        assert verify_hash("a" * 999 + "b", hashed) is False

    def test_verify_hash_rejects_a_bcrypt_hash(self):
        """Keys hashed with bcrypt by older versions are no longer accepted"""
        bcrypt_hash = "$2b$12$abcdefghijklmnopqrstuuJ3Uq0mGQmJ8VxRL2y0Y8x8qW1hT9Yp2"

        assert verify_hash("my_secret_key", bcrypt_hash) is False

    def test_verify_hash_with_empty_or_corrupted_hash(self):
        assert verify_hash("my_secret_key", "") is False
        assert verify_hash("my_secret_key", "not_a_valid_hash") is False
