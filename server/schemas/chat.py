"""Input schemas for the chat HTTP API."""
from pydantic import BaseModel, ConfigDict, Field, SecretStr

from server.schemas.care_tools import PetAge, PetSpecies, SpecialCare


class Login(BaseModel):
    password: SecretStr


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


class AuthenticationResult(BaseModel):
    authenticated: bool


class ErrorDetail(BaseModel):
    code: str
    message: str


class ErrorResponse(BaseModel):
    error: ErrorDetail


class ConversationCreated(BaseModel):
    schema_version: str
    conversation_id: str


class ChatBootstrap(ConversationCreated):
    session_id: str
    cats: list[dict]
    mode_label: str
    recorders: list[str]


class PetSaved(BaseModel):
    cat: dict


class ConversationSnapshot(ConversationCreated):
    messages: list[dict]
    pending_follow_up: dict | None
    pending_follow_ups: list[dict]
    selected_cat: str | None
    tool_results: list[dict]
    running_message_id: str | None


class TurnResult(ConversationCreated):
    message_id: str
    status: str
    reply: str
    tool_results: list[dict]
    pending_follow_up: dict | None
    pending_follow_ups: list[dict]
    error: ErrorDetail | None = None


class ChatResult(TurnResult):
    results: list[dict]
    follow_up: dict | None
