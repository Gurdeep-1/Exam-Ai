"""ExamAI — Async MongoDB connection using Motor + Beanie ODM (replaces database.js)."""
from __future__ import annotations

from motor.motor_asyncio import AsyncIOMotorClient

from app.config import get_settings
from app.logger import logger

_mongo_ready: bool = False


def is_mongo_ready() -> bool:
    return _mongo_ready


async def connect_db() -> bool:
    """
    Attempt to connect to MongoDB.
    Returns True on success, False on failure.
    """
    global _mongo_ready
    settings = get_settings()

    try:
        from beanie import init_beanie
        from app.models.attempt import Attempt
        from app.models.exam import Exam
        from app.models.settings import PlatformSettings
        from app.models.user import User

        client: AsyncIOMotorClient = AsyncIOMotorClient(
            settings.mongodb_uri,
            serverSelectionTimeoutMS=5000,
            socketTimeoutMS=45_000,
        )
        await client.admin.command("ping")

        db_name = settings.mongodb_uri.split("/")[-1].split("?")[0] or "examai"
        await init_beanie(
            database=client[db_name],  # type: ignore[arg-type]
            document_models=[User, Exam, Attempt, PlatformSettings],
        )

        _mongo_ready = True
        host = settings.mongodb_uri.split("@")[-1] if "@" in settings.mongodb_uri else settings.mongodb_uri
        logger.info("MongoDB connected", host=host)
        return True

    except Exception as exc:
        _mongo_ready = False
        logger.warning(
            "MongoDB connection failed",
            error=str(exc),
        )
        return False
