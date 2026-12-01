import re
from typing import List, Optional

from app.data.llm import anthropic_client
from app.domain.fix_advisor_entities import FixRecommendation
from app.domain.repositories import IFixCatalogRepository


def _extract_section(body: str, variant: Optional[str]) -> str:
    if variant:
        marker = f"(`{variant}`)"
        idx = body.find(marker)
        if idx != -1:
            start = body.rfind("## Variant:", 0, idx + len(marker))
            if start == -1:
                start = idx
            next_variant = body.find("## Variant:", idx + len(marker))
            end = next_variant if next_variant != -1 else len(body)
            return body[start:end]
    return body


def _extract_steps(section: str) -> List[str]:
    return [
        line.strip()[2:].strip()
        for line in section.splitlines()
        if line.strip().startswith("- ")
    ]


def _extract_sql(section: str, station_op: int, db_name: Optional[str]) -> Optional[str]:
    match = re.search(r"```sql\n(.*?)```", section, re.DOTALL)
    if not match:
        return None
    sql = match.group(1).strip()
    sql = sql.replace("{{station_op}}", str(station_op))
    if db_name:
        sql = sql.replace("{{db}}", db_name)
    return sql


def _extract_summary(section: str) -> str:
    for line in section.splitlines():
        stripped = line.strip()
        if stripped and not stripped.startswith("#") and not stripped.startswith("-") and not stripped.startswith("**"):
            return stripped
    return "See catalog entry."


def _fallback_from_entry(body: str, code: int, variant: Optional[str], station_op: int, db_name: Optional[str]) -> FixRecommendation:
    section = _extract_section(body, variant)
    return FixRecommendation(
        code=code,
        variant=variant,
        summary=_extract_summary(section),
        steps=_extract_steps(section),
        suggested_sql=_extract_sql(section, station_op, db_name),
        confidence_source="catalog",
    )


def _parse_llm_text(text: str) -> tuple[str, List[str], Optional[str]]:
    summary = ""
    steps: List[str] = []
    sql: Optional[str] = None
    for line in text.splitlines():
        stripped = line.strip()
        if stripped.lower().startswith("summary:"):
            summary = stripped.split(":", 1)[1].strip()
        elif stripped.startswith("- "):
            steps.append(stripped[2:].strip())
        elif stripped.lower().startswith("sql:"):
            value = stripped.split(":", 1)[1].strip()
            sql = None if value.lower() == "none" else value
    if not summary:
        summary = text.strip().splitlines()[0] if text.strip() else "No recommendation available."
    return summary, steps, sql


class FixAdvisorUseCase:
    def __init__(self, repo: IFixCatalogRepository):
        self.repo = repo

    def recommend(
        self,
        code: int,
        variant: Optional[str],
        station_op: int,
        raw_context: str,
        db_name: Optional[str] = None,
    ) -> FixRecommendation:
        entry = self.repo.get_entry(code)

        if entry is None:
            if not anthropic_client.is_available():
                return FixRecommendation(
                    code=code,
                    variant=variant,
                    summary="No catalog entry for this error code and LLM is not configured.",
                    steps=[],
                    suggested_sql=None,
                    confidence_source="unavailable",
                )
            suggestion_text = anthropic_client.get_recommendation_text(
                catalog_body=f"(no prior catalog entry for error code {code})",
                raw_context=raw_context,
            )
            self.repo.create_learned_entry(code, raw_context, suggestion_text)
            summary, steps, sql = _parse_llm_text(suggestion_text)
            if sql and db_name:
                sql = sql.replace("{{db}}", db_name).replace("{{station_op}}", str(station_op))
            return FixRecommendation(
                code=code, variant=variant, summary=summary, steps=steps,
                suggested_sql=sql, confidence_source="llm",
            )

        if not anthropic_client.is_available():
            return _fallback_from_entry(entry.body, code, variant, station_op, db_name)

        try:
            suggestion_text = anthropic_client.get_recommendation_text(
                catalog_body=_extract_section(entry.body, variant),
                raw_context=raw_context,
            )
            summary, steps, sql = _parse_llm_text(suggestion_text)
            if sql and db_name:
                sql = sql.replace("{{db}}", db_name).replace("{{station_op}}", str(station_op))
            return FixRecommendation(
                code=code, variant=variant, summary=summary, steps=steps,
                suggested_sql=sql, confidence_source="llm",
            )
        except Exception:
            return _fallback_from_entry(entry.body, code, variant, station_op, db_name)

    def record_success(self, code: int, variant: Optional[str]) -> None:
        self.repo.record_success(code, variant)
