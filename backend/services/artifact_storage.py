"""Resolve registered workspace artifacts without depending on a host's drive paths."""

from pathlib import Path, PurePosixPath
import re
from uuid import UUID


def workspace_artifact_relative(storage_key: str, user_id: str) -> Path:
    parts = storage_key.split("/")
    if len(parts) != 6 or parts[0] != "users" or parts[2] != "studies" or parts[4] != "models":
        raise ValueError("Invalid workspace artifact storage key")
    owner, workspace = str(UUID(parts[1])), str(UUID(parts[3]))
    if owner != str(UUID(user_id)) or PurePosixPath(storage_key).parts != tuple(parts):
        raise ValueError("Invalid workspace artifact owner or storage key")
    filename = parts[5]
    if not re.fullmatch(r"[A-Za-z0-9][A-Za-z0-9_.-]{0,190}\.(?:pkl|joblib)", filename):
        raise ValueError("Invalid workspace artifact filename")
    return Path(f"user_{owner}", "trained-models", f"study_{workspace}", filename)
