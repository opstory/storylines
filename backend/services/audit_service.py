from typing import List, Optional, Dict, Any
from models.audit_log import AuditLog, AuditLogCreation, AuditActionType


class AuditService:
    @staticmethod
    async def create_audit_log(
        organization_id: str,
        workspace_id: str,
        audit_data: AuditLogCreation,
    ) -> AuditLog:
        """Create a new audit log entry"""
        audit_log = AuditLog(
            organization_id=organization_id,
            workspace_id=workspace_id,
            **audit_data.model_dump(),
        )
        await audit_log.insert()
        return audit_log

    @staticmethod
    async def get_card_audit_logs(card_id: str, limit: Optional[int] = 50) -> List[AuditLog]:
        """Get audit logs for a specific card, ordered by timestamp desc"""
        query = AuditLog.find({"card_id": card_id}).sort([("timestamp", -1)])

        if limit:
            query = query.limit(limit)

        return await query.to_list()

    @staticmethod
    async def log_card_edit(
        organization_id: str,
        workspace_id: str,
        card_id: str,
        user_id: str,
        previous_values: Dict[str, Any],
        new_values: Dict[str, Any],
        changed_fields: List[str],
    ):
        """Log a card edit with details of what changed"""
        details = {"changed_fields": changed_fields, "field_count": len(changed_fields)}

        audit_data = AuditLogCreation(
            action_type=AuditActionType.CARD_EDITED,
            card_id=card_id,
            user_id=user_id,
            details=details,
            previous_value=previous_values,
            new_value=new_values,
        )

        return await AuditService.create_audit_log(organization_id, workspace_id, audit_data)

    @staticmethod
    async def log_attachment_added(
        organization_id: str,
        workspace_id: str,
        card_id: str,
        user_id: str,
        attachment_name: str,
        attachment_id: str,
    ):
        """Log an attachment being added to a card"""
        details = {
            "attachment_name": attachment_name,
            "attachment_id": attachment_id,
        }

        audit_data = AuditLogCreation(
            action_type=AuditActionType.ATTACHMENT_ADDED,
            card_id=card_id,
            user_id=user_id,
            details=details,
        )

        return await AuditService.create_audit_log(organization_id, workspace_id, audit_data)

    @staticmethod
    async def log_attachment_removed(
        organization_id: str,
        workspace_id: str,
        card_id: str,
        user_id: str,
        attachment_name: str,
        attachment_id: str,
    ):
        """Log an attachment being removed from a card"""
        details = {
            "attachment_name": attachment_name,
            "attachment_id": attachment_id,
        }

        audit_data = AuditLogCreation(
            action_type=AuditActionType.ATTACHMENT_REMOVED,
            card_id=card_id,
            user_id=user_id,
            details=details,
        )

        return await AuditService.create_audit_log(organization_id, workspace_id, audit_data)

    @staticmethod
    async def log_reminder_change(
        organization_id: str,
        workspace_id: str,
        card_id: str,
        user_id: str,
        reminder_set: bool,
    ):
        """Log reminder being set or unset"""
        action_type = AuditActionType.REMINDER_SET if reminder_set else AuditActionType.REMINDER_UNSET

        audit_data = AuditLogCreation(
            action_type=action_type,
            card_id=card_id,
            user_id=user_id,
            details={"reminder_enabled": reminder_set},
        )

        return await AuditService.create_audit_log(organization_id, workspace_id, audit_data)

    @staticmethod
    async def log_reminder_acknowledged(
        organization_id: str,
        workspace_id: str,
        card_id: str,
        user_id: str,
    ):
        """Log reminder being marked as acknowledged (taken into consideration)"""
        audit_data = AuditLogCreation(
            action_type=AuditActionType.REMINDER_ACKNOWLEDGED,
            card_id=card_id,
            user_id=user_id,
            details={"reminder_acknowledged": True},
        )

        return await AuditService.create_audit_log(organization_id, workspace_id, audit_data)

    @staticmethod
    async def log_status_change(
        organization_id: str,
        workspace_id: str,
        card_id: str,
        user_id: str,
        new_status: str,
    ):
        """Log a card's status changing between ongoing, done and expired"""
        action_type = {
            "done": AuditActionType.MARKED_DONE,
            "ongoing": AuditActionType.MARKED_UNDONE,
            "expired": AuditActionType.MARKED_EXPIRED,
        }[new_status]

        audit_data = AuditLogCreation(
            action_type=action_type,
            card_id=card_id,
            user_id=user_id,
            details={"status": new_status},
        )

        return await AuditService.create_audit_log(organization_id, workspace_id, audit_data)

    @staticmethod
    async def clone_card_history(
        source_card_id: str,
        target_card_id: str,
        target_organization_id: str,
        target_workspace_id: str,
    ) -> None:
        """Duplicate every audit log entry of a card onto another card.

        Preserves each entry's original author (user_id) and timestamp, so the
        target card's history reads exactly like the source's up to this point.
        """
        source_logs = await AuditLog.find({"card_id": source_card_id}).sort([("timestamp", 1)]).to_list()

        for log in source_logs:
            clone = AuditLog(
                action_type=log.action_type,
                card_id=target_card_id,
                user_id=log.user_id,
                timestamp=log.timestamp,
                details=log.details,
                previous_value=log.previous_value,
                new_value=log.new_value,
                organization_id=target_organization_id,
                workspace_id=target_workspace_id,
            )
            await clone.insert()

    @staticmethod
    async def log_card_copied(
        organization_id: str,
        workspace_id: str,
        card_id: str,
        user_id: str,
        direction: str,  # "copied_to" (on the original) or "copied_from" (on the new card)
        other_organization_id: str,
        other_organization_name: str,
        other_workspace_id: str,
        other_workspace_name: str,
        other_card_id: str,
    ):
        """Log a card being copied to/from another workspace (possibly another organization)"""
        details = {
            "direction": direction,
            "other_organization_id": other_organization_id,
            "other_organization_name": other_organization_name,
            "other_workspace_id": other_workspace_id,
            "other_workspace_name": other_workspace_name,
            "other_card_id": other_card_id,
        }

        audit_data = AuditLogCreation(
            action_type=AuditActionType.CARD_COPIED,
            card_id=card_id,
            user_id=user_id,
            details=details,
        )

        return await AuditService.create_audit_log(organization_id, workspace_id, audit_data)

    @staticmethod
    async def log_comment_added(
        organization_id: str,
        workspace_id: str,
        card_id: str,
        user_id: str,
        comment_text: str,
    ):
        """Log a comment being added to a card"""
        details = {
            "comment": comment_text,
        }

        audit_data = AuditLogCreation(
            action_type=AuditActionType.COMMENT_ADDED,
            card_id=card_id,
            user_id=user_id,
            details=details,
        )

        return await AuditService.create_audit_log(organization_id, workspace_id, audit_data)

    @staticmethod
    async def log_collection_change(
        organization_id: str,
        workspace_id: str,
        card_id: str,
        user_id: str,
        previous_collection_id: Optional[str],
        previous_collection_name: Optional[str],
        new_collection_id: Optional[str],
        new_collection_name: Optional[str],
    ):
        """Log a card being moved into, out of, or between collections"""
        details = {
            "previous_collection_id": previous_collection_id,
            "previous_collection_name": previous_collection_name,
            "new_collection_id": new_collection_id,
            "new_collection_name": new_collection_name,
        }

        audit_data = AuditLogCreation(
            action_type=AuditActionType.COLLECTION_CHANGED,
            card_id=card_id,
            user_id=user_id,
            details=details,
            previous_value={"collection_id": previous_collection_id},
            new_value={"collection_id": new_collection_id},
        )

        return await AuditService.create_audit_log(organization_id, workspace_id, audit_data)

    @staticmethod
    async def log_storyline_assignment(
        organization_id: str,
        workspace_id: str,
        card_id: str,
        user_id: str,
        storyline_id: str,
        storyline_name: str,
        assigned: bool,
    ):
        """Log a card being assigned to or unassigned from a storyline"""
        action_type = (
            AuditActionType.STORYLINE_ASSIGNED if assigned else AuditActionType.STORYLINE_UNASSIGNED
        )

        audit_data = AuditLogCreation(
            action_type=action_type,
            card_id=card_id,
            user_id=user_id,
            details={"storyline_id": storyline_id, "storyline_name": storyline_name},
        )

        return await AuditService.create_audit_log(organization_id, workspace_id, audit_data)
