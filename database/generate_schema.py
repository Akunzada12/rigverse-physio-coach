"""Print the PostgreSQL schema for the ORM models (see the header of schema.sql)."""
import os
os.environ.setdefault("DATABASE_URL", "sqlite:///:memory:")
os.environ.setdefault("DATA_DIR", "/tmp/animated-schema")
from sqlalchemy.dialects import postgresql
from sqlalchemy.schema import CreateIndex, CreateTable

from app import models  # noqa: F401
from app.database import Base

d = postgresql.dialect()
print("-- ANIMATED database schema (PostgreSQL).")
print("-- GENERATED from backend/app/models.py. Do not edit by hand; regenerate with:")
print("--   cd backend && PYTHONPATH=..:. python ../database/generate_schema.py > ../database/schema.sql")
print("-- The app also creates these tables itself on first start (SQLAlchemy create_all), so loading")
print("-- this file is optional: use it to review the design, or to create the tables ahead of time.\n")
for t in Base.metadata.sorted_tables:
    print(str(CreateTable(t).compile(dialect=d)).strip() + ";\n")
    for ix in sorted(t.indexes, key=lambda i: i.name or ""):
        print(str(CreateIndex(ix).compile(dialect=d)).strip() + ";")
    print()
