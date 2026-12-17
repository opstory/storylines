from typing import Any, Dict, Optional

from bson import ObjectId

from storylines.models.card import Card
from storylines.models.storyline import Storyline
from storylines.models.user import User
from storylines.models.workspace import Workspace
from storylines.utils.logging_config import get_logger

logger = get_logger(__name__)


class MigrationService:
    """
    One-shot data migrations executed at application boot.

    Every migration must be idempotent: it runs on every boot and is expected
    to be a no-op once the data is already in its target shape.
    """

    @staticmethod
    async def run_migrations() -> None:
        logger.info("Running data migrations...")
        await MigrationService._rename_note_card_type_to_info()
        await MigrationService._rename_obsolete_card_status_to_expired()
        await MigrationService._rename_obsolete_status_in_dynamic_collections()
        await MigrationService._migrate_organization_id_to_membership()
        await MigrationService._migrate_api_key_type_to_level()
        await MigrationService._remove_deleted_cards_from_storylines()
        await MigrationService._backfill_storyline_closed_at()
        await MigrationService._remove_bcrypt_api_keys()
        logger.info("Data migrations complete.")

    @staticmethod
    async def _rename_note_card_type_to_info() -> None:
        """Card type "note" was renamed to "info" when todo cards were introduced."""
        # Cards created before the "type" field existed have no type at all.
        # A `None` match covers both a null value and a missing field.
        renamed = await MigrationService._set_card_field(match={"type": "note"}, field="type", value="info")
        renamed += await MigrationService._set_card_field(match={"type": None}, field="type", value="info")

        if renamed:
            logger.info(f" - Migrated {renamed} card(s) of type 'note' to 'info'.")

    @staticmethod
    async def _rename_obsolete_card_status_to_expired() -> None:
        """Card status "obsolete" was renamed to "expired" when todo cards were introduced."""
        renamed = await MigrationService._set_card_field(
            match={"status": "obsolete"}, field="status", value="expired"
        )

        if renamed:
            logger.info(f" - Migrated {renamed} card(s) of status 'obsolete' to 'expired'.")

    @staticmethod
    async def _rename_obsolete_status_in_dynamic_collections() -> None:
        """
        Dynamic collections select cards by status, so any collection still
        filtering on "obsolete" would silently stop matching anything.
        """
        result = await Workspace.get_motor_collection().update_many(
            {"collections.filters.status": "obsolete"},
            {"$set": {"collections.$[collection].filters.status.$[status]": "expired"}},
            array_filters=[
                {"collection.filters.status": "obsolete"},
                {"status": "obsolete"},
            ],
        )

        if result.modified_count:
            logger.info(
                f" - Migrated the 'obsolete' status filter of {result.modified_count} "
                "workspace(s) dynamic collections to 'expired'."
            )

    @staticmethod
    async def _migrate_organization_id_to_membership() -> None:
        """
        Users used to belong to a single organization (`organization_id`).
        They can now belong to several (`organization_ids`), with one of
        them selected as `active_organization_id`.
        """
        assigned = await User.get_motor_collection().update_many(
            {
                "organization_id": {"$exists": True, "$ne": None},
                "organization_ids": {"$exists": False},
            },
            [
                {
                    "$set": {
                        "organization_ids": ["$organization_id"],
                        "active_organization_id": "$organization_id",
                    }
                },
                {"$unset": "organization_id"},
            ],
        )
        unassigned = await User.get_motor_collection().update_many(
            {"organization_ids": {"$exists": False}},
            [
                {"$set": {"organization_ids": [], "active_organization_id": None}},
                {"$unset": "organization_id"},
            ],
        )

        migrated = assigned.modified_count + unassigned.modified_count
        if migrated:
            logger.info(f" - Migrated {migrated} user(s) from a single organization_id to organization_ids.")

    @staticmethod
    async def _migrate_api_key_type_to_level() -> None:
        """
        API keys used to have a `type` (mockup/data/smart_pen) label and were
        always implicitly scoped to a single organization. They now have a
        `level` (user/organization/workspace) instead, so every pre-existing
        key - which already always had an organization_id - becomes an
        "organization"-level key. `$mergeObjects` puts the "organization"
        default first so any key that already has a level (created after
        this migration shipped) keeps it, in case old and new keys are mixed
        in the same user's list.
        """
        result = await User.get_motor_collection().update_many(
            # A plain "api_keys.level": {"$exists": False} would only match
            # when NONE of a user's keys have a level - $elemMatch is needed
            # to catch a user whose keys are a mix of old and new shapes.
            {"api_keys": {"$elemMatch": {"level": {"$exists": False}}}},
            [
                {
                    "$set": {
                        "api_keys": {
                            "$map": {
                                "input": "$api_keys",
                                "as": "key",
                                "in": {"$mergeObjects": [{"level": "organization"}, "$$key"]},
                            }
                        }
                    }
                },
                {"$unset": "api_keys.type"},
            ],
        )

        if result.modified_count:
            logger.info(f" - Migrated {result.modified_count} user(s) API keys from 'type' to 'level'.")

    @staticmethod
    async def _remove_deleted_cards_from_storylines() -> None:
        """
        Deleting a card used to leave its id in the storylines' card_ids, which
        made every later update of those storylines fail card validation.
        Drop any card id that no longer exists in the storyline's workspace.
        """
        cleaned = 0
        async for storyline in Storyline.get_motor_collection().find({"card_ids.0": {"$exists": True}}):
            object_ids = [ObjectId(cid) for cid in storyline["card_ids"] if ObjectId.is_valid(cid)]
            existing = {
                str(doc["_id"])
                async for doc in Card.get_motor_collection().find(
                    {"_id": {"$in": object_ids}, "workspace_id": storyline["workspace_id"]},
                    {"_id": 1},
                )
            }
            kept = [cid for cid in storyline["card_ids"] if cid in existing]
            if len(kept) != len(storyline["card_ids"]):
                await Storyline.get_motor_collection().update_one(
                    {"_id": storyline["_id"]}, {"$set": {"card_ids": kept}}
                )
                cleaned += 1

        if cleaned:
            logger.info(f" - Removed deleted card ids from {cleaned} storyline(s).")

    @staticmethod
    async def _backfill_storyline_closed_at() -> None:
        """
        Storylines closed before closed_at existed have no closing date. Their last
        update is the best estimate left: usually the closing itself, unless the
        storyline was edited after being closed.
        """
        result = await Storyline.get_motor_collection().update_many(
            {"closed": True, "closed_at": None},
            [{"$set": {"closed_at": "$updated_at"}}],
        )

        if result.modified_count:
            logger.info(f" - Backfilled closed_at on {result.modified_count} closed storyline(s).")

    @staticmethod
    async def _remove_bcrypt_api_keys() -> None:
        """
        API key secrets used to be hashed with bcrypt, which took about a second per request on
        a small CPU. They are now hashed with SHA-256, and a bcrypt hash can't be converted (the
        secret isn't stored), so those keys can no longer be used: remove them, their owners
        create new ones. bcrypt hashes start with "$2" ("$2b$12$..."), SHA-256 ones are hex.
        """
        result = await User.get_motor_collection().update_many(
            {"api_keys.hashed_key": {"$regex": r"^\$2"}},
            {"$pull": {"api_keys": {"hashed_key": {"$regex": r"^\$2"}}}},
        )

        if result.modified_count:
            logger.info(f" - Removed the bcrypt-hashed API keys of {result.modified_count} user(s).")

    @staticmethod
    async def _set_card_field(match: Dict[str, Optional[str]], field: str, value: Any) -> int:
        """
        Rewrite a field on every card matching `match`, in both places cards live:
        the "cards" collection, and the soft-deleted copies embedded in
        "workspaces.deleted_cards" (which are validated as Cards on every read).
        """
        cards_result = await Card.get_motor_collection().update_many(match, {"$set": {field: value}})

        # $elemMatch keeps this a no-op on workspaces with no (matching) deleted
        # cards, so the positional update never hits a missing array path.
        workspaces_result = await Workspace.get_motor_collection().update_many(
            {"deleted_cards": {"$elemMatch": match}},
            {"$set": {f"deleted_cards.$[deleted].{field}": value}},
            array_filters=[{f"deleted.{key}": expected for key, expected in match.items()}],
        )

        return cards_result.modified_count + workspaces_result.modified_count
