"""Input schemas for the chat HTTP API."""
from pydantic import BaseModel, ConfigDict, Field

from server.schemas.care_tools import PetAge, PetSpecies, SpecialCare


class Message(BaseModel):
    model_config = ConfigDict(extra='forbid')
    message_id: str = Field(min_length=8,max_length=128)
    text: str = Field(min_length=1,max_length=6000)
    cat_id: str | None = Field(default=None,max_length=128)
    recorded_by: str | None = Field(default=None,min_length=1,max_length=80)


class ChatMessage(BaseModel):
    model_config = ConfigDict(extra='forbid')
    request_id: str = Field(min_length=8,max_length=128)
    message: str = Field(min_length=1,max_length=6000)
    cat_id: str | None = Field(default=None,max_length=128)
    recorded_by: str | None = Field(default=None,min_length=1,max_length=80)
    conversation_id: str | None = Field(default=None,max_length=128)


class NewPet(BaseModel):
    model_config = ConfigDict(extra='forbid', str_strip_whitespace=True)
    request_id: str = Field(min_length=8, max_length=128)
    name: str = Field(min_length=1, max_length=80)
    species: PetSpecies | None = None
    age: PetAge | None = None
    special_care: SpecialCare | None = None
    meals_per_day: int | None = Field(default=None, strict=True, ge=1, le=12)


class EmailReport(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    recipient: str = Field(min_length=3, max_length=254)
    days: int = Field(default=30, strict=True, ge=1, le=90)
