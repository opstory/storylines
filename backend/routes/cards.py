from fastapi import APIRouter, Depends, HTTPException
from utils.auth import verify_token
from utils.dual_auth import (
    verify_dual_auth,
    get_organization_id_for_user,
    verify_user_workspace_access,
)
from utils.websocket_manager import websocket_manager
from models.user import UserInfo, DualAuthUserInfo
from models.card import (
    CardCreation,
    CardResponse,
    CardUpdate,
    CardReorderRequest,
    CardReorderBatchRequest,
    CardUpdateBatchRequest,
    CardCopyRequest,
)
from services.database_service import CardService, OrganizationService

router = APIRouter()


@router.get(
    "/organizations/{organization_id}/workspaces/{workspace_id}/cards",
    tags=["Cards", "API Key Access"],
)
async def api_get_cards(
    organization_id: str, workspace_id: str, user_info: DualAuthUserInfo = Depends(verify_dual_auth)
) -> list[CardResponse]:
    # Validate that the user has access to this organization and workspace
    validated_org_id = await get_organization_id_for_user(user_info, organization_id)
    await verify_user_workspace_access(user_info, validated_org_id, workspace_id)

    # Verify organization & workspace exists
    organization = await OrganizationService.get_organization_by_id(validated_org_id)
    workspace = await OrganizationService.get_workspace_by_id(validated_org_id, workspace_id)

    db_cards = await CardService.get_cards_by_workspace(workspace_id, validated_org_id)

    return [card.to_response(organization.name, workspace.name) for card in db_cards]


@router.get(
    "/organizations/{organization_id}/cards/reminders",
    tags=["Cards", "API Key Access"],
)
async def api_get_upcoming_reminders(
    organization_id: str, user_info: DualAuthUserInfo = Depends(verify_dual_auth)
) -> list[CardResponse]:
    # Validate that the user has access to this organization
    validated_org_id = await get_organization_id_for_user(user_info, organization_id)

    # Verify organization exists
    organization = await OrganizationService.get_organization_by_id(validated_org_id)

    # Get all cards with reminders across all workspaces in the organization
    db_cards = await CardService.get_cards_with_reminders_by_organization(validated_org_id)

    # A workspace-level API key only ever sees reminders from its own workspace
    if user_info.auth_method == "api_key" and user_info.api_key_level == "workspace":
        db_cards = [card for card in db_cards if card.workspace_id == user_info.api_key_workspace_id]

    # Group cards by workspace to get workspace names
    workspace_names = {}
    for card in db_cards:
        if card.workspace_id not in workspace_names:
            try:
                workspace = await OrganizationService.get_workspace_by_id(
                    validated_org_id, card.workspace_id
                )
                workspace_names[card.workspace_id] = workspace.name
            except Exception:
                workspace_names[card.workspace_id] = "Unknown Workspace"

    return [
        card.to_response(
            organization.name,
            workspace_names.get(card.workspace_id, "Unknown Workspace"),
        )
        for card in db_cards
    ]


@router.post(
    "/organizations/{organization_id}/cards/{card_id}/open",
    tags=["Cards", "API Key Access"],
)
async def api_open_card(
    organization_id: str,
    card_id: str,
    user_info: DualAuthUserInfo = Depends(verify_dual_auth),
) -> CardResponse:
    """
    Ask the connected clients of the organization to open a card's detail dialog.
    """
    # Validate that the user has access to this organization
    validated_org_id = await get_organization_id_for_user(user_info, organization_id)

    # Get the card to verify it exists and belongs to the organization
    card = await CardService.get_card_by_id(card_id)
    if not card or card.organization_id != validated_org_id:
        raise HTTPException(status_code=404, detail="Card not found")

    await verify_user_workspace_access(user_info, validated_org_id, card.workspace_id)

    # Verify organization & workspace exists
    organization = await OrganizationService.get_organization_by_id(validated_org_id)
    workspace = await OrganizationService.get_workspace_by_id(validated_org_id, card.workspace_id)

    # Notify via WebSocket
    card_response = card.to_response(organization.name, workspace.name)
    await websocket_manager.send_open_card_event(card_response, validated_org_id)

    return card_response


