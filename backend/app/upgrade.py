"""Small, safe table upgrades. `create_all` creates missing tables but never adds a column to an existing one."""
from __future__ import annotations

import logging

from sqlalchemy import Engine, inspect, text

log = logging.getLogger("animated")

# (table, column, type). Only add columns that may be empty: rows saved before the upgrade keep NULL, never a guess.
NEW_COLUMNS = [("sessions", "character", "VARCHAR(16)")]


def add_missing_columns(engine: Engine) -> list[str]:
    """Adds each missing column and changes nothing else. Safe to run at every start. Returns what was added."""
    added = []
    for table, column, sql_type in NEW_COLUMNS:
        if column in {c["name"] for c in inspect(engine).get_columns(table)}:
            continue
        with engine.begin() as conn:
            conn.execute(text(f'ALTER TABLE "{table}" ADD COLUMN "{column}" {sql_type}'))
        added.append(f"{table}.{column}")
        log.info("Database upgraded: added column %s.%s", table, column)
    return added
