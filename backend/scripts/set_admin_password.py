"""Give a company's Admin a password. A stand-in for the Super Admin application, for local runs and tests.

    python -m scripts.set_admin_password --tenant "Acme Test Pvt Ltd" --email admin@acme.test --password "a-long-password"

Company sign-up creates the first Admin WITHOUT a password. The Super Admin application will set one and share it; until
it exists this script does the same. The Admin then changes it in Settings > Profile > Change password.

--tenant takes the company's slug or name. --email must be an Admin of that company. The password is checked with the
normal strength rules. Uses the database named in backend/.env (DATABASE_URL). Prints the company and the email, never the
password. Run it against a real database only on purpose: it decides who can log in.
"""

import argparse
import sys

from sqlalchemy import func, or_, select

from app.database import SessionLocal
from app.models.tenant import Tenant
from app.models.user import ROLE_ADMIN, User
from app.services import auth as auth_service


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--tenant", required=True, help="the company's slug or name")
    ap.add_argument("--email", required=True, help="the Admin's email")
    ap.add_argument("--password", required=True)
    args = ap.parse_args()

    try:
        auth_service.check_password_strength(args.password)
    except auth_service.AuthError as e:
        print(f"error: {e}", file=sys.stderr)
        return 1

    wanted = " ".join(args.tenant.split()).lower()
    with SessionLocal() as db:
        found = db.scalars(select(Tenant).where(or_(Tenant.slug == wanted, func.lower(Tenant.name) == wanted))).all()
        if len(found) != 1:
            print(f"error: {'no company' if not found else 'more than one company'} matches '{args.tenant}'", file=sys.stderr)
            return 1
        tenant = found[0]
        user = auth_service.get_user_by_email(db, args.email)
        if user is None or user.tenant_id != tenant.id or user.role != ROLE_ADMIN:
            print(f"error: '{args.email}' is not an Admin of {tenant.name}", file=sys.stderr)
            return 1
        user.password_hash = auth_service.hash_password(args.password)
        auth_service.revoke_all_for_user(db, user.id)
        db.commit()
        print(f"{tenant.name} ({tenant.slug}): password set for {user.email}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
