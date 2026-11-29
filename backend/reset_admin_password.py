
from datetime import datetime, timezone
from getpass import getpass
from pathlib import Path

from dotenv import load_dotenv

# Load the existing backend/.env configuration.
load_dotenv(Path(__file__).with_name(".env"))

from .auth import admin_collection, session_collection, _hash_password


def main():
    email = input("Existing admin email: ").strip().lower()

    password = getpass("Enter new password (minimum 8 characters): ")
    confirm = getpass("Confirm new password: ")

    if len(password) < 8:
        print("Error: Password must contain at least 8 characters.")
        return

    if password != confirm:
        print("Error: Passwords do not match.")
        return

    admins = admin_collection()
    admin = admins.find_one({"email": email})

    if not admin:
        print("No administrator account found for that email.")
        return

    if not admin.get("isActive", False):
        print("This admin account is inactive. No changes were made.")
        return

    result = admins.update_one(
        {"_id": admin["_id"]},
        {
            "$set": {
                "passwordHash": _hash_password(password),
                "updatedAt": datetime.now(timezone.utc),
            }
        },
    )

    if result.modified_count == 1:
        # Invalidate existing sessions for this administrator.
        session_collection().delete_many({"email": email})
        print("Admin password reset successfully.")
        print("Existing admin sessions have been signed out.")
    else:
        print("No password change was made. Check the account and try again.")


if __name__ == "__main__":
    main()
