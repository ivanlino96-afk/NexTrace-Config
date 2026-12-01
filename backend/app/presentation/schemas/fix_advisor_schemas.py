from typing import List, Optional
from pydantic import BaseModel


class FixRecommendRequest(BaseModel):
    code: int
    variant: Optional[str] = None
    station_op: int
    raw_context: str = ""
    db_name: Optional[str] = None


class FixRecommendResponse(BaseModel):
    code: int
    variant: Optional[str]
    summary: str
    steps: List[str]
    suggested_sql: Optional[str]
    confidence_source: str


class RecordSuccessRequest(BaseModel):
    code: int
    variant: Optional[str] = None


class RecordSuccessResponse(BaseModel):
    recorded: bool


class FixAdvisorStatusResponse(BaseModel):
    llm_available: bool