@router.post(
    "/organizations/{organization_id}/workspaces/{workspace_id}/cards",
    tags=["Cards", "API Key Access"],
)
async def api_create_card(
    organization_id: str,
    workspace_id: str,
    card_data: CardCreation,
    user_info: DualAuthUserInfo = Depends(verify_dual_auth),
) -> CardResponse:
    # Validate that the user has access to this organization and workspace
    validated_org_id = await get_organization_id_for_user(user_info, organization_id)
    await verify_user_workspace_access(user_info, validated_org_id, workspace_id)

    # Verify organization & workspace exists
    organization = await OrganizationService.get_organization_by_id(validated_org_id)
    workspace = await OrganizationService.get_workspace_by_id(validated_org_id, workspace_id)

    # Create the card
    new_card = await CardService.create_card(
        workspace_id=workspace_id,
        organization_id=validated_org_id,
        card_data=card_data,
        user_info=user_info,
    )
    created_card_response = new_card.to_response(organization.name, workspace.name)
    await websocket_manager.send_new_card_event(created_card_response, validated_org_id)
    return created_card_response


@router.post(
    "/organizations/{organization_id}/workspaces/{workspace_id}/cards/batch",
    tags=["Cards", "API Key Access"],
)
async def api_create_cards_batch(
    organization_id: str,
    workspace_id: str,
    cards_data: list[CardCreation],
    user_info: DualAuthUserInfo = Depends(verify_dual_auth),
) -> list[CardResponse]:
    """
    Create multiple cards in a single request.
    Returns all created cards.
    Sends WebSocket events for each created card.
    """
    # Validate that the user has access to this organization and workspace
    validated_org_id = await get_organization_id_for_user(user_info, organization_id)
    await verify_user_workspace_access(user_info, validated_org_id, workspace_id)

    # Verify organization & workspace exists
    organization = await OrganizationService.get_organization_by_id(validated_org_id)
    workspace = await OrganizationService.get_workspace_by_id(validated_org_id, workspace_id)

    # Collect all created cards
    created_cards_responses = []

    # Process each card creation
    for card_data in cards_data:
        # Create the card
        new_card = await CardService.create_card(
            workspace_id=workspace_id,
            organization_id=validated_org_id,
            card_data=card_data,
            user_info=user_info,
        )
        created_card_response = new_card.to_response(organization.name, workspace.name)
        created_cards_responses.append(created_card_response)

        # Send WebSocket event for each created card
        await websocket_manager.send_new_card_event(created_card_response, validated_org_id)

    return created_cards_responses


@router.patch(
    "/organizations/{organization_id}/workspaces/{workspace_id}/cards/{card_id}",
    tags=["Cards", "API Key Access"],
)
async def api_update_card(
    organization_id: str,
    workspace_id: str,
    card_id: str,
    card_data: CardUpdate,
    user_info: DualAuthUserInfo = Depends(verify_dual_auth),
) -> CardResponse:
    # Validate that the user has access to this organization and workspace
    validated_org_id = await get_organization_id_for_user(user_info, organization_id)
    await verify_user_workspace_access(user_info, validated_org_id, workspace_id)

    # Verify organization & workspace exists
    organization = await OrganizationService.get_organization_by_id(validated_org_id)
    workspace = await OrganizationService.get_workspace_by_id(validated_org_id, workspace_id)

    # Get the card to verify it exists and belongs to the specified workspace/org
    card = await CardService.get_card_by_id(card_id)

    # Verify the card belongs to the specified workspace and organization
    if not card or card.workspace_id != workspace_id or card.organization_id != validated_org_id:
        raise HTTPException(status_code=404, detail="Card not found")

    # Update the card
    updated_card = await CardService.update_card_with_audit(card_id, card_data, user_info.id)

    # Notify via WebSocket
    updated_card_response = updated_card.to_response(organization.name, workspace.name)
    await websocket_manager.send_update_card_event(updated_card_response, validated_org_id)

    return updated_card_response


