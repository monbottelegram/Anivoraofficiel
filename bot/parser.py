from __future__ import annotations

import re
import unicodedata
from dataclasses import dataclass


@dataclass(frozen=True)
class ParsedMedia:
    title: str
    season: int | None
    episode: int | None
    version: str
    quality: str
    kind: str
    synopsis: str | None = None


URL_RE = re.compile(r"https?://\S+|t\.me/\S+|www\.\S+", re.I)
SEASON_RE = re.compile(r"(?:saison|season|s)\s*[:._-]?\s*(\d{1,3})\b", re.I)
EPISODE_RE = re.compile(r"(?:épisode|episode|epis|epi|ep|e)\s*[:._-]?\s*(\d{1,4})\b", re.I)
QUALITY_RE = re.compile(r"\b(480|720|1080)\s*[pi]?\b", re.I)
VERSION_RE = re.compile(r"\b(vostfr|vost|vf|vo)\b", re.I)
CONVERSION_RE = re.compile(r"\b(non\s+convert(?:i|ie|é|ée|e)?|convert(?:i|ie|é|ée|e)?)\b", re.I)
BRACKET_RE = re.compile(r"\[[^\]]*\]|\([^)]*\)")
NOISE_RE = re.compile(r"[\u2600-\u27bf\U0001f300-\U0001faff]")


def _fold(value: str) -> str:
    return "".join(c for c in unicodedata.normalize("NFKD", value.lower()) if not unicodedata.combining(c))


def _clean_title(value: str) -> str:
    value = URL_RE.sub(" ", value)
    value = BRACKET_RE.sub(" ", value)
    value = NOISE_RE.sub(" ", value)
    value = re.sub(r"\b(?:non\s+convert(?:i|ie|e|é|ée)?|convert(?:i|ie|e|é|ée)?)\b", " ", value, flags=re.I)
    value = QUALITY_RE.sub(" ", value)
    value = VERSION_RE.sub(" ", value)
    value = SEASON_RE.sub(" ", value)
    value = EPISODE_RE.sub(" ", value)
    value = re.sub(r"(?:^|\s)[eé]\s*\d+\b", " ", value, flags=re.I)
    value = re.sub(r"\s+", " ", value).strip(" -_:|[]()—–")
    return value or "Titre inconnu"


def _quality(text: str) -> str:
    match = QUALITY_RE.search(text)
    if match:
        return f"{match.group(1)}p"
    folded = _fold(text)
    if "non convert" in folded:
        return "720p"
    if re.search(r"\bconvert", folded):
        return "480p"
    return "unknown"


def _version(text: str) -> str:
    match = VERSION_RE.search(text)
    if not match:
        return "unknown"
    value = match.group(1).upper()
    return "VOSTFR" if value in {"VOST", "VOSTFR"} else value


def parse_media_caption(caption: str | None, *, is_photo: bool = False) -> ParsedMedia | None:
    if not caption or not caption.strip():
        return None
    text = caption.replace("\r", " ").replace("\n", " ").strip()
    season_match = SEASON_RE.search(text)
    episode_match = EPISODE_RE.search(text)
    quality = _quality(text)
    version = _version(text)
    title = _clean_title(text)
    if title == "Titre inconnu":
        return None
    kind = "Film" if is_photo and not episode_match and not season_match else "Série"
    return ParsedMedia(
        title=title,
        season=int(season_match.group(1)) if season_match else (None if kind == "Film" else 1),
        episode=int(episode_match.group(1)) if episode_match else None,
        version=version,
        quality=quality,
        kind=kind,
    )


def normalise_title(value: str) -> str:
    return re.sub(r"\s+", " ", _clean_title(value)).strip().lower()


def title_matches(query: str, title: str) -> bool:
    query_tokens = [token for token in re.split(r"\W+", _fold(query)) if len(token) >= 2]
    haystack = _fold(title)
    return bool(query_tokens) and all(token in haystack for token in query_tokens)
