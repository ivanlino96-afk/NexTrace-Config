import json
import logging

logger = logging.getLogger(__name__)

_SCAN_TARGETS_FILE = "mapping_scan_targets.json"


def load_scan_targets() -> list[str]:
    try:
        with open(_SCAN_TARGETS_FILE, "r", encoding="utf-8") as f:
            return list(json.load(f).get("databases", []))
    except FileNotFoundError:
        return []
    except Exception as e:
        logger.error("Failed to load scan targets from %s: %s", _SCAN_TARGETS_FILE, e)
        return []


def save_scan_targets(targets: list[str]) -> None:
    try:
        with open(_SCAN_TARGETS_FILE, "w", encoding="utf-8") as f:
            json.dump({"databases": targets}, f, indent=4)
    except Exception as e:
        logger.error("Failed to save scan targets to %s: %s", _SCAN_TARGETS_FILE, e)
