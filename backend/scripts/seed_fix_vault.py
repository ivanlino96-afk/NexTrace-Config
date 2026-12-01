"""
Migra TRACE_ERROR_CATALOG (exportado a JSON por frontend/scripts/export-catalog.ts)
a NexTrace Fix Catalog/codes/error-{code}.md dentro del vault de Obsidian.

Corrida unica. No sobrescribe archivos existentes con source != 'seed'
(preserva ediciones manuales o aprendidas por el agente).
"""
import json
import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))

import yaml

from app.core.config import VAULT_PATH

CATALOG_JSON = os.path.join(os.path.dirname(__file__), "trace_error_catalog.json")
CODES_DIR = os.path.join(VAULT_PATH, "NexTrace Fix Catalog", "codes")

SQL_PATTERN_TEMPLATE = (
    "UPDATE [{{db}}].[dbo].[TA_BUFFER_TABLE] WITH (ROWLOCK)\n"
    "SET    PROCESSING_ERROR = 0\n"
    "WHERE  StationOP        = {{station_op}}\n"
    "  AND  PROCESSING_ERROR = %d\n"
    ";"
)


def _has_run_sql(steps: list[dict]) -> bool:
    return any(step.get("action") == "run_sql" for step in steps)


def _troubleshooting_block(steps: list[dict], heading_level: str) -> str:
    lines = [f"{heading_level} Troubleshooting"]
    for step in steps:
        lines.append(f"- **{step['label']}**: {step['description']}")
    return "\n".join(lines) + "\n"


def _sql_pattern_block(code: int, heading_level: str) -> str:
    return f"{heading_level} Suggested SQL pattern\n```sql\n{SQL_PATTERN_TEMPLATE % code}\n```\n"


def _build_markdown(entry: dict) -> str:
    code = entry["code"]
    variants = entry.get("variants") or []
    variant_ids = [v["id"] for v in variants]

    frontmatter = {
        "code": code,
        "severity": entry["severity"],
        "category": entry["category"],
        "variants": variant_ids,
        "success_count": 0,
        "last_resolved": None,
        "source": "seed",
    }
    fm_yaml = yaml.safe_dump(frontmatter, sort_keys=False, default_flow_style=None)

    body_parts = ["## Condition", entry["condition"]]
    if entry.get("params"):
        body_parts.append(f"**Params:** {entry['params']}")
    body_parts.append(f"**Message template:** `{entry['messageTemplate']}`\n")

    if variants:
        for variant in variants:
            body_parts.append(f"## Variant: {variant['label']} (`{variant['id']}`)")
            body_parts.append(variant["description"] + "\n")
            body_parts.append(_troubleshooting_block(variant["troubleshooting"], "###"))
            if _has_run_sql(variant["troubleshooting"]):
                body_parts.append(_sql_pattern_block(code, "###"))
    else:
        body_parts.append(_troubleshooting_block(entry["troubleshooting"], "##"))
        if _has_run_sql(entry["troubleshooting"]):
            body_parts.append(_sql_pattern_block(code, "##"))

    body_parts.append("## Resolution Log")
    body_parts.append("_(empty — populated automatically as cases are resolved)_\n")

    return f"---\n{fm_yaml}---\n\n" + "\n".join(body_parts)


def main():
    if not os.path.isdir(VAULT_PATH):
        print(f"VAULT_PATH no accesible: {VAULT_PATH}")
        sys.exit(1)

    os.makedirs(CODES_DIR, exist_ok=True)

    with open(CATALOG_JSON, "r", encoding="utf-8") as f:
        catalog = json.load(f)

    created, skipped = 0, 0
    for entry in catalog:
        code = entry["code"]
        path = os.path.join(CODES_DIR, f"error-{code}.md")

        if os.path.exists(path):
            with open(path, "r", encoding="utf-8") as existing:
                content = existing.read()
            if content.startswith("---"):
                try:
                    fm = yaml.safe_load(content.split("---")[1])
                    if fm and fm.get("source") != "seed":
                        print(f"Skip error-{code}.md (source={fm.get('source')}, no se sobrescribe)")
                        skipped += 1
                        continue
                except yaml.YAMLError:
                    pass

        with open(path, "w", encoding="utf-8") as out:
            out.write(_build_markdown(entry))
        created += 1
        print(f"Written error-{code}.md")

    print(f"\nDone. {created} written, {skipped} skipped.")


if __name__ == "__main__":
    main()
