"""Create a login straight in the database (an Admin or a User of a tenant).

    python -m scripts.create_user --email you@company.com --name "Your Name" --role admin
    python -m scripts.create_user --email a@b.com --name "A B" --role user --tenant "Intime IT Services"
    (prompts for the password; or pass --password, or set CREATE_USER_PASSWORD)

--tenant takes the tenant's slug or name; it defaults to the default tenant. Only an Admin or a User can be created.

Run from the backend/ folder with the same .env as the app. Fails if the email already has an account."""

import argparse
import getpass
import os
import sys

from sqlalchemy import func, or_, select

from app.database import SessionLocal
from app.models.tenant import DEFAULT_TENANT_ID, Tenant
from app.models.user import ROLE_ADMIN, ROLE_USER
from app.services.auth import AuthError, create_password_user


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--email", required=True)
    ap.add_argument("--name", required=True)
    ap.add_argument("--role", choices=(ROLE_ADMIN, ROLE_USER), default=ROLE_USER)
    ap.add_argument("--tenant", default=None, help="tenant slug or name (default: the default tenant)")
    ap.add_argument("--password", default=os.environ.get("CREATE_USER_PASSWORD"))
    args = ap.parse_args()

    password = args.password or getpass.getpass("Password: ")
    with SessionLocal() as db:
        tenant_id = DEFAULT_TENANT_ID
        if args.tenant:
            wanted = args.tenant.strip().lower()
            tenant = db.scalar(select(Tenant).where(or_(Tenant.slug == wanted, func.lower(Tenant.name) == wanted)))
            if tenant is None:
                print(f"error: no tenant '{args.tenant}'", file=sys.stderr)
                return 1
            tenant_id = tenant.id
        try:
            user = create_password_user(
                db, email=args.email, name=args.name, password=password, role=args.role, tenant_id=tenant_id
            )
        except AuthError as e:
            print(f"error: {e}", file=sys.stderr)
            return 1
        db.commit()
        print(f"created {user.role} {user.email} ({user.id})")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
