"""Moves support ticket attachments to the tenant-tree layout:

    <prefix>/<tenant_id>/images|files/HH-0004_image1.jpeg

DRY RUN BY DEFAULT. Without --apply nothing is written anywhere (the database session is forced read-only, S3 gets only list
and head calls). With --apply, for each ticket that has old-shape rows, inside one transaction that holds a row lock on the ticket:

    1. head the OLD object: it must exist and its size must equal the row's size_bytes (otherwise the row is left alone and reported)
    2. COPY it to the new key (never move: the old object stays), setting the row's content type
    3. head the NEW object: its size must match
    4. UPDATE support_ticket_attachments SET storage_key = new WHERE id = ... AND storage_key = old   (compare and swap)
    5. commit, then append one line to the JSONL log

This script NEVER deletes anything from S3. Old objects are removed separately, after the hold period, by a person.
It only touches rows of the database the .env points to. --apply refuses to run unless --confirm-db names that database.

    venv/Scripts/python.exe scripts/migrate_ticket_attachments.py --out plan.csv                         # dry run
    venv/Scripts/python.exe scripts/migrate_ticket_attachments.py --apply --confirm-db <dbname> --log moves.jsonl
    venv/Scripts/python.exe scripts/migrate_ticket_attachments.py --revert moves.jsonl                   # dry run of a revert
    venv/Scripts/python.exe scripts/migrate_ticket_attachments.py --revert moves.jsonl --apply --confirm-db <dbname>

Options: --tenant <uuid> limits to one tenant, --ticket <uuid> to one ticket, --limit-tickets N to the first N tickets.
Never prints a password or a credential. Keep --out and --log files outside the repo.
"""

import argparse
import csv
import json
import re
import sys
import uuid
from collections import Counter
from datetime import datetime, timezone
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from botocore.exceptions import ClientError  # noqa: E402
from sqlalchemy import text  # noqa: E402
from sqlalchemy.engine.url import make_url  # noqa: E402

from app.config import settings  # noqa: E402
from app.database import engine  # noqa: E402
from app.services import s3_storage  # noqa: E402
from app.services import support_tickets as st  # noqa: E402

PREFIX = settings.s3_ticket_attachments_prefix
UUID_RE = r"[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}"
SHAPE_TENANT_FOLDER = re.compile(rf"^({UUID_RE})_attachments/")
SHAPE_SHARED_PREFIX = re.compile(rf"^{re.escape(PREFIX)}/({UUID_RE})/")
SHAPE_TREE = re.compile(rf"^{re.escape(PREFIX)}/({UUID_RE})/(images|files)/HH-\d{{4,}}_(image|file)\d+\.[a-z0-9]+$")

ROW_SQL = (
    "select a.id, a.ticket_id, a.tenant_id, a.filename, a.content_type, a.size_bytes, a.storage_key, a.created_at, "
    "       t.number, t.tenant_id as ticket_tenant_id "
    "from support_ticket_attachments a left join support_tickets t on t.id = a.ticket_id "
)


def shape_of(key: str) -> str:
    if SHAPE_TREE.match(key):
        return "tree"
    if SHAPE_TENANT_FOLDER.match(key):
        return "old_tenant_folder"
    if SHAPE_SHARED_PREFIX.match(key):
        return "old_shared_prefix"
    if key.startswith(("storage/", "/")) or ":" in key[:3] or "\\" in key:
        return "local_path"
    return "other"


