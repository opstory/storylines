import secrets
import uuid
import yaml
from datetime import datetime
from typing import List, Optional
from pathlib import Path
import pytz
from storylines.utils.datetime_utils import (
    convert_utc_to_paris,
    convert_utc_to_paris_iso,
    latest_dated,
    paris_now,
)
from bson import ObjectId
from fastapi import HTTPException
from pydantic import ValidationError
from storylines.models.card import Card, CardCreation, CardSource, CardUpdate
from storylines.models.attachment import Attachment
from storylines.models.audit_log import AuditLog
from storylines.models.page import Page
from storylines.models.organization import Organization, OrganizationDisplay
from storylines.models.collection import Collection, CollectionUpdate
from storylines.models.workspace import (
    Workspace,
    WorkspaceDisplay,
    WorkspaceAdmin,
    WorkspaceCreation,
    WorkspaceUpdate,
)
from storylines.models.storyline import (
    Storyline,
    StorylineCreation,
    StorylineUpdate,
    StorylineResponse,
)
from storylines.models.user import User, ApiKey, ApiKeyBase
from storylines.models.user import DualAuthUserInfo
from storylines.models.completed_passing import (
    CompletedPassing,
    CompletedPassingResponse,
    CompletedPassingCreation,
)
from storylines.utils.hashing import hash_key, verify_hash
from storylines.change_events import CardChange, StorylineChange, emit_card_change, emit_storyline_change
from storylines.utils.websocket_manager import websocket_manager
from storylines.utils.config import get_config
from storylines.utils.logging_config import get_logger

logger = get_logger(__name__)

# Fields of a new card reported as changed (when they have a value) to the card listeners
_CARD_CREATION_FIELDS = (
    "title",
    "description",
    "type",
    "tags",
    "collection_id",
    "content",
    "status",
    "deadline",
    "reminder_date",
)


def _created_change(card: Card, user_id: Optional[str]) -> CardChange:
    return CardChange(
        action="created",
        card_id=str(card.id),
        organization_id=card.organization_id,
        workspace_id=card.workspace_id,
        changed_fields=frozenset(
            f for f in _CARD_CREATION_FIELDS if getattr(card, f, None) not in (None, "", [], {})
        ),
        user_id=user_id,
    )


