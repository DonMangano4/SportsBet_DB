"""Arrêt de publication : toujours daté, jamais permanent."""
from __future__ import annotations

import datetime as dt
import json
from pathlib import Path


def stop_active(data: dict, today: dt.date) -> tuple[bool, str | None]:
    """(arrêt actif, motif). Actif seulement si `publication.stop_until` est une date >= aujourd'hui."""
    publication = (data or {}).get("publication") or {}
    until = publication.get("stop_until")
    if not until:
        return False, None
    try:
        end = dt.date.fromisoformat(str(until))
    except ValueError:
        return True, f"stop_until illisible ({until}) : par prudence, publication arrêtée"   # fail closed sur une valeur invalide
    if today <= end:
        return True, publication.get("reason") or f"arrêt jusqu'au {end.isoformat()}"
    return False, None


def load_stop(path: str, today: dt.date) -> tuple[bool, str | None]:
    try:
        return stop_active(json.loads(Path(path).read_text(encoding="utf-8")), today)
    except (OSError, ValueError):
        return True, "fichier des règles illisible : par prudence, publication arrêtée"