def plan_ticket(items, s3, bucket) -> list[dict]:
    """The planned action for every row of ONE ticket (rows ordered by created_at, id). Checks the old object in S3."""
    tree_keys = [r.storage_key for r in items if shape_of(r.storage_key) == "tree"]
    next_seq = {c: st.next_tree_sequence(tree_keys, c) for c in st.ATTACHMENT_CATEGORIES}
    plan, targets = [], set()
    for r in items:
        shape = shape_of(r.storage_key)
        p = dict(row_id=r.id, ticket_id=r.ticket_id, ticket_number=r.number, tenant_id=r.tenant_id, filename=r.filename,
                 content_type=r.content_type, size_bytes=r.size_bytes, shape=shape, old_key=r.storage_key, new_key="", action="", reason="")
        if shape == "tree":
            p.update(action="skip_already_new", new_key=r.storage_key)
        elif r.number is None or r.tenant_id is None:
            p.update(action="problem", reason="ticket or tenant not found")
        elif r.ticket_tenant_id != r.tenant_id:
            p.update(action="problem", reason="row tenant differs from the ticket's tenant")
        elif shape in ("local_path", "other"):
            p.update(action="problem", reason=f"key shape '{shape}' is not an S3 key this move handles")
        else:
            try:
                head = s3.head_object(Bucket=bucket, Key=r.storage_key)
            except ClientError as e:
                p.update(action="problem", reason=f"old object not readable in S3 ({e.response['Error']['Code']})")
            else:
                if head["ContentLength"] != r.size_bytes:
                    p.update(action="problem", reason=f"old object size {head['ContentLength']} differs from the row's {r.size_bytes}")
                else:
                    category = st.attachment_category(r.filename)
                    name = st.tree_file_name(r.number, category, next_seq[category], r.filename)
                    new_key = s3_storage.ticket_attachment_tree_key(r.tenant_id, category, name)
                    if new_key in targets:
                        p.update(action="problem", reason="two rows would get the same new key")
                    else:
                        next_seq[category] += 1
                        targets.add(new_key)
                        p.update(action="copy_and_update", new_key=new_key)
        plan.append(p)
    return plan


def _filters(args):
    where, params = [], {}
    if args.tenant:
        where.append("a.tenant_id = :tenant")
        params["tenant"] = args.tenant
    if args.ticket:
        where.append("a.ticket_id = :ticket")
        params["ticket"] = args.ticket
    return where, params


def _ticket_ids_with_old_rows(conn, args) -> list[uuid.UUID]:
    where, params = _filters(args)
    rows = conn.execute(text("select distinct a.ticket_id from support_ticket_attachments a " + ("where " + " and ".join(where) if where else "") + " order by 1"), params).all()
    ids = [r[0] for r in rows]
    return ids[: args.limit_tickets] if args.limit_tickets else ids


def _rows_of_ticket(conn, ticket_id):
    return conn.execute(text(ROW_SQL + "where a.ticket_id = :t order by a.created_at, a.id"), {"t": ticket_id}).all()


def _write_csv(path, plan):
    out = Path(path)
    out.parent.mkdir(parents=True, exist_ok=True)
    fields = ["action", "reason", "row_id", "ticket_id", "ticket_number", "tenant_id", "filename", "size_bytes", "shape", "old_key", "new_key"]
    with out.open("w", newline="", encoding="utf-8") as f:
        w = csv.DictWriter(f, fieldnames=fields, extrasaction="ignore")
        w.writeheader()
        w.writerows(plan)
    print(f"Plan written to {out} ({len(plan)} rows)")


def _summary(plan):
    print("\nPlan:")
    for a, n in sorted(Counter(p["action"] for p in plan).items()):
        print(f"   {a:<18} {n}")
    for p in plan:
        if p["action"] == "problem":
            print(f"   PROBLEM row {p['row_id']}: {p['reason']}")
    per_tenant = Counter(str(p["tenant_id"]) for p in plan if p["action"] == "copy_and_update")
    print("   to move, per tenant:", dict(per_tenant) or "none")


