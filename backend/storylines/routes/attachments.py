from fastapi import APIRouter, File, UploadFile, HTTPException, Depends, Form
from fastapi.responses import StreamingResponse
from typing import List, Optional
import io
import os
from PIL import Image
from storylines.models.attachment import Attachment, AttachmentResponse
from storylines.services.database_service import CardService, OrganizationService
from storylines.services.audit_service import AuditService
from storylines.services.conversion_service import convert_document_to_pdf, is_convertible_format
from storylines.utils.minio_client import (
    upload_file,
    download_file,
    delete_file,
    THUMBNAILS_BUCKET,
)
from storylines.utils.dual_auth import verify_dual_auth, verify_user_workspace_access
from storylines.models.user import DualAuthUserInfo
from storylines.utils.websocket_manager import websocket_manager

router = APIRouter()

# File validation settings
ALLOWED_EXTENSIONS = {
    ".jpg",
    ".jpeg",
    ".png",
    ".gif",
    ".bmp",
    ".webp",
    ".pdf",
    ".doc",
    ".docx",
    ".ppt",
    ".pptx",
    ".xlsx",
    ".ods",
    ".txt",
    ".md",
    ".csv",
    ".zip",
    ".rar",
    ".mp4",
    ".mov",
    ".avi",
}
MAX_FILE_SIZE = 50 * 1024 * 1024  # 50MB
IMAGE_EXTENSIONS = {".jpg", ".jpeg", ".png", ".gif", ".bmp", ".webp"}


def create_thumbnail(image_data: bytes, max_size: tuple = (300, 300)) -> Optional[bytes]:
    """Create thumbnail from image data."""
    try:
        # Open image from bytes
        with Image.open(io.BytesIO(image_data)) as img:
            # Convert to RGB if necessary (for PNG with transparency)
            if img.mode in ("RGBA", "LA"):
                background = Image.new("RGB", img.size, (255, 255, 255))
                background.paste(img, mask=img.split()[-1] if img.mode == "RGBA" else None)
                img = background
            elif img.mode not in ("RGB", "L"):
                img = img.convert("RGB")

            # Create thumbnail
            img.thumbnail(max_size, Image.Resampling.LANCZOS)

            # Save to bytes
            thumbnail_buffer = io.BytesIO()
            img.save(thumbnail_buffer, format="JPEG", quality=85, optimize=True)
            return thumbnail_buffer.getvalue()
    except Exception as e:
        print(f"Error creating thumbnail: {e}")
        return None


@router.post("/cards/{card_id}/attachments", response_model=AttachmentResponse, tags=["Cards"])
async def upload_attachment(
    card_id: str,
    file: UploadFile = File(...),
    description: Optional[str] = Form(None),
    user_info: DualAuthUserInfo = Depends(verify_dual_auth),
):
    """Upload an attachment to a card."""

    # Verify that the card exists before processing the attachment
    card = await CardService.get_card_by_id(card_id)
    await verify_user_workspace_access(user_info, card.organization_id, card.workspace_id)

    # Validate file size
    file_content = await file.read()
    if len(file_content) > MAX_FILE_SIZE:
        raise HTTPException(status_code=413, detail="File too large. Maximum size is 50MB.")

    # Validate file extension
    file_ext = os.path.splitext(file.filename or "")[1].lower()
    if file_ext not in ALLOWED_EXTENSIONS:
        raise HTTPException(
            status_code=400,
            detail=f"File type not allowed. Allowed types: {', '.join(ALLOWED_EXTENSIONS)}",
        )

    # Check if it's an image
    is_image = file_ext in IMAGE_EXTENSIONS

    # Upload main file to MinIO
    object_key = upload_file(
        file_content,
        file.filename or "unknown",
        file.content_type or "application/octet-stream",
    )
    if not object_key:
        raise HTTPException(status_code=500, detail="Failed to upload file to storage")

    # Create thumbnail for images
    thumbnail_object_key = None
    if is_image:
        thumbnail_data = create_thumbnail(file_content)
        if thumbnail_data:
            thumbnail_object_key = upload_file(
                thumbnail_data,
                f"thumb_{file.filename}",
                "image/jpeg",
                bucket_name=THUMBNAILS_BUCKET,
            )

    # Save attachment metadata to database
    attachment = Attachment(
        card_id=card_id,
        filename=file.filename or "unknown",
        original_filename=file.filename or "unknown",
        content_type=file.content_type or "application/octet-stream",
        file_size=len(file_content),
        description=description,
        object_key=object_key,
        uploaded_by=user_info.id,
        is_image=is_image,
        thumbnail_object_key=thumbnail_object_key,
    )

    await attachment.insert()

    # Log attachment addition
    await AuditService.log_attachment_added(
        organization_id=card.organization_id,
        workspace_id=card.workspace_id,
        card_id=card_id,
        user_id=user_info.id,
        attachment_name=attachment.filename,
        attachment_id=str(attachment.id),
    )

    # Feature the first attachment added to a card automatically
    if not card.featured_attachment_id:
        card.featured_attachment_id = attachment.id
        await card.save()
        organization = await OrganizationService.get_organization_by_id(card.organization_id)
        workspace = await OrganizationService.get_workspace_by_id(card.organization_id, card.workspace_id)
        await websocket_manager.send_update_card_event(
            card.to_response(organization.name, workspace.name), card.organization_id
        )

    return attachment.to_response()


