import os
from datetime import datetime, timezone
from typing import Optional

import yaml

from app.core.config import VAULT_PATH
from app.domain.fix_advisor_entities import FixCatalogEntry
from app.domain.repositories import IFixCatalogRepository

CODES_SUBDIR = os.path.join("NexTrace Fix Catalog", "codes")


def _codes_dir() -> str:
    return os.path.join(VAULT_PATH, CODES_SUBDIR)


def _entry_path(code: int) -> str:
    return os.path.join(_codes_dir(), f"error-{code}.md")


def _split_frontmatter(content: str) -> tuple[dict, str]:
    parts = content.split("---", 2)
    if len(parts) < 3:
        return {}, content
    frontmatter = yaml.safe_load(parts[1]) or {}
    body = parts[2].lstrip("\n")
    return frontmatter, body


def _render(frontmatter: dict, body: str) -> str:
    fm_yaml = yaml.safe_dump(frontmatter, sort_keys=False, default_flow_style=None)
    return f"---\n{fm_yaml}---\n\n{body}"


class VaultFixRepository(IFixCatalogRepository):
    def get_entry(self, code: int) -> Optional[FixCatalogEntry]:
        if not os.path.isdir(VAULT_PATH):
            return None
        path = _entry_path(code)
        if not os.path.isfile(path):
            return None
        with open(path, "r", encoding="utf-8") as f:
            content = f.read()
        frontmatter, body = _split_frontmatter(content)
        return FixCatalogEntry(
            code=frontmatter.get("code", code),
            severity=frontmatter.get("severity"),
            category=frontmatter.get("category"),
            variants=frontmatter.get("variants") or [],
            success_count=frontmatter.get("success_count", 0),
            last_resolved=frontmatter.get("last_resolved"),
            source=frontmatter.get("source", "manual"),
            body=body,
        )

    def create_learned_entry(self, code: int, raw_context: str, suggested_body: str) -> FixCatalogEntry:
        if not os.path.isdir(VAULT_PATH):
            raise FileNotFoundError(f"VAULT_PATH no accesible: {VAULT_PATH}")

        os.makedirs(_codes_dir(), exist_ok=True)

        frontmatter = {
            "code": code,
            "severity": None,
            "category": None,
            "variants": [],
            "success_count": 0,
            "last_resolved": None,
            "source": "learned",
        }
        body = (
            "## Raw context\n"
            f"{raw_context}\n\n"
            "## AI-suggested (unverified)\n"
            f"{suggested_body}\n\n"
            "## Resolution Log\n"
            "_(empty — populated automatically as cases are resolved)_\n"
        )

        with open(_entry_path(code), "w", encoding="utf-8") as f:
            f.write(_render(frontmatter, body))

        return FixCatalogEntry(
            code=code,
            severity=None,
            category=None,
            variants=[],
            success_count=0,
            last_resolved=None,
            source="learned",
            body=body,
        )

    def record_success(self, code: int, variant: Optional[str]) -> None:
        if not os.path.isdir(VAULT_PATH):
            return
        path = _entry_path(code)
        if not os.path.isfile(path):
            return

        with open(path, "r", encoding="utf-8") as f:
            content = f.read()
        frontmatter, body = _split_frontmatter(content)

        now_iso = datetime.now(timezone.utc).isoformat(timespec="seconds")
        frontmatter["success_count"] = frontmatter.get("success_count", 0) + 1
        frontmatter["last_resolved"] = now_iso

        log_line = f"- {now_iso} — resolved" + (f" (variant: {variant})" if variant else "")
        placeholder = "_(empty — populated automatically as cases are resolved)_"
        if placeholder in body:
            body = body.replace(placeholder, log_line)
        elif "## Resolution Log" in body:
            body = body.rstrip("\n") + f"\n{log_line}\n"
        else:
            body = body.rstrip("\n") + f"\n\n## Resolution Log\n{log_line}\n"

        with open(path, "w", encoding="utf-8") as f:
            f.write(_render(frontmatter, body))
