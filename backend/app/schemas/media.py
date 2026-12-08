from __future__ import annotations

from datetime import datetime
from typing import Any, Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field


class MediaJobCreate(BaseModel):
    job_type: Literal["manim_explainer"] = "manim_explainer"
    params: dict[str, Any] = Field(default_factory=dict)


class MediaJobOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    job_type: str
    status: str
    params_json: dict[str, Any]
    output_path: str | None
    error_message: str | None
    created_at: datetime
    updated_at: datetime
