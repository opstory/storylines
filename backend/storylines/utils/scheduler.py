from apscheduler.schedulers.asyncio import AsyncIOScheduler
from apscheduler.triggers.interval import IntervalTrigger
from storylines.services.cleanup_service import CleanupService
from storylines.utils.logging_config import get_logger

logger = get_logger(__name__)


class SchedulerService:
    def __init__(self):
        self.scheduler = AsyncIOScheduler()
        self.cleanup_service = CleanupService()

    def start_scheduler(self):
        """Start the background scheduler"""
        try:
            # Schedule cleanup every hour
            self.scheduler.add_job(
                func=self.cleanup_service.cleanup_expired_deleted_cards,
                trigger=IntervalTrigger(hours=12),
                id="cleanup_deleted_cards",
                name="Cleanup expired deleted cards",
                replace_existing=True,
            )

            self.scheduler.start()
            logger.info(" - Background scheduler started successfully")

        except Exception as e:
            logger.error(f"Failed to start scheduler: {str(e)}")
            raise

    def stop_scheduler(self):
        """Stop the background scheduler"""
        try:
            if self.scheduler.running:
                self.scheduler.shutdown()
                logger.info("Background scheduler stopped")
        except Exception as e:
            logger.error(f"Error stopping scheduler: {str(e)}")

    async def run_cleanup_now(self):
        """Manually trigger cleanup (for testing)"""
        try:
            await self.cleanup_service.cleanup_expired_deleted_cards()
        except Exception as e:
            logger.error(f"Manual cleanup failed: {str(e)}")
            raise


# Global scheduler instance
scheduler_service = SchedulerService()
