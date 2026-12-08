"""Set a company's (tenant's) status. A stand-in for the Super Admin application, for local runs and tests.

    python -m scripts.set_tenant_status --tenant "Acme Test Pvt Ltd" --status active
    python -m scripts.set_tenant_status --tenant acme-test-pvt-ltd --status suspended

--tenant takes the company's slug or name. The statuses are the stored values:
    onboarding   "on verification": the company signed up and waits; nobody can log in
    active       everyone in the company can log in
    suspended    "inactive": nobody can log in, open sessions stop

Uses the database named in backend/.env (DATABASE_URL). Prints the company and the change, never any credential.
Run it against a real database only on purpose: it changes who can log in.
"""

import argparse
import sys

from sqlalchemy import func, or_, select

from app.database import SessionLocal
from app.models.tenant import TENANT_STATUSES, Tenant


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--tenant", required=True, help="the company's slug or name")
    ap.add_argument("--status", required=True, choices=TENANT_STATUSES)
    args = ap.parse_args()

    wanted = " ".join(args.tenant.split()).lower()
    with SessionLocal() as db:
        found = db.scalars(select(Tenant).where(or_(Tenant.slug == wanted, func.lower(Tenant.name) == wanted))).all()
        if len(found) != 1:
            print(f"error: {'no company' if not found else 'more than one company'} matches '{args.tenant}'", file=sys.stderr)
            return 1
        tenant = found[0]
        before = tenant.status
        tenant.status = args.status
        db.commit()
        print(f"{tenant.name} ({tenant.slug}): {before} -> {args.status}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
