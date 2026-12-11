"""Optional edition settings for controlled compliance exports."""
import json
import os
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
CONFIG_PATH = os.environ.get('TIBATRACE_DOC_CONFIG')
CONFIG = json.loads((ROOT / CONFIG_PATH).read_text()) if CONFIG_PATH else {}
EDITION = CONFIG.get('edition', '2026-10-26')
DISPLAY_DATE = CONFIG.get('display_date', '26 October 2026')
TMP = ROOT / CONFIG.get('tmp', 'tmp/document-branding')
PACK_NAME = CONFIG.get('name', 'TibaTrace_Esenai_Group_Branded_Documents_2026-10-26')