@router.delete(
    "/organizations/{organization_id}/workspaces/{workspace_id}/cards/{card_id}",
    tags=["Cards", "API Key Access"],
)
async def api_delete_card(
    organization_id: str,
    workspace_id: str,
    card_id: str,
    user_info: DualAuthUserInfo = Depends(verify_dual_auth),
):
    # Validate that the user has access to this organization and workspace
    validated_org_id = await get_organization_id_for_user(user_info, organization_id)
    await verify_user_workspace_access(user_info, validated_org_id, workspace_id)

    # Get the card to verify it exists and belongs to the specified workspace/org
    card = await CardService.get_card_by_id(card_id)

    # Verify the card belongs to the specified workspace and organization
    if not card or card.workspace_id != workspace_id or card.organization_id != validated_org_id:
        raise HTTPException(status_code=404, detail="Card not found")

    # Soft delete the card
    await CardService.delete_card(card_id, user_info.id)

    # Notify via WebSocket
    await websocket_manager.send_delete_card_event(card_id, validated_org_id)

    return {"detail": "Card deleted successfully"}


@router.get(
    "/organizations/{organization_id}/workspaces/{workspace_id}/cards/deleted",
    tags=["Cards"],
)
async def api_get_deleted_cards(
    organization_id: str, workspace_id: str, user_info: UserInfo = Depends(verify_token)
):
    # Verify organization & workspace exists
    await OrganizationService.get_organization_by_id(organization_id)
    await OrganizationService.get_workspace_by_id(organization_id, workspace_id)

    # Get deleted cards
    deleted_cards = await CardService.get_deleted_cards(workspace_id, organization_id)
    return deleted_cards


# Declared after /cards/deleted so that literal path never gets swallowed by {card_id}
@router.get(
    "/organizations/{organization_id}/workspaces/{workspace_id}/cards/{card_id}",
    tags=["Cards", "API Key Access"],
)
async def api_get_card_by_id(
    organization_id: str,
    workspace_id: str,
    card_id: str,
    user_info: DualAuthUserInfo = Depends(verify_dual_auth),
) -> CardResponse:
    """
    Get a single card by ID.
    Deleted cards are moved out of the cards collection, so they return 404 here.
    """
    # Validate that the user has access to this organization and workspace
    validated_org_id = await get_organization_id_for_user(user_info, organization_id)
    await verify_user_workspace_access(user_info, validated_org_id, workspace_id)

    # Verify organization & workspace exists
    organization = await OrganizationService.get_organization_by_id(validated_org_id)
    workspace = await OrganizationService.get_workspace_by_id(validated_org_id, workspace_id)

    # Get the card to verify it exists and belongs to the specified workspace/org
    card = await CardService.get_card_by_id(card_id)

    # Verify the card belongs to the specified workspace and organization
    if not card or card.workspace_id != workspace_id or card.organization_id != validated_org_id:
        raise HTTPException(status_code=404, detail="Card not found")

    return card.to_response(organization.name, workspace.name)


@router.post(
    "/organizations/{organization_id}/workspaces/{workspace_id}/cards/deleted/{deleted_card_id}/restore",
    tags=["Cards"],
)
async def api_restore_card(
    organization_id: str,
    workspace_id: str,
    deleted_card_id: str,
    user_info: UserInfo = Depends(verify_token),
):
    # Verify organization & workspace exists
    organization = await OrganizationService.get_organization_by_id(organization_id)
    workspace = await OrganizationService.get_workspace_by_id(organization_id, workspace_id)

    # Restore the card
    restored_card = await CardService.restore_card(
        workspace_id, organization_id, deleted_card_id, user_info.id
    )

    # Create response
    restored_card_response = restored_card.to_response(organization.name, workspace.name)

    # Notify via WebSocket that a new card was added
    await websocket_manager.send_new_card_event(restored_card_response, organization_id)

    return restored_card_response


