import "dotenv/config";
import crypto from "node:crypto";
import express, { type Express } from "express";
import { createExpressMiddleware } from "@trpc/server/adapters/express";
import { publicPlatformScript } from "./_core/publicConfig";
import { appRouter } from "./routers";
import { createContext } from "./_core/context";
import { deleteCatalogEpisode, deleteCatalogItem, findCatalogItem, getAdminReports, getCatalog, getCatalogStatus, removeCatalogEpisode, removeCatalogItem, removePoster, renameCatalogItem, replaceCatalog, replacePoster, updateCatalogEpisode } from "./catalog";
import { claimAccessReferrals, claimPublishJobs, createPublishJob, finishPublishJob, getConnectedChannelCount, getDailyUserStats, getFreePublishCount, getPublishChannelsForUser, getPublishJobsForUser, getPublishReferralCount, getStoredAdminIds, getTotalUserCount, hasPublishedAnime, recordAccessReferral, recordPublishReferral, saveAdminIds, trackDailyUser, upsertPublishChannel } from "./publishStore";

function adminIds() {
  return new Set([
    ...(process.env.TELEGRAM_ADMIN_IDS || "").split(",").map((value) => value.trim()).filter(Boolean),
    ...getStoredAdminIds().map(String),
  ]);
}

function telegramUserFromInitData(initData: string | undefined) {
  const botToken = process.env.TELEGRAM_BOT_TOKEN;
  if (!botToken || !initData) return null;

  try {
    const params = new URLSearchParams(initData);
    const receivedHash = params.get("hash");
    const authDate = Number(params.get("auth_date") || 0);
    if (!receivedHash || !authDate || Date.now() / 1000 - authDate > 86400) return null;

    params.delete("hash");
    const dataCheckString = [...params.entries()]
      .sort(([left], [right]) => left.localeCompare(right))
      .map(([key, value]) => `${key}=${value}`)
      .join("\n");
    const secretKey = crypto.createHmac("sha256", "WebAppData").update(botToken).digest();
    const calculatedHash = crypto.createHmac("sha256", secretKey).update(dataCheckString).digest("hex");
    if (receivedHash.length !== calculatedHash.length || !crypto.timingSafeEqual(Buffer.from(receivedHash), Buffer.from(calculatedHash))) return null;

    const user = JSON.parse(params.get("user") || "null") as { id?: number; first_name?: string; username?: string } | null;
    return user?.id ? { ...user, startParam: params.get("start_param") || "" } : null;
  } catch {
    return null;
  }
}

function authenticatedAdmin(req: express.Request) {
  const user = telegramUserFromInitData(req.header("x-telegram-init-data"));
  return user && adminIds().has(String(user.id)) ? user : null;
}

function authenticatedTelegramUser(req: express.Request) {
  const user = telegramUserFromInitData(req.header("x-telegram-init-data"));
  if (user?.id) trackDailyUser(user.id);
  return user;
}

