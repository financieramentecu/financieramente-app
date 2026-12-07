#!/bin/sh
set -eu

umask 077
chmod 600 /opt/financieramente/.env
python3 - <<'PYCODE'
import json
import os
from pathlib import Path

enabled = os.environ.get("GHL_IMPORT_ENABLED") == "true"
path = Path("/opt/financieramente/.env")
keys = (
    "GHL_IMPORT_N8N_URL", "GHL_IMPORT_N8N_TOKEN", "GHL_IMPORT_CALLBACK_TOKEN", "GHL_IMPORT_LOCATION_ID", "GHL_IMPORT_STAGE_MAP",
    "GHL_IMPORT_OWNER_MAP", "GHL_IMPORT_LEGACY_CONTACT_MAP",
)
ghl_keys = {"GHL_IMPORT_ENABLED", "GHL_IMPORT_TOKEN", *keys}
other_lines = [line for line in path.read_text(encoding="utf-8").splitlines()
               if line.partition("=")[0] not in ghl_keys]
with path.open("w", encoding="utf-8") as env_file:
    env_file.write("\n".join(other_lines) + "\n")
    env_file.write(f"GHL_IMPORT_ENABLED={'true' if enabled else 'false'}\n")
    if enabled:
        for name in keys:
            value = os.environ.get(name, "").strip()
            if name.endswith("_MAP") and value:
                try:
                    value = json.dumps(json.loads(value), separators=(",", ":"))
                except ValueError:
                    # Preserve invalid JSON so the CRM can report the configuration error.
                    pass
            value = value.replace("'", "\\'").replace("\r", "").replace("\n", "")
            env_file.write(f"{name}='{value}'\n")
PYCODE
install -m 600 /opt/financieramente/.env /opt/financieramente/docker/.env