class OrganizationService:
    @staticmethod
    async def get_all_organizations() -> List[OrganizationDisplay]:
        """Get all organizations"""
        organizations = await Organization.find().to_list()
        return [OrganizationDisplay(_id=str(org.id), name=org.name) for org in organizations]

    @staticmethod
    async def get_organization_by_id(organization_id: str) -> Organization:
        """Get organization by ID"""
        try:
            organization = await Organization.get(organization_id)
        except ValidationError:
            print(f"Validation error for organization ID: {organization_id}")
            organization = None
        if not organization:
            raise HTTPException(status_code=404, detail="Organization not found")
        return organization

    @staticmethod
    async def get_organization_workspaces(
        organization_id: str,
        user_id: Optional[str] = None,
    ) -> List[WorkspaceDisplay]:
        """Get all workspaces for an organization with card and storyline counts, their latest
        card activity and, when a user is given, when that user last opened each of them"""
        # Verify organization exists
        await OrganizationService.get_organization_by_id(organization_id)

        # Get workspaces for this organization
        workspaces = await Workspace.find(Workspace.organization_id == organization_id).to_list()

        user = await User.find_one(User.user_id == user_id) if user_id else None
        visits = user.workspace_visits if user else {}

        workspace_displays = []
        for workspace in workspaces:
            workspace_id = str(workspace.id)
            card_count = await Card.find(Card.workspace_id == workspace_id).count()
            storyline_count = await Storyline.find(Storyline.workspace_id == workspace_id).count()
            open_storyline_count = await Storyline.find(
                Storyline.workspace_id == workspace_id, Storyline.closed != True  # noqa: E712
            ).count()
            last_activity = await OrganizationService.get_workspace_last_activity(workspace_id)

            workspace_displays.append(
                WorkspaceDisplay(
                    _id=workspace_id,
                    name=workspace.name,
                    organization_id=workspace.organization_id,
                    nb_cards=card_count,
                    nb_storylines=storyline_count,
                    nb_open_storylines=open_storyline_count,
                    last_modified_at=convert_utc_to_paris_iso(last_activity[0]) if last_activity else None,
                    last_modified_by=last_activity[1] if last_activity else None,
                    last_visited_at=convert_utc_to_paris_iso(visits.get(workspace_id)),
                )
            )

        return workspace_displays

    @staticmethod
    async def get_workspace_last_activity(workspace_id: str) -> Optional[tuple[datetime, Optional[str]]]:
        """Latest card activity in a workspace, as (when, by whom): the newest card creation
        (dated by its ObjectId) or audited card change, whichever is more recent.
        Storyline and collection edits, and deletions, are not tracked."""
        latest_card = (
            await Card.find(Card.workspace_id == workspace_id).sort([("_id", -1)]).limit(1).to_list()
        )
        latest_log = (
            await AuditLog.find({"workspace_id": workspace_id}).sort([("timestamp", -1)]).limit(1).to_list()
        )
        return latest_dated(
            [(card.id.generation_time, card.user_id) for card in latest_card]
            + [(log.timestamp, log.user_id) for log in latest_log]
        )

    @staticmethod
    async def record_workspace_visit(user_id: str, workspace_id: str) -> None:
        """Remember when the user last opened a workspace (atomic, so it can't clobber other user fields)"""
        await User.find_one(User.user_id == user_id).update(
            {"$set": {f"workspace_visits.{workspace_id}": datetime.now(pytz.UTC)}}
        )

    @staticmethod
    async def get_workspace_by_id(organization_id: str, workspace_id: str) -> Workspace:
        """Get workspace by ID within an organization"""
        # Make sure to check both workspace ID and organization ID
        workspace = await Workspace.get(workspace_id)

        if not workspace or workspace.organization_id != organization_id:
            raise HTTPException(status_code=404, detail="Workspace not found")
        return workspace

    @staticmethod
    async def get_workspace_by_id_any_organization(workspace_id: str) -> Workspace:
        """Get a workspace by ID without knowing which organization owns it.

        Used where the organization still has to be discovered - resolving a
        link that only carries a workspace ID, or checking which organization a
        workspace belongs to before acting on it. It performs no access check of
        its own, so callers must still verify the caller's access to
        workspace.organization_id.
        """
        try:
            workspace = await Workspace.get(workspace_id)
        except ValidationError:
            workspace = None

        if not workspace:
            raise HTTPException(status_code=404, detail="Workspace not found")
        return workspace

    @staticmethod
    async def ensure_default_organization() -> None:
        """Ensure default organizations exist, create if not"""
        config = get_config()
        config_organizations = config.get("app", "ORGANIZATIONS")

        # Load organizations from YAML file
        config_path = Path(__file__).parent.parent / config_organizations

        with open(config_path, "r", encoding="utf-8") as f:
            config = yaml.safe_load(f)

        organizations_config = config.get("organizations", [])

        # Create organizations and workspaces from config
        for org_config in organizations_config:
            org_name = org_config.get("name")

            # Check if organization already exists
            existing_org = await Organization.find_one(Organization.name == org_name)
            if existing_org:
                # Organization already exists, skip it
                continue

            workspaces = org_config.get("workspaces", [])

            # Create organization
            organization = Organization(name=org_name)
            await organization.insert()

            # Create workspaces for this organization
            for workspace_name in workspaces:
                workspace = Workspace(name=workspace_name, organization_id=str(organization.id))
                await workspace.insert()

    @staticmethod
    async def get_default_organization() -> OrganizationDisplay:
        """Get the default organization as display object, create if doesn't exist"""
        organizations = await OrganizationService.get_all_organizations()
        if len(organizations) > 0:
            organization = organizations[0]
            # Convert to OrganizationDisplay with string ID
            return OrganizationDisplay(_id=str(organization.id), name=organization.name)
        raise HTTPException(status_code=404, detail="No organizations found")

    @staticmethod
    async def create_organization(name: str) -> Organization:
        """Create a new organization"""
        organization = Organization(name=name)
        await organization.insert()

        # Create a default workspace for the new organization
        default_workspace = Workspace(name="General", organization_id=str(organization.id))
        await default_workspace.insert()

        return organization

    # Collections
    @staticmethod
    async def create_workspace_collection(organization_id: str, workspace_id: str, collection_data):
        """Create a new collection in a workspace"""
        workspace = await OrganizationService.get_workspace_by_id(organization_id, workspace_id)

        # Generate a unique ID for the collection
        collection_id = str(ObjectId())
        new_collection = Collection(
            _id=collection_id,
            name=collection_data.name,
            is_dynamic=collection_data.is_dynamic,
            filters=collection_data.filters,
        )

        workspace.collections.append(new_collection)
        await workspace.save()

        return new_collection

    @staticmethod
    async def update_workspace_collection(
        organization_id: str,
        workspace_id: str,
        collection_id: str,
        collection_data: CollectionUpdate,
    ):
        """Update a collection in a workspace"""
        workspace = await OrganizationService.get_workspace_by_id(organization_id, workspace_id)

        # Find the collection by ID
        collection = next((c for c in workspace.collections if c.id == collection_id), None)
        if not collection:
            raise HTTPException(
                status_code=404,
                detail=f"Collection with ID '{collection_id}' not found",
            )

        # Update collection
        if collection_data.name is not None:
            collection.name = collection_data.name
        if collection_data.filters is not None:
            collection.filters = collection_data.filters

        await workspace.save()
        return collection

    @staticmethod
    async def delete_workspace_collection(
        organization_id: str,
        workspace_id: str,
        collection_id: str,
        user_id: Optional[str] = None,
    ):
        """Delete a collection from a workspace"""
        # Import here to avoid circular imports
        from storylines.services.audit_service import AuditService

        workspace = await OrganizationService.get_workspace_by_id(organization_id, workspace_id)

        # Get organization for card response generation
        organization = await OrganizationService.get_organization_by_id(organization_id)

        # Find the collection by ID
        collection_index = next(
            (i for i, c in enumerate(workspace.collections) if c.id == collection_id),
            None,
        )
        if collection_index is None:
            raise HTTPException(
                status_code=404,
                detail=f"Collection with ID '{collection_id}' not found",  # noqa: E501
            )

        # Remove the collection
        deleted_collection_name = workspace.collections[collection_index].name
        workspace.collections.pop(collection_index)
        await workspace.save()

        # Remove the collection from the cards and send update events
        cards_with_collection = await Card.find(
            Card.workspace_id == workspace_id, Card.collection_id == collection_id
        ).to_list()

        for card in cards_with_collection:
            card.collection_id = None
            await card.save()

            if user_id:
                await AuditService.log_collection_change(
                    organization_id=organization_id,
                    workspace_id=workspace_id,
                    card_id=str(card.id),
                    user_id=user_id,
                    previous_collection_id=collection_id,
                    previous_collection_name=deleted_collection_name,
                    new_collection_id=None,
                    new_collection_name=None,
                )

            # Send WebSocket update event for each card that was modified
            updated_card_response = card.to_response(organization.name, workspace.name)
            await websocket_manager.send_update_card_event(updated_card_response, workspace_id)

        return True

    # Admin workspace management methods
    @staticmethod
    async def get_all_workspaces_admin() -> List[WorkspaceAdmin]:
        """Get all workspaces across all organizations for admin panel"""

        workspaces = await Workspace.find_all().to_list()
        workspace_admins = []

        for workspace in workspaces:
            # Get organization name
            organization = await Organization.get(workspace.organization_id)
            org_name = organization.name if organization else "Unknown"

            # Count cards and storylines
            card_count = await Card.find(Card.workspace_id == str(workspace.id)).count()
            storyline_count = await Storyline.find(Storyline.workspace_id == str(workspace.id)).count()

            workspace_admin = WorkspaceAdmin(
                _id=str(workspace.id),
                name=workspace.name,
                organization_id=workspace.organization_id,
                organization_name=org_name,
                nb_cards=card_count,
                nb_storylines=storyline_count,
            )
            workspace_admins.append(workspace_admin)

        return workspace_admins

    @staticmethod
    async def create_workspace_admin(
        workspace_data: WorkspaceCreation,
    ) -> WorkspaceAdmin:
        """Create a new workspace - admin only"""

        # Verify organization exists
        organization = await Organization.get(workspace_data.organization_id)
        if not organization:
            raise HTTPException(status_code=404, detail="Organization not found")

        # Check if workspace name already exists in organization
        existing_workspace = await Workspace.find_one(
            Workspace.organization_id == workspace_data.organization_id,
            Workspace.name == workspace_data.name,
        )
        if existing_workspace:
            raise HTTPException(
                status_code=400,
                detail=f"Workspace with name '{workspace_data.name}' already exists in this organization",
            )

        # Create workspace
        new_workspace = Workspace(name=workspace_data.name, organization_id=workspace_data.organization_id)
        await new_workspace.insert()

        return WorkspaceAdmin(
            _id=str(new_workspace.id),
            name=new_workspace.name,
            organization_id=new_workspace.organization_id,
            organization_name=organization.name,
            nb_cards=0,
            nb_storylines=0,
        )

    @staticmethod
    async def update_workspace_admin(workspace_id: str, workspace_data: WorkspaceUpdate) -> WorkspaceAdmin:
        """Update a workspace - admin only"""

        workspace = await Workspace.get(workspace_id)
        if not workspace:
            raise HTTPException(status_code=404, detail="Workspace not found")

        # Check the name is still unique in the target organization (renaming and/or moving)
        target_name = workspace_data.name if workspace_data.name is not None else workspace.name
        target_org_id = (
            workspace_data.organization_id
            if workspace_data.organization_id is not None
            else workspace.organization_id
        )
        existing_workspace = await Workspace.find_one(
            Workspace.organization_id == target_org_id,
            Workspace.name == target_name,
            Workspace.id != workspace.id,
        )
        if existing_workspace:
            raise HTTPException(
                status_code=400,
                detail=f"Workspace with name '{target_name}' already exists in this organization",
            )

        # Update fields
        if workspace_data.name is not None:
            workspace.name = workspace_data.name
        is_moving = (
            workspace_data.organization_id is not None
            and workspace_data.organization_id != workspace.organization_id
        )
        if is_moving:
            # Verify new organization exists
            new_org = await Organization.get(workspace_data.organization_id)
            if not new_org:
                raise HTTPException(status_code=404, detail="New organization not found")
            workspace.organization_id = workspace_data.organization_id
            for deleted_card in workspace.deleted_cards:
                deleted_card.organization_id = workspace.organization_id

        await workspace.save()

        if is_moving:
            await OrganizationService._move_workspace_content(str(workspace.id), workspace.organization_id)

        # Get updated organization name
        organization = await Organization.get(workspace.organization_id)
        org_name = organization.name if organization else "Unknown"

        # Count cards and storylines
        card_count = await Card.find(Card.workspace_id == str(workspace.id)).count()
        storyline_count = await Storyline.find(Storyline.workspace_id == str(workspace.id)).count()

        return WorkspaceAdmin(
            _id=str(workspace.id),
            name=workspace.name,
            organization_id=workspace.organization_id,
            organization_name=org_name,
            nb_cards=card_count,
            nb_storylines=storyline_count,
        )

    @staticmethod
    async def _move_workspace_content(workspace_id: str, organization_id: str) -> None:
        """Re-point everything that copies the workspace's organization_id to its new organization

        Audit logs are left untouched: they record where things happened at the time.
        """
        match = {"workspace_id": workspace_id}
        update = {"$set": {"organization_id": organization_id}}
        await Card.get_motor_collection().update_many(match, update)
        await Storyline.get_motor_collection().update_many(match, update)
        await CompletedPassing.get_motor_collection().update_many(match, update)
        await Page.get_motor_collection().update_many(match, update)

        # Workspace-level API keys carry the organization too, or they would lose access to the workspace
        await User.get_motor_collection().update_many(
            {"api_keys.workspace_id": workspace_id},
            {"$set": {"api_keys.$[key].organization_id": organization_id}},
            array_filters=[{"key.workspace_id": workspace_id}],
        )

    @staticmethod
    async def delete_workspace_admin(workspace_id: str) -> bool:
        """Delete a workspace and all its content - admin only"""
        workspace = await Workspace.get(workspace_id)
        if not workspace:
            raise HTTPException(status_code=404, detail="Workspace not found")

        # Delete all cards in this workspace
        await Card.find(Card.workspace_id == str(workspace.id)).delete()

        # Delete all storylines in this workspace
        await Storyline.find(Storyline.workspace_id == str(workspace.id)).delete()

        # Delete the workspace
        await workspace.delete()

        return True