/** API routes mounted under /api by the Railway Express server. */
export function createApiApp(): Express {
  const app = express();

  app.use(express.json({ limit: "50mb" }));
  app.use(express.urlencoded({ limit: "50mb", extended: true }));

  app.get("/health", (_req, res) => {
    res.set("Cache-Control", "no-store");
    return res.json({ status: "ok", service: "anivora" });
  });

  app.post("/analytics/visit", (req,res)=>{ const user=authenticatedTelegramUser(req); if(!user)return res.status(401).json({error:"Valid Telegram Mini App data required"}); return res.json({ok:true}); });

  app.get("/catalog", (_req, res) => {
    res.set("Cache-Control", "no-store");
    return res.json({ items: getCatalog(), source: "telegram" });
  });

  app.get("/publish/config", (_req, res) => {
    res.set("Cache-Control", "no-store");
    return res.json({ botUsername: (process.env.TELEGRAM_BOT_USERNAME || "").trim().replace(/^@/, "") });
  });

  app.get("/publish/referrals", (req, res) => {
    const user = authenticatedTelegramUser(req);
    if (!user) return res.status(401).json({ error: "Valid Telegram Mini App data required" });
    const animeId = String(req.query.animeId || "");
    if (!findCatalogItem(animeId)) return res.status(404).json({ error: "Anime not found" });
    const botUsername = (process.env.TELEGRAM_BOT_USERNAME || "").trim().replace(/^@/, "");
    const miniAppShortName = (process.env.TELEGRAM_MINI_APP_SHORT_NAME || "myapp").trim().replace(/^\/+/, "");
    const startParam = `iv_${user.id}_${animeId}`;
    res.set("Cache-Control", "no-store");
    return res.json({
      count: getPublishReferralCount(user.id!, animeId),
      required: 3,
      inviteUrl: botUsername
        ? miniAppShortName
          ? `https://t.me/${botUsername}/${encodeURIComponent(miniAppShortName)}?startapp=${encodeURIComponent(startParam)}`
          : `https://t.me/${botUsername}?start=${encodeURIComponent(startParam)}`
        : null,
    });
  });

  app.post("/publish/referrals", (req, res) => {
    const user = authenticatedTelegramUser(req);
    if (!user) return res.status(401).json({ error: "Valid Telegram Mini App data required" });
    const match = /^iv_(\d+)_([a-zA-Z0-9_-]{1,32})$/.exec(user.startParam || "");
    if (!match || !findCatalogItem(match[2])) return res.json({ recorded: false });
    const ownerUserId = Number(match[1]);
    const recorded = Number.isSafeInteger(ownerUserId) && ownerUserId > 0
      ? recordPublishReferral(ownerUserId, match[2], user.id!)
      : false;
    return res.json({ recorded });
  });

  app.post("/access/referrals", (req, res) => {
    const user = authenticatedTelegramUser(req);
    if (!user) return res.status(401).json({ error: "Valid Telegram Mini App data required" });
    const match = /^ac_(\d+)_([a-zA-Z0-9_-]{1,32})$/.exec(user.startParam || "");
    if (!match || !findCatalogItem(match[2])) return res.json({ recorded: false });
    const ownerUserId = Number(match[1]);
    const recorded = Number.isSafeInteger(ownerUserId) && ownerUserId > 0 ? recordAccessReferral(ownerUserId, match[2], user.id!) : false;
    return res.json({ recorded });
  });

  app.get("/access/referrals/claim", (req, res) => {
    const expected = process.env.TELEGRAM_SYNC_SECRET;
    if (!expected || req.header("x-anivora-sync-secret") !== expected) return res.status(401).json({ error: "Unauthorized" });
    return res.json({ referrals: claimAccessReferrals(100) });
  });

  app.post("/publish/referral-sync", (req, res) => {
    const expected = process.env.TELEGRAM_SYNC_SECRET;
    if (!expected || req.header("x-anivora-sync-secret") !== expected) {
      return res.status(401).json({ error: "Unauthorized" });
    }
    const { ownerUserId, invitedUserId, animeId } = req.body || {};
    if (!Number.isSafeInteger(ownerUserId) || ownerUserId <= 0 || !Number.isSafeInteger(invitedUserId) || invitedUserId <= 0 ||
        typeof animeId !== "string" || !/^[a-zA-Z0-9_-]{1,32}$/.test(animeId) || !findCatalogItem(animeId)) {
      return res.status(400).json({ error: "Invalid referral" });
    }
    const recorded = recordPublishReferral(ownerUserId, animeId, invitedUserId);
    return res.json({ ok: true, recorded, count: getPublishReferralCount(ownerUserId, animeId) });
  });

  app.get("/publish/channels", (req, res) => {
    const user = authenticatedTelegramUser(req);
    if (!user) return res.status(401).json({ error: "Valid Telegram Mini App data required" });
    res.set("Cache-Control", "no-store");
    return res.json({ channels: getPublishChannelsForUser(user.id!) });
  });

  app.post("/publish/request", (req, res) => {
    const user = authenticatedTelegramUser(req);
    if (!user) return res.status(401).json({ error: "Valid Telegram Mini App data required" });
    const animeId = String(req.body?.animeId || "");
    const targetChatId = Number(req.body?.channelId);
    const anime = findCatalogItem(animeId);
    if (!anime || anime.episodes < 1 || !Number.isSafeInteger(targetChatId)) return res.status(400).json({ error: "Invalid anime or channel" });
    const channel = getPublishChannelsForUser(user.id!).find((entry) => entry.chatId === targetChatId);
    if (!channel || !channel.connected) return res.status(403).json({ error: "Channel is not connected to this Telegram user" });
    if (!channel.canPostMessages || !channel.canEditMessages || !channel.canDeleteMessages) return res.status(403).json({ error: "Bot is missing required channel permissions" });
    const alreadyPublished = hasPublishedAnime(user.id!, targetChatId, animeId);
    const freePublicationsUsed = getFreePublishCount(user.id!, targetChatId);
    const isFree = alreadyPublished || freePublicationsUsed < 3;
    const referralCount = getPublishReferralCount(user.id!, animeId);
    if (!isFree && referralCount < 3) return res.status(403).json({ error: "Pour continuer à publier dans ce canal, invite trois personnes avec ton lien personnel.", referralCount, required: 3, freePublicationsUsed });
    const job = createPublishJob(user.id!, animeId, targetChatId);
    res.set("Cache-Control", "no-store");
    return res.status(202).json({ job: { id: job.id, status: job.status, createdAt: job.createdAt } });
  });

  app.get("/publish/jobs", (req, res) => {
    const user = authenticatedTelegramUser(req);
    if (!user) return res.status(401).json({ error: "Valid Telegram Mini App data required" });
    res.set("Cache-Control", "no-store");
    return res.json({ jobs: getPublishJobsForUser(user.id!) });
  });

  app.post("/publish/queue/claim", (req, res) => {
    const expected = process.env.TELEGRAM_SYNC_SECRET;
    if (!expected || req.header("x-anivora-sync-secret") !== expected) return res.status(401).json({ error: "Unauthorized" });
    return res.json({ jobs: claimPublishJobs(3) });
  });

  app.post("/publish/queue/:id/finish", (req, res) => {
    const expected = process.env.TELEGRAM_SYNC_SECRET;
    if (!expected || req.header("x-anivora-sync-secret") !== expected) return res.status(401).json({ error: "Unauthorized" });
    const error = req.body?.error ? String(req.body.error) : undefined;
    return finishPublishJob(req.params.id, error)
      ? res.json({ ok: true })
      : res.status(404).json({ error: "Publish job not found" });
  });

  app.post("/publish/channel-sync", (req, res) => {
    const expected = process.env.TELEGRAM_SYNC_SECRET;
    if (!expected || req.header("x-anivora-sync-secret") !== expected) {
      return res.status(401).json({ error: "Unauthorized" });
    }
    const event = req.body || {};
    if (!Number.isSafeInteger(event.actorUserId) || event.actorUserId <= 0 ||
        !Number.isSafeInteger(event.chatId) || !String(event.title || "").trim() ||
        typeof event.connected !== "boolean") {
      return res.status(400).json({ error: "Invalid channel event" });
    }
    upsertPublishChannel({
      actorUserId: event.actorUserId,
      chatId: event.chatId,
      title: String(event.title).trim().slice(0, 200),
      username: typeof event.username === "string" ? event.username.replace(/^@/, "").slice(0, 64) : undefined,
      connected: event.connected,
      canPostMessages: event.canPostMessages === true,
      canEditMessages: event.canEditMessages === true,
      canDeleteMessages: event.canDeleteMessages === true,
    });
    return res.json({ ok: true });
  });

  app.post("/catalog/sync", (req, res) => {
    const expected = process.env.TELEGRAM_SYNC_SECRET;
    if (!expected || req.header("x-anivora-sync-secret") !== expected) {
      return res.status(401).json({ error: "Unauthorized" });
    }

    const items = Array.isArray(req.body?.items) ? req.body.items : [];
    const count = replaceCatalog(items, Array.isArray(req.body?.reports) ? req.body.reports : undefined);
    res.set("Cache-Control", "no-store");
    return res.json({ ok: true, count });
  });

  app.get("/admin/status", (req, res) => {
    const user = authenticatedAdmin(req);
    if (!user) return res.status(403).json({ isAdmin: false });
    return res.json({
      isAdmin: true,
      userId: user.id,
      ...getCatalogStatus(),
      telegramConfigured: Boolean(process.env.TELEGRAM_BOT_TOKEN),
      syncConfigured: Boolean(process.env.TELEGRAM_SYNC_SECRET),
      connectedChannelCount: getConnectedChannelCount(),
      totalUserCount: getTotalUserCount(),
      dailyUsers: getDailyUserStats(30),
      adminIds: [...adminIds()].map(Number).filter(Number.isSafeInteger),
    });
  });

  app.get("/admin/reports", (req, res) => {
    if (!authenticatedAdmin(req)) return res.status(403).json({ error: "Administrator access required" });
    return res.json({ reports: getAdminReports() });
  });

  app.post("/catalog/admin/poster", (req, res) => {
    if (!authenticatedAdmin(req)) return res.status(403).json({ error: "Administrator access required" });

    const id = String(req.body?.id || "");
    const poster = String(req.body?.poster || "");
    return replacePoster(id, poster)
      ? res.json({ ok: true })
      : res.status(404).json({ error: "Anime not found" });
  });

  app.post("/admin/admin-ids", (req, res) => { const user=authenticatedAdmin(req); if(!user)return res.status(403).json({error:"Administrator access required"}); const values=Array.isArray(req.body?.ids)?req.body.ids:String(req.body?.ids||"").split(","); const ids=Array.from(new Set<number>(values.map((value:unknown)=>Number(String(value).trim())).filter((value:number)=>Number.isSafeInteger(value)&&value>0))); if(!ids.includes(user.id!))return res.status(400).json({error:"La liste doit conserver au moins l’administrateur actuellement connecté."}); return res.json({adminIds:saveAdminIds(ids)}); });

  app.post("/catalog/admin/title", (req, res) => {
    if (!authenticatedAdmin(req)) return res.status(403).json({ error: "Administrator access required" });
    return renameCatalogItem(String(req.body?.id || ""), String(req.body?.title || ""))
      ? res.json({ ok: true })
      : res.status(404).json({ error: "Anime not found or title is empty" });
  });

  app.post("/catalog/admin/poster/delete", (req, res) => {
    if (!authenticatedAdmin(req)) return res.status(403).json({ error: "Administrator access required" });
    return removePoster(String(req.body?.id || ""))
      ? res.json({ ok: true })
      : res.status(404).json({ error: "Anime not found" });
  });

  app.post("/catalog/admin/delete", (req, res) => {
    if (!authenticatedAdmin(req)) return res.status(403).json({ error: "Administrator access required" });
    return removeCatalogItem(String(req.body?.id || ""))
      ? res.json({ ok: true })
      : res.status(404).json({ error: "Anime not found" });
  });

  app.post("/catalog/admin/delete-episode", (req,res)=>{ if(!authenticatedAdmin(req))return res.status(403).json({error:"Administrator access required"}); const episodeId=Number(req.body?.episodeId); return Number.isSafeInteger(episodeId)&&deleteCatalogEpisode(String(req.body?.id||""),episodeId)?res.json({ok:true}):res.status(404).json({error:"Episode not found"}); });

  app.post("/catalog/admin/episode/delete", (req, res) => {
    if (!authenticatedAdmin(req)) return res.status(403).json({ error: "Administrator access required" });
    const episodeId = Number(req.body?.episodeId);
    return Number.isSafeInteger(episodeId) && removeCatalogEpisode(String(req.body?.id || ""), episodeId)
      ? res.json({ ok: true })
      : res.status(404).json({ error: "Episode not found" });
  });

  app.post("/catalog/admin/episode/update", (req, res) => {
    if (!authenticatedAdmin(req)) return res.status(403).json({ error: "Administrator access required" });
    const episodeId = Number(req.body?.episodeId);
    return Number.isSafeInteger(episodeId) && updateCatalogEpisode(String(req.body?.id || ""), episodeId, String(req.body?.title || ""), typeof req.body?.deepLink === "string" ? req.body.deepLink : undefined)
      ? res.json({ ok: true })
      : res.status(404).json({ error: "Episode not found" });
  });

  app.get("/posters/:id", async (req, res) => {
    const item = findCatalogItem(req.params.id);
    const token = process.env.TELEGRAM_BOT_TOKEN;
    if (!item?.posterFileId || !token) return res.status(404).end();

    try {
      const fileInfo = await fetch(
        `https://api.telegram.org/bot${token}/getFile?file_id=${encodeURIComponent(item.posterFileId)}`
      ).then((response) => response.json() as Promise<{ ok: boolean; result?: { file_path?: string } }>);

      if (!fileInfo.ok || !fileInfo.result?.file_path) return res.status(404).end();

      const media = await fetch(`https://api.telegram.org/file/bot${token}/${fileInfo.result.file_path}`);
      if (!media.ok || !media.body) return res.status(404).end();

      res.setHeader("Content-Type", media.headers.get("content-type") || "image/jpeg");
      res.setHeader("Cache-Control", "public, max-age=3600");
      for await (const chunk of media.body as any) res.write(chunk);
      return res.end();
    } catch {
      return res.status(502).end();
    }
  });

  app.get("/platform/config.js", (_req, res) => {
    res.set("Cache-Control", "no-store").type("application/javascript").send(publicPlatformScript());
  });

  app.use(
    "/trpc",
    createExpressMiddleware({
      router: appRouter,
      createContext,
    })
  );

  return app;
}

export default createApiApp;
