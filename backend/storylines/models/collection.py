from pydantic import BaseModel, Field
from typing import Any, Dict, List, Optional


# Collections
class Collection(BaseModel):
    id: str = Field(alias="_id")
    name: str

    # Dynamic collections
    is_dynamic: bool = False
    filters: Optional[Dict[str, Any]] = None

    class Config:
        populate_by_name = True


class CollectionCreation(BaseModel):
    name: str

    # Dynamic collections
    is_dynamic: bool = False
    filters: Optional[Dict[str, Any]] = None


class CollectionUpdate(BaseModel):
    name: Optional[str] = None

    # Dynamic collections
    filters: Optional[Dict[str, Any]] = None


def ongoing_todos_filters() -> Dict[str, Any]:
    """
    Filters of the default dynamic collection: ongoing todo cards, most urgent first.

    Keys mirror the frontend DynamicCollectionFilters shape
    (frontend/src/app/models/backlog-filter.ts), which is the only reader of this dict.
    """
    return {
        "titleContains": "",
        "tags": [],
        "status": ["ongoing"],
        "types": ["todo"],
        "source": [],
        "user": None,
        "withReminder": None,
        "isUnread": None,
        "dateRange": {"start": None, "end": None},
        "sortBy": "deadline",
        "sortDirection": "asc",
    }


def default_collections() -> List[Collection]:
    """Collections every new workspace starts with."""
    return [
        Collection(_id="incident-default", name="Incidents"),
        Collection(_id="todo-default", name="À faire"),
        Collection(
            _id="ongoing-todos-default",
            name="Tâches en cours",
            is_dynamic=True,
            filters=ongoing_todos_filters(),
        ),
    ]
