from pydantic import BaseModel, Field
from typing import Any, Dict, Optional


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