@router.patch(
    "/organizations/{organization_id}/workspaces/{workspace_id}/cards/batch/update",
    tags=["Cards"],
)
async def api_update_cards_batch(
    organization_id: str,
    workspace_id: str,
    batch_data: CardUpdateBatchRequest,
    user_info: DualAuthUserInfo = Depends(verify_dual_auth),
) -> list[CardResponse]:
    """
    Update multiple cards in a single request.
    Returns all updated cards.
    Sends a WebSocket event for all updated cards.
    """
    # Validate that the user has access to this organization and workspace
    validated_org_id = await get_organization_id_for_user(user_info, organization_id)
    await verify_user_workspace_access(user_info, validated_org_id, workspace_id)

    # Verify organization & workspace exists
    organization = await OrganizationService.get_organization_by_id(validated_org_id)
    workspace = await OrganizationService.get_workspace_by_id(validated_org_id, workspace_id)

    # Collect all updated cards
    updated_cards_responses = []

    # Process each card update operation
    for update_item in batch_data.cards:
        # Get the card to verify it exists and belongs to the specified workspace/org
        card = await CardService.get_card_by_id(update_item.card_id)

        # Verify the card belongs to the specified workspace and organization
        if not card or card.workspace_id != workspace_id or card.organization_id != validated_org_id:
            raise HTTPException(status_code=404, detail=f"Card {update_item.card_id} not found")

        # Update the card
        updated_card = await CardService.update_card_with_audit(
            update_item.card_id, update_item.update, user_info.id
        )

        # Convert to response and add to list
        updated_card_response = updated_card.to_response(organization.name, workspace.name)
        updated_cards_responses.append(updated_card_response)

    # Send a single WebSocket event for all updated cards
    if updated_cards_responses:
        await websocket_manager.send_update_multiple_cards_event(updated_cards_responses, validated_org_id)

    return updated_cards_responses


@router.patch(
    "/organizations/{organization_id}/workspaces/{workspace_id}/cards/batch/reorder",
    tags=["Cards"],
)
async def api_reorder_cards_batch(
    organization_id: str,
    workspace_id: str,
    batch_data: CardReorderBatchRequest,
    user_info: DualAuthUserInfo = Depends(verify_dual_auth),
) -> list[CardResponse]:
    """
    Reorder multiple cards within collections in a single request.
    Returns all affected cards with updated positions.
    Sends a single WebSocket event for all updated cards.
    """
    # Validate that the user has access to this organization and workspace
    validated_org_id = await get_organization_id_for_user(user_info, organization_id)
    await verify_user_workspace_access(user_info, validated_org_id, workspace_id)

    # Verify organization & workspace exists
    organization = await OrganizationService.get_organization_by_id(validated_org_id)
    workspace = await OrganizationService.get_workspace_by_id(validated_org_id, workspace_id)

    # Collect all affected cards
    all_affected_cards = []

    # Process each card reorder operation
    for reorder_item in batch_data.cards:
        affected_cards = await CardService.reorder_card(
            workspace_id=workspace_id,
            card_id=reorder_item.card_id,
            target_collection_id=reorder_item.collection_id,
            target_position=reorder_item.position,
            user_id=user_info.id,
        )
        for card in affected_cards:
            print(f"- Card ID: {card.id}, New Position: {card.position}, collection_id: {card.collection_id}")
        all_affected_cards.extend(affected_cards)

    # Remove duplicates (same card may be affected multiple times)
    seen_ids = set()
    unique_cards = []
    for card in all_affected_cards:
        if str(card.id) not in seen_ids:
            seen_ids.add(str(card.id))
            unique_cards.append(card)

    # Convert to responses
    card_responses = [card.to_response(organization.name, workspace.name) for card in unique_cards]

    # Send a single WebSocket event for all updated cards
    if card_responses:
        await websocket_manager.send_update_multiple_cards_event(card_responses, validated_org_id)

    return card_responses


