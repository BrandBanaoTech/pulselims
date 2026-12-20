from typing import List
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, model_validator


class ReportResultInput(BaseModel):
    lab_test_id: UUID
    parameter_id: UUID
    result_value: str = Field(..., max_length=1000)

    model_config = ConfigDict(str_strip_whitespace=False)


class ReportDraftUpdate(BaseModel):
    clinical_notes: str = Field(default="", max_length=4000)
    results: List[ReportResultInput] = Field(default_factory=list, max_length=1000)

    @model_validator(mode="after")
    def reject_duplicate_parameters(self) -> "ReportDraftUpdate":
        keys = [(row.lab_test_id, row.parameter_id) for row in self.results]
        if len(keys) != len(set(keys)):
            raise ValueError("A parameter can only appear once per report.")
        return self


class ReportReviewPresenceInput(BaseModel):
    session_id: UUID