class CardService:
    @staticmethod
    async def get_cards_by_workspace(workspace_id: str, organization_id: str) -> List[Card]:
        """Get all cards in a workspace"""
        # Verify workspace exists
        await OrganizationService.get_workspace_by_id(organization_id, workspace_id)

        return await Card.find(Card.workspace_id == workspace_id).to_list()

    @staticmethod
    async def get_card_by_id(card_id: str) -> Card:
        """Get card by ID

        A card ID that isn't a valid ObjectId is reported as a missing card
        rather than a server error - these come straight from URLs.
        """
        try:
            card = await Card.get(card_id)
        except ValidationError:
            card = None

        if not card:
            raise HTTPException(status_code=404, detail="Card not found")
        return card

    @staticmethod
    async def update_card_with_audit(card_id: str, card_data: CardUpdate, user_id: str) -> Card:
        """Update an existing card with partial data and audit logging"""
        # Import here to avoid circular imports
        from storylines.services.audit_service import AuditService

        card = await Card.get(card_id)
        if not card:
            raise HTTPException(status_code=404, detail="Card not found")

        # Store original values for audit logging
        original_values = {}
        new_values = {}
        changed_fields = []

        # Get the fields that were actually set in the request
        update_fields = card_data.model_dump(exclude_unset=True)

        # Track what fields are being changed
        if "title" in update_fields and card_data.title is not None:
            if card.title != card_data.title:
                original_values["title"] = card.title
                new_values["title"] = card_data.title
                changed_fields.append("title")

        # No `is not None` guard: sending an explicit null clears the description
        if "description" in update_fields:
            if (card.description or None) != (card_data.description or None):
                original_values["description"] = card.description
                new_values["description"] = card_data.description
                changed_fields.append("description")

        if "collection_id" in update_fields:
            if card.collection_id != card_data.collection_id:
                original_values["collection_id"] = card.collection_id
                new_values["collection_id"] = card_data.collection_id
                changed_fields.append("collection_id")

        if "tags" in update_fields and card_data.tags is not None:
            if set(card.tags or []) != set(card_data.tags):
                original_values["tags"] = card.tags
                new_values["tags"] = card_data.tags
                changed_fields.append("tags")

        if "reminder_date" in update_fields:
            if card.reminder_date != card_data.reminder_date:
                original_values["reminder_date"] = card.reminder_date
                new_values["reminder_date"] = card_data.reminder_date
                new_values["reminder_acknowledged"] = False
                changed_fields.append("reminder_date")
                changed_fields.append("reminder_acknowledged")
                card_data.reminder_acknowledged = False
                update_fields["reminder_acknowledged"] = False  # Reset acknowledgment on reminder change

        if "reminder_acknowledged" in update_fields and card_data.reminder_acknowledged is not None:
            if card.reminder_acknowledged != card_data.reminder_acknowledged:
                original_values["reminder_acknowledged"] = card.reminder_acknowledged
                new_values["reminder_acknowledged"] = card_data.reminder_acknowledged
                changed_fields.append("reminder_acknowledged")

        if "status" in update_fields and card_data.status is not None:
            if card.status != card_data.status:
                original_values["status"] = card.status
                new_values["status"] = card_data.status
                changed_fields.append("status")

        if "type" in update_fields and card_data.type is not None:
            if card.type != card_data.type:
                original_values["type"] = card.type
                new_values["type"] = card_data.type
                changed_fields.append("type")

        # Status and deadline only apply to todo cards, so converting a card
        # back to "info" drops both (recorded here so the audit trail matches)
        becomes_info = "type" in update_fields and card_data.type == "info"
        if becomes_info and card.status != "ongoing" and "status" not in changed_fields:
            original_values["status"] = card.status
            new_values["status"] = "ongoing"
            changed_fields.append("status")

        # No `is not None` guard: sending an explicit null clears the deadline
        if "deadline" in update_fields or becomes_info:
            new_deadline = None if becomes_info else card_data.deadline
            if card.deadline != new_deadline:
                original_values["deadline"] = card.deadline
                new_values["deadline"] = new_deadline
                changed_fields.append("deadline")

        if "is_unread" in update_fields and card_data.is_unread is not None:
            if card.is_unread != card_data.is_unread:
                original_values["is_unread"] = card.is_unread
                new_values["is_unread"] = card_data.is_unread
                changed_fields.append("is_unread")

        if "is_sticky" in update_fields and card_data.is_sticky is not None:
            if card.is_sticky != card_data.is_sticky:
                original_values["is_sticky"] = card.is_sticky
                new_values["is_sticky"] = card_data.is_sticky
                changed_fields.append("is_sticky")

        if "position" in update_fields and card_data.position is not None:
            if card.position != card_data.position:
                original_values["position"] = card.position
                new_values["position"] = card_data.position
                # Do not save audit for position changes

        # Validate featured_attachment_id if being updated: must belong to this card
        if "featured_attachment_id" in update_fields and card_data.featured_attachment_id is not None:
            featured_attachment = await Attachment.get(card_data.featured_attachment_id)
            if not featured_attachment or featured_attachment.card_id != card_id:
                raise HTTPException(
                    status_code=400,
                    detail="Attachment does not belong to this card",
                )

        # Validate collection_id if being updated, fetching the workspace once so it
        # can also be reused below to resolve collection names for the audit log
        collection_workspace = None
        if "collection_id" in update_fields:
            collection_workspace = await OrganizationService.get_workspace_by_id(
                card.organization_id, card.workspace_id
            )
            if card_data.collection_id is not None:
                valid_collection_ids = [c.id for c in collection_workspace.collections]
                if card_data.collection_id not in valid_collection_ids:
                    raise HTTPException(
                        status_code=400,
                        detail=(
                            f"Collection ID '{card_data.collection_id}' does not "
                            f"exist in workspace. Available collection IDs: "
                            f"{valid_collection_ids}"
                        ),
                    )

        # Apply updates
        if "title" in update_fields and card_data.title is not None:
            card.title = card_data.title
        if "description" in update_fields:
            card.description = card_data.description
        if "collection_id" in update_fields:
            card.collection_id = card_data.collection_id
            # When collection changes, position needs to be recalculated
            # Set to last position in new collection
            if card_data.collection_id is not None:
                # Find all cards in the target collection
                cards_in_target = await Card.find(
                    Card.workspace_id == card.workspace_id,
                    Card.collection_id == card_data.collection_id,
                ).to_list()
                # Remove the current card if it's already there
                cards_in_target = [c for c in cards_in_target if str(c.id) != str(card.id)]
                # Set position to end of collection
                card.position = len(cards_in_target)
            else:
                # Removing from collection
                card.position = 0
        if "tags" in update_fields and card_data.tags is not None:
            card.tags = card_data.tags
            card.tags.sort()
        if "timestamp" in update_fields and card_data.timestamp is not None:
            card.timestamp = card_data.timestamp
        if "content" in update_fields and card_data.content is not None:
            card.content = card_data.content
        if "reminder_date" in update_fields:
            card.reminder_date = card_data.reminder_date
        if "reminder_acknowledged" in update_fields and card_data.reminder_acknowledged is not None:
            card.reminder_acknowledged = card_data.reminder_acknowledged
        if "high_priority" in update_fields and card_data.high_priority is not None:
            card.high_priority = card_data.high_priority
        if "status" in update_fields and card_data.status is not None:
            card.status = card_data.status
        if "deadline" in update_fields:
            card.deadline = card_data.deadline
        if "type" in update_fields and card_data.type is not None:
            card.type = card_data.type
            if card_data.type == "info":
                card.status = "ongoing"
                card.deadline = None
        if "position" in new_values:
            card.position = new_values["position"]
        if "is_unread" in update_fields and card_data.is_unread is not None:
            card.is_unread = card_data.is_unread
        elif "is_unread" not in update_fields:
            # Mark as read when updating (unless explicitly setting is_unread)
            card.is_unread = False
        if "is_sticky" in update_fields and card_data.is_sticky is not None:
            card.is_sticky = card_data.is_sticky
        if "source" in update_fields and card_data.source is not None:
            card.source = card_data.source
        # No `is not None` guard: sending an explicit null clears the featured attachment
        if "featured_attachment_id" in update_fields:
            card.featured_attachment_id = card_data.featured_attachment_id

        await card.save()

        # Log the changes if there were any
        if changed_fields:
            # Special handling for reminder and completion changes
            if "reminder_date" in changed_fields:
                await AuditService.log_reminder_change(
                    organization_id=card.organization_id,
                    workspace_id=card.workspace_id,
                    card_id=card_id,
                    user_id=user_id,
                    reminder_set=new_values["reminder_date"] is not None,
                )

            if "reminder_acknowledged" in changed_fields and new_values.get("reminder_acknowledged"):
                await AuditService.log_reminder_acknowledged(
                    organization_id=card.organization_id,
                    workspace_id=card.workspace_id,
                    card_id=card_id,
                    user_id=user_id,
                )

            if "status" in changed_fields:
                await AuditService.log_status_change(
                    organization_id=card.organization_id,
                    workspace_id=card.workspace_id,
                    card_id=card_id,
                    user_id=user_id,
                    new_status=new_values["status"],
                )

            if "collection_id" in changed_fields:
                collections_by_id = {c.id: c.name for c in collection_workspace.collections}
                previous_collection_id = original_values.get("collection_id")
                new_collection_id = new_values.get("collection_id")
                await AuditService.log_collection_change(
                    organization_id=card.organization_id,
                    workspace_id=card.workspace_id,
                    card_id=card_id,
                    user_id=user_id,
                    previous_collection_id=previous_collection_id,
                    previous_collection_name=collections_by_id.get(previous_collection_id),
                    new_collection_id=new_collection_id,
                    new_collection_name=collections_by_id.get(new_collection_id),
                )

            # Log general card edit for other fields
            excluded_fields = ["reminder_date", "reminder_acknowledged", "status", "collection_id"]
            other_fields = [f for f in changed_fields if f not in excluded_fields]
            if other_fields:
                await AuditService.log_card_edit(
                    organization_id=card.organization_id,
                    workspace_id=card.workspace_id,
                    card_id=card_id,
                    user_id=user_id,
                    previous_values={k: v for k, v in original_values.items() if k in other_fields},
                    new_values={k: v for k, v in new_values.items() if k in other_fields},
                    changed_fields=other_fields,
                )

        await emit_card_change(
            CardChange(
                action="updated",
                card_id=card_id,
                organization_id=card.organization_id,
                workspace_id=card.workspace_id,
                changed_fields=frozenset(changed_fields),
                previous_values=original_values,
                user_id=user_id,
            )
        )
        return card

    @staticmethod
    async def create_card(
        workspace_id: str,
        organization_id: str,
        card_data: CardCreation,
        user_info: DualAuthUserInfo,
    ) -> Card:
        """Create a new card"""
        # Verify workspace exists
        workspace = await OrganizationService.get_workspace_by_id(organization_id, workspace_id)
        if not workspace:
            raise HTTPException(status_code=404, detail="Workspace not found")

        # Set timestamp to current datetime if not provided
        timestamp = paris_now()
        print("Creating card with timestamp:", timestamp)
        if card_data.timestamp:
            print(f"  Using provided timestamp: {card_data.timestamp}")
            timestamp = card_data.timestamp

        # Set tags to empty list if not provided
        tags = card_data.tags if card_data.tags is not None else []

        # Define the card source
        source = CardSource(type="manual", metadata={})
        if user_info.auth_method == "api_key":
            source = CardSource(
                type="data",
                metadata={"api_key_title": user_info.api_key_title or "Unknown"},
            )

        card_type = card_data.type if card_data.type is not None else "info"

        # Status and deadline only apply to todo cards
        is_todo = card_type == "todo"
        status = card_data.status if is_todo and card_data.status is not None else "ongoing"

        # Create the card
        card = Card(
            title=card_data.title,
            description=card_data.description,
            type=card_type,
            tags=tags,
            timestamp=timestamp,
            workspace_id=workspace_id,
            organization_id=organization_id,
            content=card_data.content,
            user_id=user_info.id,
            collection_id=card_data.collection_id,
            source=source,
            status=status,
            deadline=card_data.deadline if is_todo else None,
            reminder_date=card_data.reminder_date,
        )

        await card.insert()
        await emit_card_change(_created_change(card, user_info.id))
        return card

    @staticmethod
    async def delete_card(card_id: str, user_id: Optional[str] = None) -> bool:
        """Soft delete a card by moving it to workspace deleted_cards list"""
        card = await Card.get(card_id)
        if not card:
            raise HTTPException(status_code=404, detail="Card not found")

        # Get the workspace to add the card to deleted_cards
        workspace = await OrganizationService.get_workspace_by_id(card.organization_id, card.workspace_id)

        # Set deletion metadata on the card
        card.deleted_at = paris_now()
        card.deleted_by = user_id

        # Add to workspace deleted_cards (the card itself with deletion metadata)
        workspace.deleted_cards.append(card)
        await workspace.save()

        # Delete from cards collection
        await card.delete()

        # Drop the card from any storyline still referencing it
        await StorylineService.remove_card_from_storylines(card_id, card.workspace_id, card.organization_id)

        await emit_card_change(
            CardChange(
                action="deleted",
                card_id=card_id,
                organization_id=card.organization_id,
                workspace_id=card.workspace_id,
                user_id=user_id,
            )
        )
        return True

    @staticmethod
    async def get_deleted_cards(workspace_id: str, organization_id: str) -> List[Card]:
        """Get all deleted cards for a workspace"""
        workspace = await OrganizationService.get_workspace_by_id(organization_id, workspace_id)
        return workspace.deleted_cards

    @staticmethod
    async def restore_card(
        workspace_id: str,
        organization_id: str,
        deleted_card_id: str,
        user_id: Optional[str] = None,
    ) -> Card:
        """Restore a deleted card back to active cards"""
        workspace = await OrganizationService.get_workspace_by_id(organization_id, workspace_id)

        # Find the deleted card
        deleted_card = None
        deleted_card_index = None
        for i, dc in enumerate(workspace.deleted_cards):
            if str(dc.id) == deleted_card_id:
                deleted_card = dc
                deleted_card_index = i
                break

        if not deleted_card or deleted_card_index is None:
            raise HTTPException(status_code=404, detail="Deleted card not found")

        # Clear deletion metadata
        deleted_card.deleted_at = None
        deleted_card.deleted_by = None

        # Save the restored card back to the cards collection
        await deleted_card.insert()

        # Remove from deleted_cards
        workspace.deleted_cards.pop(deleted_card_index)
        await workspace.save()

        await emit_card_change(
            CardChange(
                action="restored",
                card_id=str(deleted_card.id),
                organization_id=deleted_card.organization_id,
                workspace_id=deleted_card.workspace_id,
                user_id=user_id,
            )
        )
        return deleted_card

    @staticmethod
    async def get_cards_with_reminders_by_organization(
        organization_id: str,
    ) -> List[Card]:
        """Get all cards with active reminders across all workspaces"""
        # Find all cards in the organization that have a reminder_date set
        cards = await Card.find(
            Card.organization_id == organization_id,
            Card.reminder_date != None,  # noqa: E711 (MongoDB comparison)
        ).to_list()

        # Sort by reminder date (earliest first)
        cards.sort(key=lambda c: c.reminder_date if c.reminder_date else datetime.max)

        return cards

    @staticmethod
    async def reorder_card(
        workspace_id: str,
        card_id: str,
        target_collection_id: Optional[str],
        target_position: Optional[int],
        user_id: Optional[str] = None,
    ) -> List[Card]:
        """
        Reorder a card within collections and return all affected cards.
        This is the single source of truth for position updates.
        """
        # Get the card to move
        card = await Card.get(card_id)
        if not card or card.workspace_id != workspace_id:
            raise HTTPException(status_code=404, detail="Card not found")

        # If no change needed, return empty list
        if card.collection_id == target_collection_id and card.position == target_position:
            return []

        affected_cards = []

        # Case 1: Moving to null collection (removing from collection)
        if target_collection_id is None:
            affected_cards = await CardService._handle_remove_from_collection(
                workspace_id, card, card.collection_id, user_id
            )

        # Case 2: Moving within same collection
        elif card.collection_id == target_collection_id:
            affected_cards = await CardService._handle_reorder_within_collection(
                workspace_id, card, target_position
            )

        # Case 3: Moving to different collection
        else:
            affected_cards = await CardService._handle_move_to_collection(
                workspace_id=workspace_id,
                card=card,
                original_collection_id=card.collection_id,
                target_collection_id=target_collection_id,
                target_position=target_position,
                user_id=user_id,
            )

        return affected_cards

    @staticmethod
    async def _log_collection_change(
        card: Card,
        workspace_id: str,
        user_id: Optional[str],
        previous_collection_id: Optional[str],
        new_collection_id: Optional[str],
    ) -> None:
        """Resolve collection names and record a COLLECTION_CHANGED audit entry"""
        if not user_id:
            return

        # Import here to avoid circular imports
        from storylines.services.audit_service import AuditService

        workspace = await OrganizationService.get_workspace_by_id(card.organization_id, workspace_id)
        collections_by_id = {c.id: c.name for c in workspace.collections}

        await AuditService.log_collection_change(
            organization_id=card.organization_id,
            workspace_id=workspace_id,
            card_id=str(card.id),
            user_id=user_id,
            previous_collection_id=previous_collection_id,
            previous_collection_name=collections_by_id.get(previous_collection_id),
            new_collection_id=new_collection_id,
            new_collection_name=collections_by_id.get(new_collection_id),
        )

    @staticmethod
    async def _handle_remove_from_collection(
        workspace_id: str,
        card: Card,
        original_collection_id: Optional[str],
        user_id: Optional[str] = None,
    ) -> List[Card]:
        """Remove card from collection and reposition remaining cards"""
        affected_cards = []

        # Get all cards in the original collection
        cards_in_collection = await Card.find(
            Card.workspace_id == workspace_id,
            Card.collection_id == original_collection_id,
        ).to_list()

        # Remove the moved card from list
        cards_to_reposition = [c for c in cards_in_collection if str(c.id) != str(card.id)]

        # Update the moved card
        card.collection_id = None
        card.position = 0
        card.is_unread = False
        await card.save()
        affected_cards.append(card)
        await CardService._log_collection_change(card, workspace_id, user_id, original_collection_id, None)

        # Reposition remaining cards
        for idx, c in enumerate(cards_to_reposition):
            if c.position != idx:
                c.position = idx
                await c.save()
                affected_cards.append(c)

        return affected_cards

    @staticmethod
    async def _handle_reorder_within_collection(
        workspace_id: str, card: Card, target_position: Optional[int]
    ) -> List[Card]:
        """Reorder card within same collection"""
        affected_cards = []

        # Get all cards in the collection
        cards_in_collection = await Card.find(
            Card.workspace_id == workspace_id,
            Card.collection_id == card.collection_id,
        ).to_list()

        # Sort by position
        cards_in_collection.sort(key=lambda c: c.position)

        # Remove the card being moved
        cards_to_reposition = [c for c in cards_in_collection if str(c.id) != str(card.id)]

        # Insert at new position
        if target_position is not None:
            if target_position <= len(cards_to_reposition):
                cards_to_reposition.insert(target_position, card)
            else:
                cards_to_reposition.append(card)

        # Update all positions and mark moved card as read
        for idx, c in enumerate(cards_to_reposition):
            if str(c.id) == str(card.id):
                # Mark the moved card as read
                c.is_unread = False
            if c.position != idx:
                c.position = idx
                await c.save()
                affected_cards.append(c)

        return affected_cards

    @staticmethod
    async def _handle_move_to_collection(
        workspace_id: str,
        card: Card,
        original_collection_id: Optional[str],
        target_collection_id: str,
        target_position: Optional[int],
        user_id: Optional[str] = None,
    ) -> List[Card]:
        """Move card to different collection and reposition in both"""
        affected_cards = []

        # Get cards in original collection and reposition them
        if original_collection_id:
            original_cards = await Card.find(
                Card.workspace_id == workspace_id,
                Card.collection_id == original_collection_id,
            ).to_list()

            original_cards = [c for c in original_cards if str(c.id) != str(card.id)]
            original_cards.sort(key=lambda c: c.position)

            # Update positions in original collection
            for idx, c in enumerate(original_cards):
                if c.position != idx:
                    c.position = idx
                    await c.save()

        # Update moved card
        card.collection_id = target_collection_id
        card.position = target_position if target_position is not None else 0
        card.is_unread = False
        await card.save()
        affected_cards.append(card)
        await CardService._log_collection_change(
            card, workspace_id, user_id, original_collection_id, target_collection_id
        )

        # Get cards in target collection
        target_cards = await Card.find(
            Card.workspace_id == workspace_id,
            Card.collection_id == target_collection_id,
        ).to_list()

        target_cards = [c for c in target_cards if str(c.id) != str(card.id)]
        target_cards.sort(key=lambda c: c.position)

        # Reposition cards in target collection
        if target_position is not None and target_position < len(target_cards):
            for idx, c in enumerate(target_cards):
                new_position = idx if idx < target_position else idx + 1
                if c.position != new_position:
                    c.position = new_position
                    await c.save()
                    affected_cards.append(c)

        return affected_cards

    @staticmethod
    async def copy_card_to_workspace(
        card: Card,
        source_organization_name: str,
        source_workspace_name: str,
        target_organization_id: str,
        target_organization_name: str,
        target_workspace_id: str,
        target_workspace_name: str,
        user_id: str,
    ) -> Card:
        """Copy a card into another workspace (possibly another organization) as a fully
        independent card: same content/authors, cloned audit history, duplicated
        attachments. Does not modify the original card besides its audit log."""
        # Import here to avoid circular imports
        from storylines.services.audit_service import AuditService

        new_card = Card(
            title=card.title,
            description=card.description,
            type=card.type,
            collection_id=None,
            tags=list(card.tags),
            timestamp=card.timestamp,
            content=card.content,
            reminder_date=None,
            reminder_acknowledged=False,
            high_priority=card.high_priority,
            position=0,
            source=card.source,
            is_unread=True,
            is_sticky=False,
            featured_attachment_id=None,
            deadline=card.deadline,
            status=card.status,
            user_id=card.user_id,
            workspace_id=target_workspace_id,
            organization_id=target_organization_id,
        )
        await new_card.insert()

        # Duplicate attachment records (metadata only, same underlying storage object)
        attachment_id_map = await AttachmentService.copy_attachments_for_card(str(card.id), str(new_card.id))
        if card.featured_attachment_id and card.featured_attachment_id in attachment_id_map:
            new_card.featured_attachment_id = attachment_id_map[card.featured_attachment_id]
            await new_card.save()

        # Clone the full audit history, preserving original authors and timestamps
        await AuditService.clone_card_history(
            source_card_id=str(card.id),
            target_card_id=str(new_card.id),
            target_organization_id=target_organization_id,
            target_workspace_id=target_workspace_id,
        )

        # Record the copy on both ends
        await AuditService.log_card_copied(
            organization_id=card.organization_id,
            workspace_id=card.workspace_id,
            card_id=str(card.id),
            user_id=user_id,
            direction="copied_to",
            other_organization_id=target_organization_id,
            other_organization_name=target_organization_name,
            other_workspace_id=target_workspace_id,
            other_workspace_name=target_workspace_name,
            other_card_id=str(new_card.id),
        )
        await AuditService.log_card_copied(
            organization_id=target_organization_id,
            workspace_id=target_workspace_id,
            card_id=str(new_card.id),
            user_id=user_id,
            direction="copied_from",
            other_organization_id=card.organization_id,
            other_organization_name=source_organization_name,
            other_workspace_id=card.workspace_id,
            other_workspace_name=source_workspace_name,
            other_card_id=str(card.id),
        )

        await emit_card_change(_created_change(new_card, user_id))
        return new_card


