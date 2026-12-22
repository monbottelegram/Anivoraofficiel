from __future__ import annotations

import asyncio
import logging
import re
from collections import defaultdict

import aiohttp
from telegram import InlineKeyboardButton, InlineKeyboardMarkup, Update
from telegram.constants import ParseMode
from telegram.ext import Application, CallbackQueryHandler, CommandHandler, ContextTypes, MessageHandler, filters

from config import settings
from database import Database
from parser import ParsedMedia, parse_media_caption

logging.basicConfig(format="%(asctime)s %(levelname)s %(name)s: %(message)s", level=logging.INFO)
logger = logging.getLogger("anivora-bot")
db = Database(settings.database_path, settings.deep_link_secret, settings.bot_username)
user_results: dict[int, list[int]] = defaultdict(list)


def menu_markup() -> InlineKeyboardMarkup:
    rows = [[InlineKeyboardButton("🔍 Rechercher", callback_data="menu:search")], [InlineKeyboardButton("📚 Catalogue", callback_data="menu:catalog")]]
    if settings.mini_app_url:
        rows.insert(0, [InlineKeyboardButton("📱 Ouvrir ANIVORA", url=settings.mini_app_url)])
    return InlineKeyboardMarkup(rows)


def results_markup(ids: list[int], page: int = 0) -> InlineKeyboardMarkup:
    start = page * settings.episodes_per_page
    page_ids = ids[start:start + settings.episodes_per_page]
    rows = []
    for media_id in page_ids:
        row = db.get_by_id(media_id)
        if not row: continue
        label = f"Ép. {row['episode'] or 'film'} · {row['version']} · {row['quality']}"
        rows.append([InlineKeyboardButton(label, callback_data=f"play:{media_id}")])
    total_pages = max(1, (len(ids) + settings.episodes_per_page - 1) // settings.episodes_per_page)
    nav = []
    if page > 0: nav.append(InlineKeyboardButton("◀ Retour", callback_data=f"page:{page - 1}"))
    nav.append(InlineKeyboardButton(f"{page + 1}/{total_pages}", callback_data="noop"))
    if start + settings.episodes_per_page < len(ids): nav.append(InlineKeyboardButton("Suivant ▶", callback_data=f"page:{page + 1}"))
    if nav: rows.append(nav)
    rows.append([InlineKeyboardButton("🏠 Menu", callback_data="menu:home")])
    return InlineKeyboardMarkup(rows)


async def start(update: Update, context: ContextTypes.DEFAULT_TYPE) -> None:
    user = update.effective_user
    if user: db.upsert_user(user.id, user.username, user.first_name)
    payload = context.args[0] if context.args else ""
    if payload.startswith("anivora_"):
        await send_deep_link_episode(update, payload, context)
        return
    await update.effective_message.reply_text(
        f"👋 Bonjour {user.first_name if user else ''} !\n\nBienvenue sur ANIVORA. Recherche un animé par mots-clés, même avec une petite faute, puis choisis la saison, la version et la qualité disponibles.\n\nAucun paiement et aucune génération d’image ne sont activés dans cette version.",
        reply_markup=menu_markup(),
    )


async def help_command(update: Update, context: ContextTypes.DEFAULT_TYPE) -> None:
    await update.effective_message.reply_text("🔍 Envoie simplement une recherche, par exemple :\n`Re Zero S1 E4 VF`\n`Jujutsu Kaisen saison 1`\n`one piece vostfr`", parse_mode=ParseMode.MARKDOWN, reply_markup=menu_markup())


async def menu_callback(update: Update, context: ContextTypes.DEFAULT_TYPE) -> None:
    query = update.callback_query
    await query.answer()
    if query.data == "menu:home":
        await query.edit_message_text("🏠 Tableau de bord ANIVORA", reply_markup=menu_markup())
    elif query.data == "menu:search":
        await query.edit_message_text("✍️ Envoie le nom de l’animé avec tes mots-clés.\nExemple : `Re Zero S1 E4 VF`", parse_mode=ParseMode.MARKDOWN, reply_markup=InlineKeyboardMarkup([[InlineKeyboardButton("🏠 Menu", callback_data="menu:home")]]))
    elif query.data == "menu:catalog":
        items = db.catalog()
        text = "📚 *Catalogue ANIVORA*\n\n" + ("\n".join(f"• {item['title']} — {item['episodes']} épisode(s)" for item in items) if items else "Le catalogue est encore vide.")
        await query.edit_message_text(text, parse_mode=ParseMode.MARKDOWN, reply_markup=InlineKeyboardMarkup([[InlineKeyboardButton("🔍 Rechercher", callback_data="menu:search")], [InlineKeyboardButton("🏠 Menu", callback_data="menu:home")]]))


async def text_search(update: Update, context: ContextTypes.DEFAULT_TYPE) -> None:
    text = (update.effective_message.text or "").strip()
    if not text or text.startswith("/"): return
    season_match = re.search(r"(?:saison|season|s)\s*[:._-]?\s*(\d+)\b", text, re.I)
    season = int(season_match.group(1)) if season_match else None
    rows = db.search(text, season)
    user_results[update.effective_user.id] = [int(row["id"]) for row in rows]
    if not rows:
        await update.effective_message.reply_text("😕 Aucun résultat. Essaie avec un autre mot-clé ou retire la saison/qualité.", reply_markup=menu_markup())
        return
    await update.effective_message.reply_text(f"🔎 {len(rows)} résultat(s) trouvé(s) pour « {text} »", reply_markup=results_markup(user_results[update.effective_user.id]))


async def pagination_callback(update: Update, context: ContextTypes.DEFAULT_TYPE) -> None:
    query = update.callback_query
    await query.answer()
    if query.data == "noop": return
    page = int(query.data.split(":", 1)[1])
    ids = user_results.get(query.from_user.id, [])
    await query.edit_message_reply_markup(reply_markup=results_markup(ids, page))


async def play_callback(update: Update, context: ContextTypes.DEFAULT_TYPE) -> None:
    query = update.callback_query
    await query.answer("📤 Envoi de l’épisode…")
    try: media_id = int(query.data.split(":", 1)[1])
    except ValueError: return
    row = db.get_by_id(media_id)
    if not row:
        await query.message.reply_text("❌ Cet épisode n’est plus disponible.")
        return
    await copy_media(update.effective_chat.id, row, context)


async def send_deep_link_episode(update: Update, payload: str, context: ContextTypes.DEFAULT_TYPE) -> None:
    media_id = db.verify_deep_link(payload)
    if not media_id:
        await update.effective_message.reply_text("❌ Ce lien ANIVORA est expiré ou invalide. Ouvre un nouveau lien depuis la Mini App.", reply_markup=menu_markup())
        return
    row = db.get_by_id(media_id)
    if not row:
        await update.effective_message.reply_text("❌ Cet épisode n’est plus disponible.", reply_markup=menu_markup())
        return
    await copy_media(update.effective_chat.id, row, context)


async def copy_media(chat_id: int, row, context: ContextTypes.DEFAULT_TYPE | None) -> None:
    bot = context.bot if context else None
    if not bot: return
    try:
        await bot.copy_message(chat_id=chat_id, from_chat_id=int(row["channel_id"]), message_id=int(row["message_id"]))
        await bot.send_message(chat_id, f"✅ {row['title']} · S{row['season'] or 1} E{row['episode'] or 'film'} · {row['version']} · {row['quality']}", reply_markup=menu_markup())
    except Exception:
        logger.exception("Impossible de copier le média %s", row["id"])
        await bot.send_message(chat_id, "❌ Telegram ne permet plus d’accéder à ce média.", reply_markup=menu_markup())


async def index_post(update: Update, context: ContextTypes.DEFAULT_TYPE) -> None:
    post = update.channel_post or update.edited_channel_post
    if not post or not post.chat: return
    if settings.private_channel_id and post.chat.id != settings.private_channel_id and post.chat.id not in settings.source_channel_ids: return
    caption = post.caption or ""
    is_photo = bool(post.photo)
    parsed = parse_media_caption(caption, is_photo=is_photo)
    if not parsed:
        logger.info("Publication ignorée : légende non exploitable (%s)", post.message_id)
        return
    media = post.video or post.document
    file_id = media.file_id if media else None
    poster_file_id = post.photo[-1].file_id if post.photo else None
    db.upsert_media(parsed, channel_id=post.chat.id, message_id=post.message_id, file_id=file_id, poster_file_id=poster_file_id, duration_seconds=getattr(media, "duration", None), size_bytes=getattr(media, "file_size", None), caption=caption)
    logger.info("Indexé: %s S%s E%s %s %s", parsed.title, parsed.season or "-", parsed.episode or "-", parsed.version, parsed.quality)
    await sync_catalog()


async def sync_catalog() -> None:
    if not settings.mini_app_sync_url or not settings.mini_app_sync_secret: return
    try:
        timeout = aiohttp.ClientTimeout(total=20)
        async with aiohttp.ClientSession(timeout=timeout) as session:
            async with session.post(settings.mini_app_sync_url, json={"items": db.catalog()}, headers={"x-anivora-sync-secret": settings.mini_app_sync_secret}) as response:
                if response.status >= 300: logger.warning("Synchronisation Mini App HTTP %s", response.status)
                else: logger.info("Catalogue Mini App synchronisé")
    except Exception:
        logger.exception("Synchronisation Mini App impossible")


async def scheduled_sync(context: ContextTypes.DEFAULT_TYPE) -> None:
    await sync_catalog()


def main() -> None:
    if not settings.bot_token: raise RuntimeError("BOT_TOKEN est obligatoire")
    if not settings.deep_link_secret: raise RuntimeError("DEEP_LINK_SECRET est obligatoire")
    if not settings.bot_username: raise RuntimeError("BOT_USERNAME est obligatoire (sans @)")
    application = Application.builder().token(settings.bot_token).build()
    application.add_handler(CommandHandler("start", start))
    application.add_handler(CommandHandler("help", help_command))
    application.add_handler(CallbackQueryHandler(menu_callback, pattern=r"^menu:"))
    application.add_handler(CallbackQueryHandler(pagination_callback, pattern=r"^(page:|noop$)"))
    application.add_handler(CallbackQueryHandler(play_callback, pattern=r"^play:"))
    application.add_handler(MessageHandler(filters.ChatType.CHANNEL & (filters.UpdateType.CHANNEL_POST | filters.UpdateType.EDITED_CHANNEL_POST), index_post))
    application.add_handler(MessageHandler(filters.TEXT & ~filters.COMMAND, text_search))
    application.job_queue.run_repeating(scheduled_sync, interval=max(settings.sync_interval_seconds, 30), first=5)
    logger.info("ANIVORA Bot démarré — recherche et synchronisation actives, paiements/images désactivés")
    application.run_polling(allowed_updates=Update.ALL_TYPES, drop_pending_updates=False)


if __name__ == "__main__": main()