@router.get(
    "/cards/{card_id}/attachments",
    response_model=List[AttachmentResponse],
    tags=["Cards"],
)
async def get_attachments(card_id: str, user_info: DualAuthUserInfo = Depends(verify_dual_auth)):
    """Get all attachments for a card."""
    # Verify that the card exists
    card = await CardService.get_card_by_id(card_id)
    await verify_user_workspace_access(user_info, card.organization_id, card.workspace_id)

    attachments = await Attachment.find(Attachment.card_id == card_id).to_list()
    return [attachment.to_response() for attachment in attachments]


@router.get(
    "/attachments/{attachment_id}",
    response_model=AttachmentResponse,
    tags=["Attachments"],
)
async def get_attachment(attachment_id: str, user_info: DualAuthUserInfo = Depends(verify_dual_auth)):
    """Get a single attachment's metadata."""
    attachment = await Attachment.get(attachment_id)
    if not attachment:
        raise HTTPException(status_code=404, detail="Attachment not found")

    card = await CardService.get_card_by_id(attachment.card_id)
    await verify_user_workspace_access(user_info, card.organization_id, card.workspace_id)

    return attachment.to_response()


@router.get("/attachments/{attachment_id}/download", tags=["Attachments"])
async def download_attachment(attachment_id: str, user_info: DualAuthUserInfo = Depends(verify_dual_auth)):
    """Download the original attachment file."""
    # Get attachment from database
    attachment = await Attachment.get(attachment_id)
    if not attachment:
        raise HTTPException(status_code=404, detail="Attachment not found")

    card = await CardService.get_card_by_id(attachment.card_id)
    await verify_user_workspace_access(user_info, card.organization_id, card.workspace_id)

    # Download file from MinIO
    file_data = download_file(attachment.object_key)
    if not file_data:
        raise HTTPException(status_code=500, detail="Failed to download file from storage")

    # Return file as streaming response
    return StreamingResponse(
        io.BytesIO(file_data),
        media_type=attachment.content_type,
        headers={"Content-Disposition": f'attachment; filename="{attachment.original_filename}"'},
    )


