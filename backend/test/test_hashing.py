"""
Tests for hashing utilities
Location: backend/utils/hashing.py

No external dependencies needed - only bcrypt
"""
import pytest
from storylines.utils.hashing import hash_key, verify_hash


class TestHashingUtilities:
    """Test password/key hashing functions"""

    def test_hash_key_returns_string(self):
        """Test that hash_key returns a string"""
        key = "my_secret_api_key_12345"
        hashed = hash_key(key)

        assert isinstance(hashed, str)
        assert len(hashed) > 0

    def test_hash_key_produces_different_hashes(self):
        """Test that same key produces different hashes each time (bcrypt behavior)"""
        key = "my_secret_api_key_12345"
        hash1 = hash_key(key)
        hash2 = hash_key(key)

        # Bcrypt should produce different hashes each time due to salt
        assert hash1 != hash2

    def test_verify_hash_returns_true_for_valid_key(self):
        """Test that verify_hash returns True when key matches hash"""
        key = "my_secret_api_key_12345"
        hashed = hash_key(key)

        # Same key should verify successfully
        assert verify_hash(key, hashed) is True

    def test_verify_hash_returns_false_for_invalid_key(self):
        """Test that verify_hash returns False when key doesn't match"""
        key = "my_secret_api_key_12345"
        wrong_key = "different_api_key_99999"
        hashed = hash_key(key)

        # Different key should not verify
        assert verify_hash(wrong_key, hashed) is False

    def test_verify_hash_with_empty_string(self):
        """Test verify_hash with empty string"""
        key = ""
        hashed = hash_key(key)

        assert verify_hash(key, hashed) is True
        assert verify_hash("not_empty", hashed) is False

    def test_verify_hash_case_sensitive(self):
        """Test that verify_hash is case-sensitive"""
        key = "MySecretKey123"
        hashed = hash_key(key)

        assert verify_hash("mySecretKey123", hashed) is False
        assert verify_hash("MYSECRETKEY123", hashed) is False
        assert verify_hash(key, hashed) is True

    def test_hash_key_with_special_characters(self):
        """Test hashing keys with special characters"""
        key = "sk_abc123!@#$%^&*()_+-=[]{}|;:,.<>?"
        hashed = hash_key(key)

        assert verify_hash(key, hashed) is True
        assert verify_hash("sk_abc123!@#$%^&*()_+-=[]{}|;:,.<>", hashed) is False

    def test_hash_key_with_unicode_characters(self):
        """Test hashing keys with unicode characters"""
        key = "secret_key_ñ_中文_🔑"
        hashed = hash_key(key)

        assert verify_hash(key, hashed) is True
        assert verify_hash("secret_key_ñ_中文", hashed) is False

    def test_hash_key_with_long_string(self):
        """Test hashing very long strings"""
        key = "a" * 1000
        hashed = hash_key(key)

        assert verify_hash(key, hashed) is True
        # bcrypt only considers the first 72 bytes, so a key differing only
        # after that point (e.g. at the very end) is indistinguishable from
        # the original - the mismatch has to be within the first 72 bytes.
        assert verify_hash("b" + "a" * 999, hashed) is False

    def test_verify_hash_with_corrupted_hash(self):
        """Test verify_hash with invalid/corrupted hash"""
        key = "my_secret_key"
        invalid_hash = "not_a_valid_bcrypt_hash"

        # Should return False, not crash
        assert verify_hash(key, invalid_hash) is False

    def test_verify_hash_with_empty_hash(self):
        """Test verify_hash with empty hash"""
        key = "my_secret_key"

        with pytest.raises(Exception):
            verify_hash(key, "")
