from datetime import datetime, timedelta
from storylines.utils.logging_config import get_logger
from storylines.services.database_service import OrganizationService
from storylines.models.organization import Organization
from datetime import timezone
from storylines.utils.database import get_database

logger = get_logger(__name__)


class CleanupService:
    def __init__(self):
        self.organization_service = OrganizationService()

    async def cleanup_expired_deleted_cards(self):
        """Remove deleted cards that are older than 24 hours"""
        try:
            logger.info("Starting cleanup of expired deleted cards")

            # Get current time minus 24 hours
            cutoff_time = datetime.now(timezone.utc) - timedelta(hours=24)

            # Get all organizations
            organizations = await Organization.find_all().to_list()

            total_cleaned = 0

            # Get the database directly to avoid Pydantic validation issues
            db = get_database()
            workspaces_collection = db.workspaces

            for org in organizations:
                # Find workspaces with deleted_cards for this organization
                workspaces_cursor = workspaces_collection.find(
                    {
                        "organization_id": str(org.id),
                        "deleted_cards": {"$exists": True, "$ne": []},
                    }
                )

                async for workspace_doc in workspaces_cursor:
                    deleted_cards = workspace_doc.get("deleted_cards", [])
                    if not deleted_cards:
                        continue

                    # Filter out expired deleted cards
                    original_count = len(deleted_cards)
                    filtered_cards = []

                    for card_dict in deleted_cards:
                        deleted_at = card_dict.get("deleted_at")
                        if deleted_at:
                            # Handle both datetime objects and ISO strings
                            if isinstance(deleted_at, str):
                                deleted_at = datetime.fromisoformat(deleted_at.replace("Z", "+00:00"))

                            # Ensure deleted_at is timezone-aware
                            if deleted_at.tzinfo is None:
                                deleted_at = deleted_at.replace(tzinfo=timezone.utc)
                            if deleted_at > cutoff_time:
                                filtered_cards.append(card_dict)

                    cleaned_count = original_count - len(filtered_cards)
                    if cleaned_count > 0:
                        total_cleaned += cleaned_count

                        # Update the workspace directly in the database
                        await workspaces_collection.update_one(
                            {"_id": workspace_doc["_id"]},
                            {"$set": {"deleted_cards": filtered_cards}},
                        )

                        logger.info(
                            f"Cleaned {cleaned_count} expired deleted cards "
                            f"from workspace "
                            f"{workspace_doc.get('name', 'Unknown')} "
                            f"in org {org.name}"
                        )

            logger.info(f"Cleanup completed. Total cards permanently deleted: " f"{total_cleaned}")

        except Exception as e:
            logger.error(f"Error during cleanup of expired deleted cards: {str(e)}")
            raise
