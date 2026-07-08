from passlib.context import CryptContext

pwd_context = CryptContext(schemes=["bcrypt"], deprecated="auto")


def hash_key(key: str) -> str:
    return pwd_context.hash(key)


def verify_hash(key: str, hashed_key: str) -> bool:
    return pwd_context.verify(key, hashed_key)