class AttachmentService:
    @staticmethod
    async def copy_attachments_for_card(source_card_id: str, target_card_id: str) -> dict:
        """Duplicate attachment metadata from one card to another, reusing the same
        MinIO object_key/thumbnail_object_key (no byte duplication). Returns a map of
        {old_attachment_id: new_attachment_id}."""
        source_attachments = await Attachment.find(Attachment.card_id == source_card_id).to_list()

        id_map = {}
        for attachment in source_attachments:
            new_attachment = Attachment(
                card_id=target_card_id,
                filename=attachment.filename,
                original_filename=attachment.original_filename,
                content_type=attachment.content_type,
                file_size=attachment.file_size,
                description=attachment.description,
                object_key=attachment.object_key,
                uploaded_by=attachment.uploaded_by,
                uploaded_at=attachment.uploaded_at,
                is_image=attachment.is_image,
                thumbnail_object_key=attachment.thumbnail_object_key,
            )
            await new_attachment.insert()
            id_map[attachment.id] = new_attachment.id

        return id_map


class UserService:
    @staticmethod
    async def create_user(user_id: str) -> User:
        """Create a new user"""
        user = User(user_id=user_id)
        await user.insert()
        return user

    @staticmethod
    async def get_user_by_id(user_id: str) -> User:
        """Get user by ID"""
        user = await User.find_one(User.user_id == user_id)
        if not user:
            raise HTTPException(status_code=404, detail="User not found")
        return user

    @staticmethod
    async def get_or_create_user_by_id(user_id: str) -> User:
        """Ensure a user exists, create if not"""
        user = await User.find_one(User.user_id == user_id)
        if not user:
            user = User(user_id=user_id)
            await user.insert()
        return user

    @staticmethod
    async def create_api_key(api_key_data: ApiKeyBase, user_id: str) -> tuple[str, ApiKey]:
        """Create a new API key for a user"""
        # Ensure user exists
        user = await UserService.get_or_create_user_by_id(user_id)

        # Generate a random secret. Only its hash is stored - the secret
        # itself is returned once so it can be embedded in the token.
        raw_secret = secrets.token_urlsafe(32)
        hashed_key = hash_key(raw_secret)

        # Create the API key object
        api_key = ApiKey(
            id=str(uuid.uuid4()),
            title=api_key_data.title,
            hashed_key=hashed_key,
            key_preview=raw_secret[:5],
            user_id=user_id,
            level=api_key_data.level,
            organization_id=api_key_data.organization_id,
            workspace_id=api_key_data.workspace_id,
        )

        # Add the key to the user document
        user.api_keys.append(api_key)
        user.updated_at = paris_now()
        await user.save()

        # Return both the raw secret (to be shown to user once) and the stored key object
        return raw_secret, api_key

    @staticmethod
    async def get_api_keys(user_id: str) -> List[ApiKey]:
        """Get all API keys for a user"""
        user = await UserService.get_or_create_user_by_id(user_id)
        if not user:
            return []
        return user.api_keys

    @staticmethod
    async def delete_api_key(user_id: str, key_id: str) -> bool:
        """Delete an API key"""
        user = await UserService.get_user_by_id(user_id)
        if not user:
            return False

        # Find the index of the key to delete
        # Find the key with matching id
        key_index = next((i for i, key in enumerate(user.api_keys) if key.id == key_id), -1)

        if key_index != -1:
            # Remove the key
            user.api_keys.pop(key_index)
            user.updated_at = paris_now()
            await user.save()
            return True

        return False

    @staticmethod
    async def get_user_by_api_key(token: str) -> Optional[tuple[User, ApiKey]]:
        """Find a user by API key: O(1) lookup by the embedded key id, then verify the secret"""
        from storylines.utils.api_keys import parse_structured_token

        parsed = parse_structured_token(token)
        if not parsed:
            return None

        user_id, key_id, secret = parsed
        try:
            user = await User.find_one(User.user_id == user_id)
            if not user:
                return None

            api_key = next((key for key in user.api_keys if key.id == key_id), None)
            if not api_key:
                return None

            # The embedded user/key ids only locate the key in O(1); the
            # secret against its bcrypt hash is what actually authenticates.
            if not verify_hash(secret, api_key.hashed_key):
                return None

            return user, api_key
        except Exception as e:
            logger.error(f"Exception during API key lookup: {e}")
            return None