@router.get("/attachments/{attachment_id}/preview", tags=["Attachments"])
async def preview_attachment(attachment_id: str, user_info: DualAuthUserInfo = Depends(verify_dual_auth)):
    """Get a previewable version of an attachment. Converts DOCX/PPTX/XLSX/ODS to PDF if needed."""
    # Get attachment from database
    attachment = await Attachment.get(attachment_id)
    if not attachment:
        raise HTTPException(status_code=404, detail="Attachment not found")

    card = await CardService.get_card_by_id(attachment.card_id)
    await verify_user_workspace_access(user_info, card.organization_id, card.workspace_id)

    # Download file from MinIO
    file_data = download_file(attachment.object_key)
    if not file_data:
        raise HTTPException(status_code=500, detail="Failed to download file from storage")

    # Check if conversion is needed
    content_type = attachment.content_type
    filename = attachment.original_filename

    if is_convertible_format(attachment.content_type):
        # Try to convert to PDF
        converted_data = convert_document_to_pdf(file_data, attachment.original_filename)
        if converted_data:
            file_data = converted_data
            content_type = "application/pdf"
            filename = os.path.splitext(filename)[0] + ".pdf"
        else:
            # If conversion fails, log a warning but still return the original file
            print(
                f"Warning: Could not convert {attachment.original_filename} to PDF. Returning original file."
            )

    # Return file as streaming response
    return StreamingResponse(
        io.BytesIO(file_data),
        media_type=content_type,
        headers={"Content-Disposition": f'inline; filename="{filename}"'},
    )


@router.get("/attachments/{attachment_id}/thumbnail", tags=["Attachments"])
async def get_thumbnail(attachment_id: str, user_info: DualAuthUserInfo = Depends(verify_dual_auth)):
    """Get thumbnail for an image attachment."""
    # Get attachment from database
    attachment = await Attachment.get(attachment_id)
    if not attachment or not attachment.thumbnail_object_key:
        raise HTTPException(status_code=404, detail="Thumbnail not found")

    card = await CardService.get_card_by_id(attachment.card_id)
    await verify_user_workspace_access(user_info, card.organization_id, card.workspace_id)

    # Download thumbnail from MinIO
    thumbnail_data = download_file(attachment.thumbnail_object_key, bucket_name=THUMBNAILS_BUCKET)
    if not thumbnail_data:
        raise HTTPException(status_code=500, detail="Failed to download thumbnail from storage")

    # Return thumbnail as streaming response
    return StreamingResponse(io.BytesIO(thumbnail_data), media_type="image/jpeg")


@router.delete("/attachments/{attachment_id}", tags=["Attachments"])
async def delete_attachment(attachment_id: str, user_info: DualAuthUserInfo = Depends(verify_dual_auth)):
    """Delete an attachment."""
    # Get attachment from database
    attachment = await Attachment.get(attachment_id)
    if not attachment:
        raise HTTPException(status_code=404, detail="Attachment not found")

    # Get card info for audit logging
    card = await CardService.get_card_by_id(attachment.card_id)
    await verify_user_workspace_access(user_info, card.organization_id, card.workspace_id)

    # Copied cards can share their object_key/thumbnail_object_key with another
    # attachment record (see CardService.copy_card_to_workspace) — only remove the
    # underlying MinIO object once no attachment record still references it.
    other_main_refs = await Attachment.find(
        Attachment.object_key == attachment.object_key,
        Attachment.id != attachment.id,
    ).count()
    if other_main_refs == 0:
        delete_file(attachment.object_key)

    if attachment.thumbnail_object_key:
        other_thumbnail_refs = await Attachment.find(
            Attachment.thumbnail_object_key == attachment.thumbnail_object_key,
            Attachment.id != attachment.id,
        ).count()
        if other_thumbnail_refs == 0:
            delete_file(attachment.thumbnail_object_key, bucket_name=THUMBNAILS_BUCKET)

    # Log attachment removal before deleting from database
    await AuditService.log_attachment_removed(
        organization_id=card.organization_id,
        workspace_id=card.workspace_id,
        card_id=attachment.card_id,
        user_id=user_info.id,
        attachment_name=attachment.filename,
        attachment_id=str(attachment.id),
    )

    # Delete from database
    await attachment.delete()

    # Clear the featured attachment reference if it pointed to the deleted attachment
    if card.featured_attachment_id == attachment.id:
        card.featured_attachment_id = None
        await card.save()
        organization = await OrganizationService.get_organization_by_id(card.organization_id)
        workspace = await OrganizationService.get_workspace_by_id(card.organization_id, card.workspace_id)
        await websocket_manager.send_update_card_event(
            card.to_response(organization.name, workspace.name), card.organization_id
        )

    return {"message": "Attachment deleted successfully"}
