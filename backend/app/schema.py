"""First start on an empty database (Render, Neon...): creates the tables.

With Docker Compose, TimescaleDB runs schema.sql itself and this does nothing. A plain PostgreSQL gets the same
tables without the TimescaleDB features: `time_bucket` and `telemetry_hourly` are then ordinary SQL."""
from __future__ import annotations

import os
import re

from .core import engine

PLAIN = """
CREATE FUNCTION time_bucket(w INTERVAL, t TIMESTAMPTZ) RETURNS TIMESTAMPTZ LANGUAGE sql IMMUTABLE
  AS $$ SELECT date_bin(w, t, TIMESTAMPTZ '2000-01-03 00:00:00+00') $$;
CREATE INDEX ecg_blocks_animal_ts ON ecg_blocks (animal_id, ts DESC);
"""


def plain_schema(sql: str) -> str:
    """schema.sql without what only TimescaleDB understands."""
    sql = re.sub(r"--[^\n]*", "", sql)
    out = []
    for stmt in sql.split(";"):
        s = stmt.strip()
        if not s or "EXTENSION IF NOT EXISTS timescaledb" in s or "timescaledb.compress" in s or re.match(r"SELECT (create_hypertable|add_\w+_policy)", s):
            continue
        if "timescaledb.continuous" in s:
            s = s.replace("CREATE MATERIALIZED VIEW", "CREATE VIEW").replace(" WITH (timescaledb.continuous)", "")
            out.append(PLAIN.strip().rstrip(";"))
        out.append(s)
    return ";\n".join(out) + ";"


async def create_schema() -> None:
    path = os.path.join(os.path.dirname(os.path.dirname(__file__)), "schema.sql")
    async with engine.begin() as conn:
        raw = (await conn.get_raw_connection()).driver_connection
        if await raw.fetchval("SELECT to_regclass('public.users') IS NULL"):
            await raw.execute(plain_schema(open(path, encoding="utf-8").read()))
            print("[VetPulse] database created", flush=True)
        elif await raw.fetchval("SELECT NOT EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'timescaledb')"):
            await raw.execute("DELETE FROM ecg_blocks WHERE ts < now() - INTERVAL '30 days'")  # TimescaleDB has a policy for this
