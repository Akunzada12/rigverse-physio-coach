import sqlite3
from pathlib import Path

skip = {"node_modules", ".venv"}
files = [p for p in Path(".").rglob("*.db") if not skip & set(p.parts)]

with open("all_data.txt", "w", encoding="utf-8") as out:
    if not files:
        print("No database file found. Run this inside your project folder.", file=out)
    for db in files:
        print("\nDATABASE:", db.resolve(), file=out)
        con = sqlite3.connect(db.resolve().as_uri() + "?mode=ro", uri=True)
        tables = [r[0] for r in con.execute("select name from sqlite_master where type='table'")]
        for table in tables:
            cur = con.execute(f'select * from "{table}"')
            cols = [c[0] for c in cur.description]
            rows = cur.fetchall()
            print(f"\n=== {table}: {len(rows)} rows ===", file=out)
            for row in rows:
                print({c: str(v)[:80] for c, v in zip(cols, row) if c != "password_hash"}, file=out)
        con.close()

print("Done. Open all_data.txt")