class StorylineService:
    # Must match the length of the `colors` palette in frontend/src/app/models/storyline.ts
    COLOR_PALETTE_SIZE = 8

    @staticmethod
    async def get_storylines_by_workspace(workspace_id: str, organization_id: str) -> List[StorylineResponse]:
        """Get all storylines in a workspace"""
        # Verify workspace exists
        await OrganizationService.get_workspace_by_id(organization_id, workspace_id)

        storylines = await Storyline.find(Storyline.workspace_id == workspace_id).to_list()

        result = []
        for storyline in storylines:
            await StorylineService._ensure_color_index(storyline)
            result.append(
                StorylineResponse(
                    _id=str(storyline.id),
                    name=storyline.name,
                    card_ids=storyline.card_ids,
                    workspace_id=storyline.workspace_id,
                    organization_id=storyline.organization_id,
                    created_at=storyline.created_at,
                    updated_at=storyline.updated_at,
                    closed=storyline.closed,
                    closed_at=convert_utc_to_paris(storyline.closed_at),
                    color_index=storyline.color_index,
                    content=storyline.content,
                )
            )
        return result

    @staticmethod
    async def remove_card_from_storylines(card_id: str, workspace_id: str, organization_id: str) -> None:
        """Remove a (deleted) card from every storyline of the workspace that references it.

        Otherwise the stale id stays in card_ids and any later update that sends the
        storyline's card list back is rejected by update_storyline's card validation.
        """
        storylines = await Storyline.find({"workspace_id": workspace_id, "card_ids": card_id}).to_list()
        for storyline in storylines:
            storyline.card_ids = [cid for cid in storyline.card_ids if cid != card_id]
            storyline.updated_at = paris_now()
            await storyline.update(
                {"$pull": {"card_ids": card_id}, "$set": {"updated_at": storyline.updated_at}}
            )

            await StorylineService._ensure_color_index(storyline)
            storyline_response = StorylineResponse(
                _id=str(storyline.id),
                name=storyline.name,
                card_ids=storyline.card_ids,
                workspace_id=storyline.workspace_id,
                organization_id=storyline.organization_id,
                created_at=storyline.created_at,
                updated_at=storyline.updated_at,
                closed=storyline.closed,
                closed_at=convert_utc_to_paris(storyline.closed_at),
                color_index=storyline.color_index,
                content=storyline.content,
            )
            await websocket_manager.send_update_storyline_event(storyline_response, organization_id)
            await emit_storyline_change(
                StorylineChange(
                    action="updated",
                    storyline_id=str(storyline.id),
                    organization_id=storyline.organization_id,
                    workspace_id=storyline.workspace_id,
                    changed_fields=frozenset({"card_ids"}),
                    previous_values={"card_ids": [*storyline.card_ids, card_id]},
                    removed_card_ids=(card_id,),
                )
            )

    @staticmethod
    def get_max_storylines() -> int:
        """Maximum number of storylines allowed per workspace (configurable, default 5)"""
        return int(get_config().get("app", "MAX_STORYLINES", default="5"))

    @staticmethod
    async def _get_next_color_index(workspace_id: str) -> int:
        """Smallest non-negative color index not currently used in the workspace"""
        storylines = await Storyline.find(Storyline.workspace_id == workspace_id).to_list()
        used_indexes = {s.color_index for s in storylines if s.color_index is not None}
        index = 0
        while index in used_indexes:
            index += 1
        return index

    @staticmethod
    async def _ensure_color_index(storyline: "Storyline") -> None:
        """Backfill color_index for storylines created before this field existed"""
        if storyline.color_index is None:
            storyline.color_index = await StorylineService._get_next_color_index(storyline.workspace_id)
            await storyline.save()

    @staticmethod
    async def create_storyline(
        storyline_data: StorylineCreation,
        workspace_id: str,
        organization_id: str,
        user_id: Optional[str] = None,
    ) -> StorylineResponse:
        """Create a new storyline"""
        # Verify workspace exists
        await OrganizationService.get_workspace_by_id(organization_id, workspace_id)

        # Enforce the max storylines per workspace limit (closed storylines don't count)
        max_storylines = StorylineService.get_max_storylines()
        open_storyline_count = await Storyline.find(
            Storyline.workspace_id == workspace_id,
            Storyline.closed == False,  # noqa: E712 (MongoDB comparison)
        ).count()
        if open_storyline_count >= max_storylines:
            raise HTTPException(
                status_code=400,
                detail=f"Maximum number of storylines ({max_storylines}) reached for this workspace",
            )

        # Check if storyline name already exists in workspace
        existing_storyline = await Storyline.find_one(
            Storyline.workspace_id == workspace_id,
            Storyline.name == storyline_data.name,
        )
        if existing_storyline:
            raise HTTPException(
                status_code=400,
                detail=f"Storyline with name '{storyline_data.name}' already exists in this workspace",  # noqa: E501
            )

        if storyline_data.color_index is not None:
            if not (0 <= storyline_data.color_index < StorylineService.COLOR_PALETTE_SIZE):
                raise HTTPException(status_code=400, detail="Invalid color index")

            used_indexes = {
                s.color_index
                for s in await Storyline.find(Storyline.workspace_id == workspace_id).to_list()
                if s.color_index is not None
            }
            if storyline_data.color_index in used_indexes:
                raise HTTPException(status_code=400, detail="Color already in use in this workspace")

            color_index = storyline_data.color_index
        else:
            color_index = await StorylineService._get_next_color_index(workspace_id)

        storyline = Storyline(
            name=storyline_data.name,
            card_ids=[],
            workspace_id=workspace_id,
            organization_id=organization_id,
            color_index=color_index,
        )

        await storyline.insert()

        storyline_response = StorylineResponse(
            _id=str(storyline.id),
            name=storyline.name,
            card_ids=storyline.card_ids,
            workspace_id=storyline.workspace_id,
            organization_id=storyline.organization_id,
            created_at=storyline.created_at,
            updated_at=storyline.updated_at,
            closed=storyline.closed,
            closed_at=convert_utc_to_paris(storyline.closed_at),
            color_index=storyline.color_index,
            content=storyline.content,
        )

        await websocket_manager.send_update_storyline_event(storyline_response, organization_id)
        await emit_storyline_change(
            StorylineChange(
                action="created",
                storyline_id=str(storyline.id),
                organization_id=organization_id,
                workspace_id=workspace_id,
                changed_fields=frozenset({"name"}),
                user_id=user_id,
            )
        )

        return storyline_response

    @staticmethod
    async def update_storyline(
        storyline_id: str,
        storyline_data: StorylineUpdate,
        workspace_id: str,
        organization_id: str,
        user_id: Optional[str] = None,
    ) -> StorylineResponse:
        """Update a storyline"""
        # Import here to avoid circular imports
        from storylines.services.audit_service import AuditService

        # Verify workspace exists
        await OrganizationService.get_workspace_by_id(organization_id, workspace_id)

        storyline = await Storyline.get(storyline_id)
        if not storyline or storyline.workspace_id != workspace_id:
            raise HTTPException(status_code=404, detail="Storyline not found")

        previous_card_ids = list(storyline.card_ids)
        previous_values = {
            "name": storyline.name,
            "card_ids": previous_card_ids,
            "closed": storyline.closed,
            "content": storyline.content,
        }

        # Reopening a closed storyline still has to respect the max number of
        # concurrently open storylines (closed storylines themselves don't count)
        if storyline_data.closed is False and storyline.closed:
            max_storylines = StorylineService.get_max_storylines()
            open_storyline_count = await Storyline.find(
                Storyline.workspace_id == workspace_id,
                Storyline.closed == False,  # noqa: E712 (MongoDB comparison)
            ).count()
            if open_storyline_count >= max_storylines:
                raise HTTPException(
                    status_code=400,
                    detail=f"Maximum number of storylines ({max_storylines}) reached for this workspace",  # noqa: E501
                )

        # Verify card_ids
        if storyline_data.card_ids is not None:
            # Remove duplicates
            storyline_data.card_ids = list(dict.fromkeys(storyline_data.card_ids))

            for card_id in storyline_data.card_ids:
                try:
                    object_id = ObjectId(card_id)
                except Exception:
                    raise HTTPException(
                        status_code=400,
                        detail=f"Invalid card ID format: {card_id}",
                    )

                card = await Card.find_one({"_id": object_id, "workspace_id": workspace_id})
                if not card:
                    raise HTTPException(
                        status_code=400,
                        detail=f"Card {card_id} not found in workspace {workspace_id}",
                    )

        # Check if new name already exists in workspace (if name is being updated)
        if storyline_data.name is not None and storyline_data.name != storyline.name:
            existing_storyline = await Storyline.find_one(
                Storyline.workspace_id == workspace_id,
                Storyline.name == storyline_data.name,
            )
            if existing_storyline:
                raise HTTPException(
                    status_code=400,
                    detail=f"Storyline with name '{storyline_data.name}' already exists in this workspace",  # noqa: E501
                )

        # Update fields
        update_data = {}
        if storyline_data.name is not None:
            update_data["name"] = storyline_data.name
        if storyline_data.card_ids is not None:
            update_data["card_ids"] = storyline_data.card_ids
        if storyline_data.closed is not None:
            update_data["closed"] = storyline_data.closed
            # Only a change of state moves the closing date, so re-saving a closed storyline keeps it
            if storyline_data.closed != storyline.closed:
                update_data["closed_at"] = paris_now() if storyline_data.closed else None
        if storyline_data.content is not None:
            update_data["content"] = storyline_data.content

        if update_data:
            update_data["updated_at"] = paris_now()
            await storyline.update({"$set": update_data})
            # Refresh the object
            updated_storyline = await Storyline.get(storyline_id)
            if not updated_storyline:
                raise HTTPException(status_code=500, detail="Failed to update storyline")
            storyline = updated_storyline

        # Mark all cards in the storyline as read and send updates
        if storyline_data.card_ids is not None:
            organization = await OrganizationService.get_organization_by_id(organization_id)
            workspace = await OrganizationService.get_workspace_by_id(organization_id, workspace_id)

            if user_id:
                added_card_ids = [cid for cid in storyline_data.card_ids if cid not in previous_card_ids]
                removed_card_ids = [cid for cid in previous_card_ids if cid not in storyline_data.card_ids]

                for cid in added_card_ids:
                    await AuditService.log_storyline_assignment(
                        organization_id=organization_id,
                        workspace_id=workspace_id,
                        card_id=cid,
                        user_id=user_id,
                        storyline_id=storyline_id,
                        storyline_name=storyline.name,
                        assigned=True,
                    )
                for cid in removed_card_ids:
                    await AuditService.log_storyline_assignment(
                        organization_id=organization_id,
                        workspace_id=workspace_id,
                        card_id=cid,
                        user_id=user_id,
                        storyline_id=storyline_id,
                        storyline_name=storyline.name,
                        assigned=False,
                    )

            for card_id in storyline_data.card_ids:
                card = await CardService.get_card_by_id(card_id)
                if card and card.is_unread:
                    # Mark card as read
                    card.is_unread = False
                    await card.save()

                    # Send WebSocket update
                    updated_card_response = card.to_response(organization.name, workspace.name)
                    await websocket_manager.send_update_card_event(updated_card_response, organization_id)

        await StorylineService._ensure_color_index(storyline)

        storyline_response = StorylineResponse(
            _id=str(storyline.id),
            name=storyline.name,
            card_ids=storyline.card_ids,
            workspace_id=storyline.workspace_id,
            organization_id=storyline.organization_id,
            created_at=storyline.created_at,
            updated_at=storyline.updated_at,
            closed=storyline.closed,
            closed_at=convert_utc_to_paris(storyline.closed_at),
            color_index=storyline.color_index,
            content=storyline.content,
        )

        if update_data:
            await websocket_manager.send_update_storyline_event(storyline_response, organization_id)

        changed_fields = [f for f, previous in previous_values.items() if getattr(storyline, f) != previous]
        if changed_fields:
            await emit_storyline_change(
                StorylineChange(
                    action="updated",
                    storyline_id=storyline_id,
                    organization_id=organization_id,
                    workspace_id=workspace_id,
                    changed_fields=frozenset(changed_fields),
                    previous_values={f: previous_values[f] for f in changed_fields},
                    added_card_ids=tuple(cid for cid in storyline.card_ids if cid not in previous_card_ids),
                    removed_card_ids=tuple(cid for cid in previous_card_ids if cid not in storyline.card_ids),
                    user_id=user_id,
                )
            )

        return storyline_response

    @staticmethod
    async def delete_storyline(
        storyline_id: str,
        workspace_id: str,
        organization_id: str,
        user_id: Optional[str] = None,
    ) -> bool:
        """Delete a storyline"""
        # Import here to avoid circular imports
        from storylines.services.audit_service import AuditService

        # Verify workspace exists
        await OrganizationService.get_workspace_by_id(organization_id, workspace_id)

        storyline = await Storyline.get(storyline_id)
        if not storyline or storyline.workspace_id != workspace_id:
            raise HTTPException(status_code=404, detail="Storyline not found")

        if user_id:
            for card_id in storyline.card_ids:
                await AuditService.log_storyline_assignment(
                    organization_id=organization_id,
                    workspace_id=workspace_id,
                    card_id=card_id,
                    user_id=user_id,
                    storyline_id=storyline_id,
                    storyline_name=storyline.name,
                    assigned=False,
                )

        await storyline.delete()
        await websocket_manager.send_delete_storyline_event(workspace_id, storyline_id, organization_id)
        await emit_storyline_change(
            StorylineChange(
                action="deleted",
                storyline_id=storyline_id,
                organization_id=organization_id,
                workspace_id=workspace_id,
                removed_card_ids=tuple(storyline.card_ids),
                user_id=user_id,
            )
        )
        return True


class CompletedPassingService:
    @staticmethod
    async def create_completed_passing(
        organization_id: str,
        workspace_id: str,
        username: str,
        passing_data: CompletedPassingCreation,
    ) -> CompletedPassingResponse:
        """Create a new completed passing record"""
        # Verify organization and workspace exist
        await OrganizationService.get_organization_by_id(organization_id)
        await OrganizationService.get_workspace_by_id(organization_id, workspace_id)

        # Create the completed passing document
        completed_passing = CompletedPassing(
            workspace_id=workspace_id,
            organization_id=organization_id,
            username=username,
            steps=passing_data.steps,
        )

        await completed_passing.insert()

        return completed_passing.to_response()

    @staticmethod
    async def get_completed_passings_by_workspace(
        workspace_id: str, organization_id: str
    ) -> List[CompletedPassingResponse]:
        """Get all completed passings for a workspace"""
        # Verify workspace exists
        await OrganizationService.get_workspace_by_id(organization_id, workspace_id)

        passings = await CompletedPassing.find({"workspace_id": workspace_id}).to_list()

        return [passing.to_response() for passing in passings]
