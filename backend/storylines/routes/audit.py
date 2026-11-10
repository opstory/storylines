from fastapi import APIRouter, Depends, HTTPException
from typing import List, Optional
from storylines.utils.auth import verify_token
from storylines.models.user import UserInfo
from storylines.models.audit_log import AuditLogResponse
from storylines.services.audit_service import AuditService
from storylines.services.database_service import CardService, OrganizationService
from storylines.utils.websocket_manager import websocket_manager
from pydantic import BaseModel

router = APIRouter()


@router.get(
    "/organizations/{organization_id}/workspaces/{workspace_id}/" "cards/{card_id}/audit",
    tags=["Audit"],
)
async def api_get_card_audit_logs(
    organization_id: str,
    workspace_id: str,
    card_id: str,
    limit: Optional[int] = 50,
    user_info: UserInfo = Depends(verify_token),
) -> List[AuditLogResponse]:
    """Get audit logs for a specific card"""

    # Verify the card exists and belongs to the specified workspace/org
    card = await CardService.get_card_by_id(card_id)
    if not card or card.workspace_id != workspace_id or card.organization_id != organization_id:
        raise HTTPException(status_code=404, detail="Card not found")

    # Get audit logs
    audit_logs = await AuditService.get_card_audit_logs(card_id, limit)

    # Mark card as read if it was unread
    if card.is_unread:
        organization = await OrganizationService.get_organization_by_id(organization_id)
        workspace = await OrganizationService.get_workspace_by_id(organization_id, workspace_id)

        # Update card to mark as read
        card.is_unread = False
        await card.save()

        # Send WebSocket update
        updated_card_response = card.to_response(organization.name, workspace.name)
        await websocket_manager.send_update_card_event(updated_card_response, organization_id)

    return [audit_log.to_response() for audit_log in audit_logs]


class CommentCreation(BaseModel):
    comment: str


@router.post(
    "/organizations/{organization_id}/workspaces/{workspace_id}/" "cards/{card_id}/comments",
    tags=["Audit"],
)
async def api_add_comment(
    organization_id: str,
    workspace_id: str,
    card_id: str,
    comment_data: CommentCreation,
    user_info: UserInfo = Depends(verify_token),
) -> AuditLogResponse:
    """Add a comment to a card (creates an audit log entry)"""

    # Verify the card exists and belongs to the specified workspace/org
    card = await CardService.get_card_by_id(card_id)
    if not card or card.workspace_id != workspace_id or card.organization_id != organization_id:
        raise HTTPException(status_code=404, detail="Card not found")

    # Validate comment content
    if not comment_data.comment.strip():
        raise HTTPException(status_code=400, detail="Comment cannot be empty")

    # Create comment audit log
    audit_log = await AuditService.log_comment_added(
        organization_id,
        workspace_id,
        card_id,
        user_info.id,
        comment_data.comment.strip(),
    )

    # Broadcast live update to all clients in the organisation
    audit_log_response = audit_log.to_response()
    await websocket_manager.send_comment_added_event(card_id, audit_log_response, organization_id)

    return audit_log_response
