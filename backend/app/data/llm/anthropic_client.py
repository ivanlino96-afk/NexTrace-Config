import json

from app.core.config import ANTHROPIC_API_KEY, FIX_ADVISOR_MODEL, MAPPING_AGENT_MODEL

SYSTEM_PROMPT = """You are a manufacturing traceability troubleshooting assistant for NexTrace.
Given an error entry from a fault catalog (condition, known troubleshooting steps, SQL patterns)
and the raw context of the current occurrence, produce a short, concrete recommendation.

Respond with plain text only, structured as:
Summary: <one sentence>
Steps:
- <step 1>
- <step 2>
SQL: <a single T-SQL statement if one clearly applies, or 'none'>
"""

MAPPING_SYSTEM_PROMPT = """You are a manufacturing data-mapping assistant for NexTrace.
Given an unmapped DATA header name from a traceability buffer table, a few raw sample values
observed for it, and the list of known component names for that operation, classify the header.

Respond with ONLY a JSON object, no prose, no markdown fences, with exactly these keys:
{
  "suggested_numeric": <bool, true if the sample values represent a numeric measurement>,
  "suggested_x_axis": <bool, true if this looks like a chart X-axis value>,
  "suggested_y_axis": <bool, true if this looks like a chart Y-axis value>,
  "suggested_role": <one of "process_value", "component", "lot">,
  "candidate_components": <array of strings, a subset of the given candidate component names that this header could identify, or empty>,
  "confidence": <one of "high", "low">,
  "rationale": <short string explaining the classification>
}
"""


def is_available() -> bool:
    return bool(ANTHROPIC_API_KEY)


def get_recommendation_text(catalog_body: str, raw_context: str) -> str:
    import anthropic

    client = anthropic.Anthropic(api_key=ANTHROPIC_API_KEY)
    user_msg = f"Catalog entry:\n{catalog_body}\n\nCurrent occurrence context:\n{raw_context}"

    message = client.messages.create(
        model=FIX_ADVISOR_MODEL,
        max_tokens=512,
        system=SYSTEM_PROMPT,
        messages=[{"role": "user", "content": user_msg}],
    )
    return message.content[0].text.strip()


# Callers use this prefix to tell a fallback apart from a genuine low-confidence
# classification (the mapping scan retries fallbacks but reuses real ones).
CLASSIFICATION_FAILED_PREFIX = "classification failed: "


def _classification_fallback(reason: str) -> dict:
    return {
        "suggested_numeric": False,
        "suggested_x_axis": False,
        "suggested_y_axis": False,
        "suggested_role": "process_value",
        "candidate_components": [],
        "confidence": "low",
        "rationale": f"{CLASSIFICATION_FAILED_PREFIX}{reason}",
    }


def classify_mapping_header(header: str, sample_values: list[str], candidate_components: list[str]) -> dict:
    import anthropic

    try:
        client = anthropic.Anthropic(api_key=ANTHROPIC_API_KEY)
        user_msg = (
            f"Header: {header}\n"
            f"Sample values: {sample_values}\n"
            f"Candidate components: {candidate_components}"
        )

        message = client.messages.create(
            model=MAPPING_AGENT_MODEL,
            max_tokens=512,
            system=MAPPING_SYSTEM_PROMPT,
            messages=[{"role": "user", "content": user_msg}],
        )
        parsed = json.loads(message.content[0].text)
        return {
            "suggested_numeric": parsed["suggested_numeric"],
            "suggested_x_axis": parsed["suggested_x_axis"],
            "suggested_y_axis": parsed["suggested_y_axis"],
            "suggested_role": parsed["suggested_role"],
            "candidate_components": parsed["candidate_components"],
            "confidence": parsed["confidence"],
            "rationale": parsed["rationale"],
        }
    except Exception as e:
        return _classification_fallback(str(e))
