from typing import Optional

from beanie import init_beanie
from motor.motor_asyncio import AsyncIOMotorClient, AsyncIOMotorDatabase
from storylines.models.card import Card
from storylines.models.organization import Organization
from storylines.models.workspace import Workspace
from storylines.models.user import User
from storylines.models.storyline import Storyline
from storylines.models.attachment import Attachment
from storylines.models.audit_log import AuditLog
from storylines.models.completed_passing import CompletedPassing
from storylines.models.page import Page
from storylines.utils.config import get_config
from storylines.utils.logging_config import get_logger

logger = get_logger(__name__)


class DatabaseManager:
    client: AsyncIOMotorClient | None = None
    database: AsyncIOMotorDatabase | None = None


db_manager = DatabaseManager()


async def connect_to_mongo(extra_document_models: Optional[list[type]] = None):
    """Connects to MongoDB and initializes Beanie with the core models and the edition's extra ones."""
    config = get_config()
    mongodb_url = config.get("mongodb", "URL")
    database_name = config.get("mongodb", "DATABASE")

    # Create Motor client
    db_manager.client = AsyncIOMotorClient(mongodb_url)
    db_manager.database = db_manager.client[database_name]

    # Initialize Beanie with the document models
    connection_info = f"{mongodb_url.split('@')[-1]}/{database_name}"
    logger.info(f"Connecting to MongoDB at {connection_info}")
    await init_beanie(
        database=db_manager.database,
        document_models=[
            Card,
            Organization,
            Workspace,
            User,
            Storyline,
            Attachment,
            AuditLog,
            CompletedPassing,
            Page,
            *(extra_document_models or []),
        ],
    )

    # Rebuild models to resolve forward references after all models are loaded
    Workspace.model_rebuild()

    # Ensure default organization exists
    await ensure_default_data()

    logger.info(" - Connected to MongoDB server successfully.")


async def close_mongo_connection():
    """Close database connection"""
    if db_manager.client:
        db_manager.client.close()


def get_database() -> AsyncIOMotorDatabase:
    """Get the current database instance"""
    if db_manager.database is None:
        raise RuntimeError("Database not initialized. Call connect_to_mongo() first.")
    return db_manager.database


async def ensure_default_data():
    """Ensure default organization and workspaces exist"""
    from storylines.services.database_service import OrganizationService

    # Ensure a default organization exists
    await OrganizationService.ensure_default_organization()
