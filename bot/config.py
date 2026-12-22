from __future__ import annotations

import os
from dataclasses import dataclass

from dotenv import load_dotenv

load_dotenv()


def _int_list(value: str) -> list[int]:
    return [int(part.strip()) for part in value.split(",") if part.strip()]


@dataclass(frozen=True)
class Settings:
    bot_token: str = os.getenv("BOT_TOKEN", "")
    mini_app_url: str = os.getenv("MINI_APP_URL", "")
    bot_username: str = os.getenv("BOT_USERNAME", "").strip().lstrip("@")
    private_channel_id: int = int(os.getenv("PRIVATE_CHANNEL_ID", "0"))
    source_channel_ids: tuple[int, ...] = tuple(_int_list(os.getenv("SOURCE_CHANNEL_IDS", "")))
    mini_app_sync_url: str = os.getenv("MINI_APP_SYNC_URL", "")
    mini_app_sync_secret: str = os.getenv("MINI_APP_SYNC_SECRET", "")
    deep_link_secret: str = os.getenv("DEEP_LINK_SECRET", "")
    admin_ids: tuple[int, ...] = tuple(_int_list(os.getenv("ADMIN_IDS", "")))
    database_path: str = os.getenv("DATABASE_PATH", "./data/anivora.sqlite3")
    sync_interval_seconds: int = int(os.getenv("SYNC_INTERVAL_SECONDS", "60"))
    episodes_per_page: int = min(max(int(os.getenv("EPISODES_PER_PAGE", "10")), 5), 10)


settings = Settings()
