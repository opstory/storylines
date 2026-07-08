from pydantic import BaseModel, Field
from typing import Optional


# Collections
class Collection(BaseModel):
    id: str = Field(alias="_id")
    name: str

    class Config:
        populate_by_name = True


class CollectionCreation(BaseModel):
    name: str


class CollectionUpdate(BaseModel):
    name: Optional[str] = None
