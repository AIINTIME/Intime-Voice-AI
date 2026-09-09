"""Read-only diagnostic: print the live DB's current alembic revision and the actual columns of
tables touched by the diverged dev_swap_updated / dev_swap_Bolna migration chains, so a merge
migration can be written against ground truth instead of guessed from history. Safe to delete
once that's resolved — makes no writes."""

import os

import psycopg

conn = psycopg.connect(os.environ["DATABASE_URL"])
cur = conn.cursor()

cur.execute("SELECT version_num FROM alembic_version")
print("alembic_version:", cur.fetchall())

for table in ["calls", "agents", "knowledge_bases", "knowledge_collections", "agent_tools", "sip_trunks"]:
    cur.execute(
        "SELECT column_name FROM information_schema.columns WHERE table_name = %s ORDER BY ordinal_position",
        (table,),
    )
    cols = [r[0] for r in cur.fetchall()]
    print(f"{table}: {cols if cols else 'TABLE NOT FOUND'}")