def run_forward(args) -> int:
    s3, bucket = s3_storage._client(), settings.s3_bucket
    log_path = Path(args.log) if args.log else None
    with engine.connect() as conn:
        conn.execute(text("SET TRANSACTION READ ONLY"))
        ticket_ids = _ticket_ids_with_old_rows(conn, args)
        conn.rollback()
    print(f"Tickets with attachments in scope: {len(ticket_ids)}")

    all_plan, moved, failed = [], 0, 0
    for ticket_id in ticket_ids:
        if not args.apply:
            with engine.connect() as conn:
                conn.execute(text("SET TRANSACTION READ ONLY"))
                items = _rows_of_ticket(conn, ticket_id)
                conn.rollback()
            all_plan.extend(plan_ticket(items, s3, bucket))
            continue
        # APPLY: one transaction per ticket, ticket row locked, rows re-read under the lock
        done_lines = []
        try:
            with engine.begin() as conn:
                conn.execute(text("select id from support_tickets where id = :t for update"), {"t": ticket_id})
                items = _rows_of_ticket(conn, ticket_id)
                plan = plan_ticket(items, s3, bucket)
                all_plan.extend(plan)
                for p in plan:
                    if p["action"] != "copy_and_update":
                        continue
                    s3.copy_object(
                        Bucket=bucket, Key=p["new_key"], CopySource={"Bucket": bucket, "Key": p["old_key"]},
                        MetadataDirective="REPLACE", ContentType=p["content_type"] or "application/octet-stream",
                    )
                    new_head = s3.head_object(Bucket=bucket, Key=p["new_key"])
                    if new_head["ContentLength"] != p["size_bytes"]:
                        raise RuntimeError(f"copy of row {p['row_id']} has the wrong size ({new_head['ContentLength']} vs {p['size_bytes']})")
                    res = conn.execute(
                        text("update support_ticket_attachments set storage_key = :new where id = :id and storage_key = :old"),
                        {"new": p["new_key"], "id": p["row_id"], "old": p["old_key"]},
                    )
                    if res.rowcount != 1:
                        raise RuntimeError(f"row {p['row_id']} changed while moving (compare and swap matched {res.rowcount} rows)")
                    done_lines.append({"row_id": str(p["row_id"]), "ticket_id": str(ticket_id), "tenant_id": str(p["tenant_id"]),
                                       "old_key": p["old_key"], "new_key": p["new_key"], "at": datetime.now(timezone.utc).isoformat()})
            # committed
            moved += len(done_lines)
            with log_path.open("a", encoding="utf-8") as f:
                for line in done_lines:
                    f.write(json.dumps(line) + "\n")
            print(f"ticket {ticket_id}: moved {len(done_lines)}")
        except Exception as e:
            failed += 1
            print(f"ticket {ticket_id}: NOT changed, rolled back ({type(e).__name__}: {e})")

    _summary(all_plan)
    if args.out:
        _write_csv(args.out, all_plan)
    if args.apply:
        print(f"\nApplied: {moved} rows updated, {failed} tickets failed. Old S3 objects were NOT deleted. Log: {log_path}")
    else:
        print("\nDRY RUN: the database and the bucket were not changed.")
    return 1 if failed else 0


def run_revert(args) -> int:
    lines = [json.loads(x) for x in Path(args.revert).read_text(encoding="utf-8").splitlines() if x.strip()]
    print(f"Revert: {len(lines)} logged moves from {args.revert}")
    reverted = skipped = 0
    with engine.begin() as conn:
        if not args.apply:
            conn.execute(text("SET TRANSACTION READ ONLY"))
        for ln in lines:
            if not args.apply:
                cur = conn.execute(text("select storage_key from support_ticket_attachments where id = :id"), {"id": ln["row_id"]}).scalar()
                ok = cur == ln["new_key"]
            else:
                ok = conn.execute(
                    text("update support_ticket_attachments set storage_key = :old where id = :id and storage_key = :new"),
                    {"old": ln["old_key"], "id": ln["row_id"], "new": ln["new_key"]},
                ).rowcount == 1
            reverted += ok
            skipped += not ok
            if not ok:
                print(f"   row {ln['row_id']}: does not currently hold the logged new key, left alone")
    print(f"{'Reverted' if args.apply else 'Would revert'}: {reverted}, left alone: {skipped}. The S3 objects were not touched.")
    return 0


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--apply", action="store_true", help="really write. Without it, nothing is changed")
    ap.add_argument("--confirm-db", help="the database name you expect; required with --apply")
    ap.add_argument("--out", help="CSV file for the plan")
    ap.add_argument("--log", help="JSONL file the moves are appended to (required with --apply)")
    ap.add_argument("--revert", help="JSONL log of an earlier run: put the old keys back")
    ap.add_argument("--tenant", help="only this tenant id")
    ap.add_argument("--ticket", help="only this ticket id")
    ap.add_argument("--limit-tickets", type=int, help="only the first N tickets")
    args = ap.parse_args()

    url = make_url(settings.database_url)
    print(f"Database : host={url.host} name={url.database}")
    print(f"Bucket   : {settings.s3_bucket}; only the ticket attachment keys named by the database rows are read or written")
    print(f"Mode     : {'APPLY (writes)' if args.apply else 'DRY RUN (nothing is written)'}\n")
    if args.apply:
        if args.confirm_db != url.database:
            print(f"Refusing: --confirm-db must be '{url.database}' (the database the .env points to).")
            return 2
        if not args.revert and not args.log:
            print("Refusing: --log is required with --apply.")
            return 2
    return run_revert(args) if args.revert else run_forward(args)


if __name__ == "__main__":
    raise SystemExit(main())
