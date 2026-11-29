"""MongoDB Atlas connection and collection helpers for FaultVision."""
from __future__ import annotations

import os
from functools import lru_cache
from pathlib import Path

from dotenv import load_dotenv

load_dotenv(Path(__file__).with_name(".env"))


@lru_cache(maxsize=1)
def get_client():
    try:
        from pymongo import MongoClient
    except ImportError as exc:
        raise RuntimeError(
            "MongoDB support is not installed. Run `pip install -r backend/requirements.txt`."
        ) from exc

    uri = os.getenv("MONGODB_URI")
    if not uri:
        raise RuntimeError(
            "MONGODB_URI is missing. Create backend/.env and add your MongoDB Atlas connection string."
        )

    client = MongoClient(
        uri,
        tls=True,
        serverSelectionTimeoutMS=int(os.getenv("MONGODB_SERVER_SELECTION_TIMEOUT_MS", "10000")),
        connectTimeoutMS=int(os.getenv("MONGODB_CONNECT_TIMEOUT_MS", "10000")),
    )
    client.admin.command("ping")
    return client


@lru_cache(maxsize=1)
def get_database():
    return get_client()[os.getenv("MONGODB_DATABASE", "faultvision")]


def analysis_collection():
    return get_database()[os.getenv("MONGODB_ANALYSIS_COLLECTION", "analysis_results")]


def dataset_collection():
    return get_database()[os.getenv("MONGODB_DATASET_COLLECTION", "datasets")]


def settings_collection():
    return get_database()[os.getenv("MONGODB_SETTINGS_COLLECTION", "admin_settings")]

