import bcrypt


def hash_key(key: str) -> str:
    # bcrypt only ever looks at the first 72 bytes of its input; recent
    # versions raise instead of truncating silently, so truncate explicitly.
    return bcrypt.hashpw(key.encode("utf-8")[:72], bcrypt.gensalt()).decode("utf-8")


def verify_hash(key: str, hashed_key: str) -> bool:
    if not hashed_key:
        raise ValueError("hashed_key must not be empty")
    try:
        return bcrypt.checkpw(key.encode("utf-8")[:72], hashed_key.encode("utf-8"))
    except ValueError:
        return False
