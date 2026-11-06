"""Create a login (e.g. the first Super Admin) straight in the database.

    python -m scripts.create_user --email you@company.com --name "Your Name" --role super_admin
    (prompts for the password; or pass --password, or set CREATE_USER_PASSWORD)

Run from the backend/ folder with the same .env as the app. Fails if the email already has an account."""

import argparse
import getpass
import os
import sys

from app.database import SessionLocal
from app.models.user import ROLES
from app.services.auth import AuthError, create_password_user


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--email", required=True)
    ap.add_argument("--name", required=True)
    ap.add_argument("--role", choices=ROLES, default="user")
    ap.add_argument("--password", default=os.environ.get("CREATE_USER_PASSWORD"))
    args = ap.parse_args()

    password = args.password or getpass.getpass("Password: ")
    with SessionLocal() as db:
        try:
            user = create_password_user(db, email=args.email, name=args.name, password=password, role=args.role)
        except AuthError as e:
            print(f"error: {e}", file=sys.stderr)
            return 1
        db.commit()
        print(f"created {user.role} {user.email} ({user.id})")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
