"""Server-side authentication helpers for FaultVision administrators."""
from __future__ import annotations

import hashlib
import hmac
import os
import secrets
from datetime import datetime, timedelta, timezone
from typing import Optional

from .mongodb import get_database

PBKDF2_ROUNDS = int(os.getenv("PASSWORD_HASH_ROUNDS", "210000"))
SESSION_HOURS = int(os.getenv("SESSION_HOURS", "12"))


def _hash_password(password: str, salt: Optional[bytes] = None) -> str:
    salt = salt or secrets.token_bytes(16)
    digest = hashlib.pbkdf2_hmac("sha256", password.encode(), salt, PBKDF2_ROUNDS)
    return f"pbkdf2_sha256${PBKDF2_ROUNDS}${salt.hex()}${digest.hex()}"


def verify_password(password: str, encoded: str) -> bool:
    try:
        _, rounds, salt_hex, digest_hex = encoded.split("$", 3)
        candidate = hashlib.pbkdf2_hmac(
            "sha256", password.encode(), bytes.fromhex(salt_hex), int(rounds)
        ).hex()
        return hmac.compare_digest(candidate, digest_hex)
    except (ValueError, TypeError):
        return False


def admin_collection():
    return get_database()[os.getenv("MONGODB_ADMIN_COLLECTION", "admin_users")]


def session_collection():
    return get_database()[os.getenv("MONGODB_SESSION_COLLECTION", "admin_sessions")]


def user_collection():
    return get_database()[os.getenv("MONGODB_USER_COLLECTION", "user_accounts")]


def user_session_collection():
    return get_database()[os.getenv("MONGODB_USER_SESSION_COLLECTION", "user_sessions")]


def create_admin(name: str, email: str, password: str) -> dict:
    email = email.strip().lower()
    collection = admin_collection()
    if collection.find_one({"email": email}):
        raise ValueError("An administrator account with this email already exists.")
    now = datetime.now(timezone.utc)
    doc = {
        "name": name.strip(),
        "email": email,
        "passwordHash": _hash_password(password),
        "role": "admin",
        "isActive": True,
        "createdAt": now,
        "updatedAt": now,
    }
    collection.insert_one(doc)
    return {"name": doc["name"], "email": email, "role": "admin"}


def authenticate_admin(email: str, password: str) -> Optional[dict]:
    doc = admin_collection().find_one({"email": email.strip().lower(), "isActive": True})
    if not doc or not verify_password(password, doc.get("passwordHash", "")):
        return None
    return {"name": doc.get("name", "Administrator"), "email": doc["email"], "role": "admin"}


def create_session(admin: dict) -> str:
    token = secrets.token_urlsafe(48)
    now = datetime.now(timezone.utc)
    session_collection().insert_one({
        "token": token,
        "email": admin["email"],
        "role": "admin",
        "createdAt": now,
        "expiresAt": now + timedelta(hours=SESSION_HOURS),
    })
    return token


def get_admin_from_token(token: str) -> Optional[dict]:
    doc = session_collection().find_one({"token": token, "expiresAt": {"$gt": datetime.now(timezone.utc)}})
    if not doc:
        return None
    admin = admin_collection().find_one({"email": doc["email"], "isActive": True})
    if not admin:
        return None
    return {"name": admin.get("name", "Administrator"), "email": admin["email"], "role": "admin"}


def revoke_session(token: str) -> None:
    session_collection().delete_one({"token": token})


def create_user(name: str, email: str, password: str) -> dict:
    email = email.strip().lower()
    collection = user_collection()
    if collection.find_one({"email": email}):
        raise ValueError("An account with this email already exists.")
    now = datetime.now(timezone.utc)
    doc = {
        "name": name.strip(), "email": email, "passwordHash": _hash_password(password),
        "role": "user", "isActive": True, "createdAt": now, "updatedAt": now,
    }
    collection.insert_one(doc)
    return {"name": doc["name"], "email": email, "role": "user"}


def authenticate_user(email: str, password: str) -> Optional[dict]:
    doc = user_collection().find_one({"email": email.strip().lower(), "isActive": True})
    if not doc or not verify_password(password, doc.get("passwordHash", "")):
        return None
    return {"name": doc.get("name", "User"), "email": doc["email"], "role": "user"}


def create_user_session(user: dict) -> str:
    token = secrets.token_urlsafe(48)
    now = datetime.now(timezone.utc)
    user_session_collection().insert_one({
        "token": token, "email": user["email"], "role": "user",
        "createdAt": now, "expiresAt": now + timedelta(hours=SESSION_HOURS),
    })
    return token


def get_user_from_token(token: str) -> Optional[dict]:
    doc = user_session_collection().find_one({"token": token, "expiresAt": {"$gt": datetime.now(timezone.utc)}})
    if not doc:
        return None
    user = user_collection().find_one({"email": doc["email"], "isActive": True})
    if not user:
        return None
    return {"name": user.get("name", "User"), "email": user["email"], "role": "user"}


def revoke_user_session(token: str) -> None:
    user_session_collection().delete_one({"token": token})