@router.patch(
    "/organizations/{organization_id}/workspaces/{workspace_id}/cards/{card_id}/reorder",
    tags=["Cards"],
)
async def api_reorder_card(
    organization_id: str,
    workspace_id: str,
    card_id: str,
    reorder_data: CardReorderRequest,
    user_info: DualAuthUserInfo = Depends(verify_dual_auth),
) -> list[CardResponse]:
    """
    Reorder a card within collections.
    Returns all affected cards with updated positions.
    """
    # Validate that the user has access to this organization and workspace
    validated_org_id = await get_organization_id_for_user(user_info, organization_id)
    await verify_user_workspace_access(user_info, validated_org_id, workspace_id)

    # Verify organization & workspace exists
    organization = await OrganizationService.get_organization_by_id(validated_org_id)
    workspace = await OrganizationService.get_workspace_by_id(validated_org_id, workspace_id)

    # Perform the reordering operation and get all affected cards
    affected_cards = await CardService.reorder_card(
        workspace_id=workspace_id,
        card_id=card_id,
        target_collection_id=reorder_data.collection_id,
        target_position=reorder_data.position,
        user_id=user_info.id,
    )

    # Convert to responses
    card_responses = [card.to_response(organization.name, workspace.name) for card in affected_cards]

    # Send WebSocket events for ALL affected cards
    for card_response in card_responses:
        await websocket_manager.send_update_card_event(card_response, validated_org_id)

    return card_responses


@router.post(
    "/organizations/{organization_id}/workspaces/{workspace_id}/cards/copy",
    tags=["Cards"],
)
async def api_copy_cards(
    organization_id: str,
    workspace_id: str,
    copy_data: CardCopyRequest,
    user_info: DualAuthUserInfo = Depends(verify_dual_auth),
) -> list[CardResponse]:
    """
    Copy one or more cards into another workspace (possibly another organization).
    Creates fully independent cards with cloned content, authors and audit history.
    The original cards each get a new "copied" audit log entry.
    """
    # Validate that the user has access to the source organization and workspace
    validated_org_id = await get_organization_id_for_user(user_info, organization_id)
    await verify_user_workspace_access(user_info, validated_org_id, workspace_id)

    # Validate that the user has access to the destination organization and workspace too
    await verify_user_workspace_access(
        user_info, copy_data.target_organization_id, copy_data.target_workspace_id
    )

    # Verify source & target orgs/workspaces exist, fetching each only once for
    # the whole batch (reused below for both card responses and audit log details)
    source_organization = await OrganizationService.get_organization_by_id(validated_org_id)
    source_workspace = await OrganizationService.get_workspace_by_id(validated_org_id, workspace_id)
    target_organization = await OrganizationService.get_organization_by_id(copy_data.target_organization_id)
    target_workspace = await OrganizationService.get_workspace_by_id(
        copy_data.target_organization_id, copy_data.target_workspace_id
    )

    new_card_responses = []
    for card_id in copy_data.card_ids:
        card = await CardService.get_card_by_id(card_id)
        if not card or card.workspace_id != workspace_id or card.organization_id != validated_org_id:
            raise HTTPException(status_code=404, detail=f"Card {card_id} not found")

        new_card = await CardService.copy_card_to_workspace(
            card=card,
            source_organization_name=source_organization.name,
            source_workspace_name=source_workspace.name,
            target_organization_id=copy_data.target_organization_id,
            target_organization_name=target_organization.name,
            target_workspace_id=copy_data.target_workspace_id,
            target_workspace_name=target_workspace.name,
            user_id=user_info.id,
        )

        new_card_response = new_card.to_response(target_organization.name, target_workspace.name)
        new_card_responses.append(new_card_response)

        # Notify anyone connected to the destination organization of the new card
        await websocket_manager.send_new_card_event(new_card_response, copy_data.target_organization_id)

    return new_card_responses
