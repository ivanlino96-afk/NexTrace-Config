import os
from pathlib import Path

from dotenv import load_dotenv

load_dotenv(Path(__file__).resolve().parent.parent.parent / ".env")

AZURE_TENANT_ID = os.getenv("AZURE_TENANT_ID", "")
AZURE_CLIENT_ID = os.getenv("AZURE_CLIENT_ID", "")

CORS_ORIGINS = [
    origin.strip()
    for origin in os.getenv("CORS_ORIGINS", "http://localhost:3000").split(",")
    if origin.strip()
]

VAULT_PATH = os.getenv("VAULT_PATH", "")
ANTHROPIC_API_KEY = os.getenv("ANTHROPIC_API_KEY", "")
FIX_ADVISOR_MODEL = os.getenv("FIX_ADVISOR_MODEL", "claude-sonnet-4-6")
INDEX_CHECK_INTERVAL_HOURS = float(os.getenv("INDEX_CHECK_INTERVAL_HOURS", "6"))
MAPPING_AGENT_MODEL = os.getenv("MAPPING_AGENT_MODEL", "claude-sonnet-4-6")
MAPPING_SCAN_INTERVAL_HOURS = float(os.getenv("MAPPING_SCAN_INTERVAL_HOURS", "24"))
MAPPING_SCAN_HOUR = int(os.getenv("MAPPING_SCAN_HOUR", "2"))
SITES_JSON = os.getenv("NHC_SITES_JSON", "")
ACCESS_REQUEST_EMAIL = os.getenv("NHC_ACCESS_REQUEST_EMAIL", "ivan.lino@nexteer.com")

DATA_DIR = Path(os.getenv("NHC_DATA_DIR", str(Path(__file__).resolve().parent.parent.parent))).resolve()
DATA_DIR.mkdir(parents=True, exist_ok=True)
