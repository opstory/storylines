import io
import json
import zipfile
from datetime import datetime
from typing import Dict, List, Any
from bson import ObjectId
from storylines.models.organization import Organization
from storylines.models.workspace import Workspace
from storylines.models.card import Card
from storylines.models.storyline import Storyline
from storylines.models.attachment import Attachment
from storylines.models.page import Page
from storylines.utils.minio_client import download_file, upload_file, ATTACHMENTS_BUCKET, THUMBNAILS_BUCKET
from storylines.utils.logging_config import get_logger

logger = get_logger(__name__)


class ExportImportService:
    """Service for exporting and importing database data with attachments."""

    @staticmethod
    async def export_all_data() -> bytes:
        """
        Export all data (organizations, workspaces, cards, storylines, attachments, pages) as a ZIP file.
        Returns the ZIP file as bytes.
        """
        try:
            # Create in-memory ZIP file
            zip_buffer = io.BytesIO()

            with zipfile.ZipFile(zip_buffer, "w", zipfile.ZIP_DEFLATED) as zip_file:
                # Export organizations
                organizations = await Organization.find_all().to_list()
                org_data = [ExportImportService._serialize_document(org) for org in organizations]
                zip_file.writestr("organizations.json", json.dumps(org_data, indent=2, default=str))

                # Export workspaces
                workspaces = await Workspace.find_all().to_list()
                workspace_data = [ExportImportService._serialize_document(ws) for ws in workspaces]
                zip_file.writestr("workspaces.json", json.dumps(workspace_data, indent=2, default=str))

                # Export cards
                cards = await Card.find_all().to_list()
                card_data = [ExportImportService._serialize_document(card) for card in cards]
                zip_file.writestr("cards.json", json.dumps(card_data, indent=2, default=str))

                # Export storylines
                storylines = await Storyline.find_all().to_list()
                storyline_data = [ExportImportService._serialize_document(sl) for sl in storylines]
                zip_file.writestr("storylines.json", json.dumps(storyline_data, indent=2, default=str))

                # Export attachments (metadata only, files separately)
                attachments = await Attachment.find_all().to_list()
                attachment_data = [ExportImportService._serialize_document(att) for att in attachments]
                zip_file.writestr("attachments.json", json.dumps(attachment_data, indent=2, default=str))

                # Export attachment files from MinIO
                await ExportImportService._export_attachment_files(zip_file, attachments)

                # Export pages
                pages = await Page.find_all().to_list()
                page_data = [ExportImportService._serialize_document(sl) for sl in pages]
                zip_file.writestr("pages.json", json.dumps(page_data, indent=2, default=str))

            zip_buffer.seek(0)
            return zip_buffer.getvalue()

        except Exception as e:
            logger.error(f"Error exporting data: {e}")
            raise

    @staticmethod
    async def import_data(zip_content: bytes) -> Dict[str, Any]:
        """
        Import data from a ZIP file exported by export_all_data().
        Clears all existing data before importing.
        Returns a summary of imported data.
        """
        try:
            import_summary = {
                "organizations": 0,
                "workspaces": 0,
                "cards": 0,
                "storylines": 0,
                "attachments": 0,
                "pages": 0,
                "errors": [],
            }

            # Clear all existing data before importing
            await ExportImportService._clear_all_data()

            zip_buffer = io.BytesIO(zip_content)

            with zipfile.ZipFile(zip_buffer, "r") as zip_file:
                # Import organizations
                if "organizations.json" in zip_file.namelist():
                    org_content = zip_file.read("organizations.json").decode("utf-8")
                    org_data = json.loads(org_content)
                    for org_dict in org_data:
                        try:
                            org = Organization(**org_dict)
                            await org.insert()
                            import_summary["organizations"] += 1
                        except Exception as e:
                            error_msg = f"Error importing organization: {e}"
                            logger.error(error_msg)
                            import_summary["errors"].append(error_msg)

                # Import workspaces
                if "workspaces.json" in zip_file.namelist():
                    ws_content = zip_file.read("workspaces.json").decode("utf-8")
                    ws_data = json.loads(ws_content)
                    for ws_dict in ws_data:
                        try:
                            workspace = Workspace(**ws_dict)
                            await workspace.insert()
                            import_summary["workspaces"] += 1
                        except Exception as e:
                            error_msg = f"Error importing workspace: {e}"
                            logger.error(error_msg)
                            import_summary["errors"].append(error_msg)

                # Import cards
                if "cards.json" in zip_file.namelist():
                    card_content = zip_file.read("cards.json").decode("utf-8")
                    card_data = json.loads(card_content)
                    for card_dict in card_data:
                        try:
                            card = Card(**card_dict)
                            await card.insert()
                            import_summary["cards"] += 1
                        except Exception as e:
                            error_msg = f"Error importing card: {e}"
                            logger.error(error_msg)
                            import_summary["errors"].append(error_msg)

                # Import storylines
                if "storylines.json" in zip_file.namelist():
                    sl_content = zip_file.read("storylines.json").decode("utf-8")
                    sl_data = json.loads(sl_content)
                    for sl_dict in sl_data:
                        try:
                            storyline = Storyline(**sl_dict)
                            await storyline.insert()
                            import_summary["storylines"] += 1
                        except Exception as e:
                            error_msg = f"Error importing storyline: {e}"
                            logger.error(error_msg)
                            import_summary["errors"].append(error_msg)

                # Import attachments (metadata and files)
                if "attachments.json" in zip_file.namelist():
                    att_content = zip_file.read("attachments.json").decode("utf-8")
                    att_data = json.loads(att_content)
                    await ExportImportService._import_attachment_files(zip_file, att_data, import_summary)

                # Import pages
                if "pages.json" in zip_file.namelist():
                    sl_content = zip_file.read("pages.json").decode("utf-8")
                    sl_data = json.loads(sl_content)
                    for sl_dict in sl_data:
                        try:
                            page = Page(**sl_dict)
                            await page.insert()
                            import_summary["pages"] += 1
                        except Exception as e:
                            error_msg = f"Error importing page: {e}"
                            logger.error(error_msg)
                            import_summary["errors"].append(error_msg)

            return import_summary

        except Exception as e:
            logger.error(f"Error importing data: {e}")
            raise

    @staticmethod
    async def _clear_all_data():
        """Clear all existing data before import."""
        try:
            logger.info("Clearing existing data before import...")

            # Delete all attachments from MinIO first
            attachments = await Attachment.find_all().to_list()
            for attachment in attachments:
                try:
                    from storylines.utils.minio_client import delete_file

                    delete_file(attachment.object_key, bucket_name=ATTACHMENTS_BUCKET)
                    if attachment.thumbnail_object_key:
                        delete_file(attachment.thumbnail_object_key, bucket_name=THUMBNAILS_BUCKET)
                except Exception as e:
                    logger.warning(f"Error deleting attachment file from MinIO: {e}")

            # Delete all database records
            await Attachment.find_all().delete()
            logger.info("Deleted all attachments")

            await Card.find_all().delete()
            logger.info("Deleted all cards")

            await Storyline.find_all().delete()
            logger.info("Deleted all storylines")

            await Workspace.find_all().delete()
            logger.info("Deleted all workspaces")

            await Organization.find_all().delete()
            logger.info("Deleted all organizations")

            await Page.find_all().delete()
            logger.info("Deleted all pages")

        except Exception as e:
            logger.error(f"Error clearing data: {e}")
            raise

    @staticmethod
    async def _export_attachment_files(zip_file: zipfile.ZipFile, attachments: List[Attachment]):
        """Export attachment files from MinIO to ZIP file."""
        try:
            for attachment in attachments:
                try:
                    # Download from MinIO
                    file_content = download_file(attachment.object_key, bucket_name=ATTACHMENTS_BUCKET)
                    if file_content:
                        # Store in ZIP with path: attachments/[object_key]
                        zip_path = f"attachments/{attachment.object_key}"
                        zip_file.writestr(zip_path, file_content)

                    # Download thumbnail if exists
                    if attachment.thumbnail_object_key:
                        thumbnail_content = download_file(
                            attachment.thumbnail_object_key, bucket_name=THUMBNAILS_BUCKET
                        )
                        if thumbnail_content:
                            zip_path = f"thumbnails/{attachment.thumbnail_object_key}"
                            zip_file.writestr(zip_path, thumbnail_content)
                except Exception as e:
                    logger.warning(f"Error exporting attachment file {attachment.object_key}: {e}")
        except Exception as e:
            logger.error(f"Error exporting attachment files: {e}")

    @staticmethod
    async def _import_attachment_files(
        zip_file: zipfile.ZipFile, attachment_data: List[Dict[str, Any]], import_summary: Dict[str, Any]
    ):
        """Import attachment files from ZIP to MinIO and save attachment records."""
        try:
            for att_dict in attachment_data:
                try:
                    original_object_key = att_dict.get("object_key")

                    # Import main attachment file
                    if original_object_key:
                        att_file_path = f"attachments/{original_object_key}"
                        if att_file_path in zip_file.namelist():
                            file_content = zip_file.read(att_file_path)
                            # Upload to MinIO
                            new_object_key = upload_file(
                                file_content,
                                att_dict.get("filename", "attachment"),
                                att_dict.get("content_type", "application/octet-stream"),
                                bucket_name=ATTACHMENTS_BUCKET,
                            )
                            if new_object_key:
                                att_dict["object_key"] = new_object_key

                    # Import thumbnail if exists
                    original_thumb_key = att_dict.get("thumbnail_object_key")
                    if original_thumb_key:
                        thumb_file_path = f"thumbnails/{original_thumb_key}"
                        if thumb_file_path in zip_file.namelist():
                            thumb_content = zip_file.read(thumb_file_path)
                            new_thumb_key = upload_file(
                                thumb_content,
                                f"thumb_{att_dict.get('filename', 'attachment')}",
                                "image/jpeg",
                                bucket_name=THUMBNAILS_BUCKET,
                            )
                            if new_thumb_key:
                                att_dict["thumbnail_object_key"] = new_thumb_key

                    # Create attachment record
                    attachment = Attachment(**att_dict)
                    await attachment.insert()
                    import_summary["attachments"] += 1

                except Exception as e:
                    error_msg = f"Error importing attachment: {e}"
                    logger.error(error_msg)
                    import_summary["errors"].append(error_msg)
        except Exception as e:
            logger.error(f"Error importing attachment files: {e}")

    @staticmethod
    def _serialize_document(doc: Any) -> Dict[str, Any]:
        """Serialize a Beanie document to a dictionary."""
        doc_dict = doc.dict()
        # Convert ObjectId and datetime to strings for JSON serialization
        for key, value in doc_dict.items():
            if isinstance(value, ObjectId):
                doc_dict[key] = str(value)
            elif isinstance(value, datetime):
                doc_dict[key] = value.isoformat()
        return doc_dict
