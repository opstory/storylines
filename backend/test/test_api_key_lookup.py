"""
Tests for API key creation and lookup against an in-memory MongoDB (mongomock-motor)
Location: backend/services/database_service.py (UserService.create_api_key, get_user_by_api_key)
and backend/services/migration_service.py (_remove_bcrypt_api_keys)

Secrets are hashed with SHA-256. Keys hashed with bcrypt by older versions are refused, and
removed at startup.
"""
import asyncio

import pytest
from storylines.models.user import ApiKey, User
from storylines.services.database_service import UserService
from storylines.services.migration_service import MigrationService
from storylines.utils.api_keys import ApiKeyCreation, create_api_key_async, generate_structured_token
from storylines.utils.hashing import hash_key

BCRYPT_HASH = "$2b$12$abcdefghijklmnopqrstuuJ3Uq0mGQmJ8VxRL2y0Y8x8qW1hT9Yp2"


def run_with_db(scenario):
    """Run scenario() in one event loop, against a fresh in-memory database holding user1."""
    mongomock_motor = pytest.importorskip("mongomock_motor")
    from beanie import init_beanie

    async def main():
        client = mongomock_motor.AsyncMongoMockClient()
        await init_beanie(database=client["storylines_test"], document_models=[User])
        await User(user_id="user1").insert()
        return await scenario()

    return asyncio.run(main())


async def add_key(key_id, hashed_key, user_id="user1"):
    user = await User.find_one(User.user_id == user_id)
    user.api_keys.append(
        ApiKey(id=key_id, title=key_id, level="user", user_id=user_id, hashed_key=hashed_key)
    )
    await user.save()


async def key_ids(user_id="user1"):
    user = await User.find_one(User.user_id == user_id)
    return [key.id for key in user.api_keys]


def test_a_new_key_stores_the_sha256_of_its_secret():
    async def scenario():
        token = await create_api_key_async(ApiKeyCreation(title="New", level="user"), "user1")
        user = await User.find_one(User.user_id == "user1")
        return user.api_keys[0], token.rpartition(".")[2]

    key, secret = run_with_db(scenario)
    assert key.hashed_key == hash_key(secret)
    assert key.key_preview == secret[:5]


def test_a_new_key_is_accepted_and_a_wrong_secret_refused():
    async def scenario():
        token = await create_api_key_async(ApiKeyCreation(title="New", level="user"), "user1")
        good = await UserService.get_user_by_api_key(token)
        bad = await UserService.get_user_by_api_key(token[:-1] + ("A" if token[-1] != "A" else "B"))
        return good, bad

    good, bad = run_with_db(scenario)
    assert good is not None and good[1].title == "New"
    assert bad is None


def test_a_bcrypt_key_is_refused():
    async def scenario():
        await add_key("old", BCRYPT_HASH)
        return await UserService.get_user_by_api_key(generate_structured_token("user1", "old", "secret"))

    assert run_with_db(scenario) is None


def test_the_migration_removes_only_bcrypt_keys():
    async def scenario():
        await add_key("old", BCRYPT_HASH)
        await add_key("new", hash_key("secret"))
        await User(user_id="user2").insert()
        await add_key("old2", BCRYPT_HASH, user_id="user2")
        await MigrationService._remove_bcrypt_api_keys()
        # Idempotent: a second run changes nothing
        await MigrationService._remove_bcrypt_api_keys()
        return await key_ids(), await key_ids("user2")

    assert run_with_db(scenario) == (["new"], [])
