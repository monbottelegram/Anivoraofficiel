from __future__ import annotations

import hashlib
import hmac
import json
import os
import secrets
import sqlite3
from pathlib import Path
from typing import Any

from parser import ParsedMedia, normalise_title, title_matches


class Database:
    def __init__(self, path: str, deep_link_secret: str, bot_username: str = ""):
        self.path = path
        self.deep_link_secret = deep_link_secret.encode()
        self.bot_username = bot_username.strip().lstrip("@")
        Path(path).parent.mkdir(parents=True, exist_ok=True)
        self.init()

    def connect(self) -> sqlite3.Connection:
        conn = sqlite3.connect(self.path, timeout=30)
        conn.row_factory = sqlite3.Row
        conn.execute("PRAGMA journal_mode=WAL")
        return conn

    def init(self) -> None:
        with self.connect() as db:
            db.executescript(
                """
                CREATE TABLE IF NOT EXISTS media_items (
                  id INTEGER PRIMARY KEY AUTOINCREMENT,
                  title TEXT NOT NULL,
                  title_key TEXT NOT NULL,
                  kind TEXT NOT NULL DEFAULT 'Série',
                  season INTEGER,
                  episode INTEGER,
                  version TEXT NOT NULL DEFAULT 'unknown',
                  quality TEXT NOT NULL DEFAULT 'unknown',
                  channel_id INTEGER NOT NULL,
                  message_id INTEGER NOT NULL,
                  file_id TEXT,
                  poster_file_id TEXT,
                  duration_seconds INTEGER,
                  size_bytes INTEGER,
                  caption TEXT,
                  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
                  UNIQUE(channel_id, message_id)
                );
                CREATE INDEX IF NOT EXISTS idx_media_title ON media_items(title_key);
                CREATE INDEX IF NOT EXISTS idx_media_lookup ON media_items(title_key, season, episode, version, quality);
                CREATE TABLE IF NOT EXISTS users (user_id INTEGER PRIMARY KEY, username TEXT, first_name TEXT, updated_at TEXT DEFAULT CURRENT_TIMESTAMP);
                """
            )

    def upsert_user(self, user_id: int, username: str | None, first_name: str | None) -> None:
        with self.connect() as db:
            db.execute(
                "INSERT INTO users(user_id,username,first_name) VALUES(?,?,?) ON CONFLICT(user_id) DO UPDATE SET username=excluded.username,first_name=excluded.first_name,updated_at=CURRENT_TIMESTAMP",
                (user_id, username, first_name),
            )

    def upsert_media(self, parsed: ParsedMedia, *, channel_id: int, message_id: int, file_id: str | None = None, poster_file_id: str | None = None, duration_seconds: int | None = None, size_bytes: int | None = None, caption: str | None = None) -> int:
        with self.connect() as db:
            row = db.execute("SELECT id FROM media_items WHERE channel_id=? AND message_id=?", (channel_id, message_id)).fetchone()
            values = (parsed.title, normalise_title(parsed.title), parsed.kind, parsed.season, parsed.episode, parsed.version, parsed.quality, channel_id, message_id, file_id, poster_file_id, duration_seconds, size_bytes, caption)
            if row:
                db.execute("UPDATE media_items SET title=?,title_key=?,kind=?,season=?,episode=?,version=?,quality=?,channel_id=?,message_id=?,file_id=?,poster_file_id=?,duration_seconds=?,size_bytes=?,caption=?,updated_at=CURRENT_TIMESTAMP WHERE id=?", (*values, row["id"]))
                return int(row["id"])
            cur = db.execute("INSERT INTO media_items(title,title_key,kind,season,episode,version,quality,channel_id,message_id,file_id,poster_file_id,duration_seconds,size_bytes,caption) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)", values)
            return int(cur.lastrowid)

    def delete_media(self, channel_id: int, message_id: int) -> None:
        with self.connect() as db:
            db.execute("DELETE FROM media_items WHERE channel_id=? AND message_id=?", (channel_id, message_id))

    def search(self, query: str, season: int | None = None) -> list[sqlite3.Row]:
        with self.connect() as db:
            rows = db.execute("SELECT * FROM media_items ORDER BY title,season,episode,id").fetchall()
        return [row for row in rows if title_matches(query, row["title"]) and (season is None or row["season"] == season)]

    def get_by_id(self, media_id: int) -> sqlite3.Row | None:
        with self.connect() as db:
            return db.execute("SELECT * FROM media_items WHERE id=?", (media_id,)).fetchone()

    def catalog(self) -> list[dict[str, Any]]:
        with self.connect() as db:
            rows = db.execute("SELECT * FROM media_items ORDER BY title,season,episode,id").fetchall()
        grouped: dict[str, dict[str, Any]] = {}
        for row in rows:
            key = row["title_key"]
            item = grouped.setdefault(key, {"id": hashlib.sha1(key.encode()).hexdigest()[:16], "title": row["title"], "kind": row["kind"], "seasons": [], "episodes": 0, "episodeItems": [], "versions": [], "qualities": [], "posterFileId": row["poster_file_id"], "posterSource": "telegram" if row["poster_file_id"] else "fallback"})
            if row["version"] != "unknown" and row["version"] not in item["versions"]: item["versions"].append(row["version"])
            if row["quality"] != "unknown" and row["quality"] not in item["qualities"]: item["qualities"].append(row["quality"])
            if row["episode"] is None and row["kind"] != "Film":
                continue
            deep_link = self.deep_link(int(row["id"]))
            episode = {"id": int(row["id"]), "number": row["episode"], "title": row["title"], "version": row["version"], "quality": row["quality"], "durationSeconds": row["duration_seconds"], "sizeBytes": row["size_bytes"], "updatedAt": row["updated_at"], "deepLink": deep_link}
            item["episodeItems"].append(episode); item["episodes"] += 1
            if row["kind"] != "Film":
                season = next((entry for entry in item["seasons"] if entry["number"] == row["season"]), None)
                if not season:
                    season = {"number": row["season"] or 1, "versions": [], "qualities": [], "episodes": []}; item["seasons"].append(season)
                season["episodes"].append(episode)
                if row["version"] != "unknown" and row["version"] not in season["versions"]: season["versions"].append(row["version"])
                if row["quality"] != "unknown" and row["quality"] not in season["qualities"]: season["qualities"].append(row["quality"])
        for item in grouped.values():
            item["seasons"].sort(key=lambda x: x["number"]); item["qualities"].sort(key=lambda x: int(x.rstrip("p")) if x.rstrip("p").isdigit() else 999)
            for season in item["seasons"]: season["episodes"].sort(key=lambda x: (x["number"] or 0, x["id"]))
        return list(grouped.values())

    def deep_link(self, media_id: int) -> str:
        # Stable signed payload: users can open saved episodes days later.
        raw = f"anivora:{media_id}".encode()
        sig = hmac.new(self.deep_link_secret, raw, hashlib.sha256).hexdigest()[:24]
        payload = f"anivora_{media_id}_{sig}"
        if self.bot_username:
            return f"https://t.me/{self.bot_username}?start={payload}"
        return payload

    def verify_deep_link(self, payload: str) -> int | None:
        try:
            prefix, media_id, signature = payload.split("_")
            if prefix != "anivora":
                return None
            media_id_int = int(media_id)
            expected = hmac.new(
                self.deep_link_secret,
                f"anivora:{media_id_int}".encode(),
                hashlib.sha256,
            ).hexdigest()[:24]
            return media_id_int if hmac.compare_digest(signature, expected) else None
        except (ValueError, IndexError):
            return None
