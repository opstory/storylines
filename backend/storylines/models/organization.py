from pydantic import BaseModel, Field
from beanie import Document


# Organizations
class OrganizationDisplay(BaseModel):
    id: str = Field(alias="_id")
    name: str

    class Config:
        populate_by_name = True


class Organization(Document):
    name: str

    class Settings:
        name = "organizations"
