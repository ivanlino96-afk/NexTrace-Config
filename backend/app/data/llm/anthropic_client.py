from app.core.config import ANTHROPIC_API_KEY, FIX_ADVISOR_MODEL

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
