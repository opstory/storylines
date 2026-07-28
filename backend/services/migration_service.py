from typing import Any, Dict, Optional

from models.card import Card
from models.workspace import Workspace
from utils.logging_config import get_logger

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
        logger.info("Data migrations complete.")

    @staticmethod
    async def _rename_note_card_type_to_info() -> None:
        """Card type "note" was renamed to "info" when todo cards were introduced."""
        # Cards created before the "type" field existed have no type at all.
        # A `None` match covers both a null value and a missing field.
        renamed = await MigrationService._set_card_field(
            match={"type": "note"}, field="type", value="info"
        )
        renamed += await MigrationService._set_card_field(
            match={"type": None}, field="type", value="info"
        )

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
