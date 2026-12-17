import hashlib
import hmac


def hash_key(secret: str) -> str:
    """SHA-256 of an API key secret, as stored in the database.

    A slow hash such as bcrypt protects guessable passwords; an API key secret is 32 random bytes,
    so SHA-256 is enough, and it costs microseconds on every request instead of about a second.
    """
    return hashlib.sha256(secret.encode("utf-8")).hexdigest()


def verify_hash(secret: str, hashed_key: str) -> bool:
    """Check a secret against hash_key's digest, in constant time."""
    return hmac.compare_digest(hash_key(secret), hashed_key)
