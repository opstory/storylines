from beanie import init_beanie
from motor.motor_asyncio import AsyncIOMotorClient, AsyncIOMotorDatabase
from models.card import Card
from models.organization import Organization
from models.workspace import Workspace
from models.user import User
from models.storyline import Storyline
from models.attachment import Attachment
from models.audit_log import AuditLog
from models.completed_passing import CompletedPassing
from models.page import Page
from utils.config import get_config
from utils.logging_config import get_logger

logger = get_logger(__name__)


class DatabaseManager:
    client: AsyncIOMotorClient | None = None
    database: AsyncIOMotorDatabase | None = None


db_manager = DatabaseManager()


async def connect_to_mongo():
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
    from services.database_service import OrganizationService

    # Ensure a default organization exists
    await OrganizationService.ensure_default_organization()
