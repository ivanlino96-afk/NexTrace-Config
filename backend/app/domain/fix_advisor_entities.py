from dataclasses import dataclass
from typing import Optional, List

@dataclass
class FixCatalogEntry:
    code: int
    severity: Optional[int]
    category: Optional[str]
    variants: List[str]
    success_count: int
    last_resolved: Optional[str]
    source: str  # seed | learned | manual
    body: str

@dataclass
class FixRecommendation:
    code: int
    variant: Optional[str]
    summary: str
    steps: List[str]
    suggested_sql: Optional[str]
    confidence_source: str  # catalog | llm | unavailable
