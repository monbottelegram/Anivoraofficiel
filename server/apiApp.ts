import "dotenv/config";
import crypto from "node:crypto";
import express, { type Express } from "express";
import { createExpressMiddleware } from "@trpc/server/adapters/express";
import { publicPlatformScript } from "./_core/publicConfig";
import { appRouter } from "./routers";
import { createContext } from "./_core/context";
import { findCatalogItem, getCatalog, getCatalogStatus, replaceCatalog, replacePoster } from "./catalog";

function adminIds() {
  return new Set(
    (process.env.TELEGRAM_ADMIN_IDS || "")
      .split(",")
      .map((value) => value.trim())
      .filter(Boolean)
  );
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
    return user?.id ? user : null;
  } catch {
    return null;
  }
}

function authenticatedAdmin(req: express.Request) {
  const user = telegramUserFromInitData(req.header("x-telegram-init-data"));
  return user && adminIds().has(String(user.id)) ? user : null;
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

  app.get("/catalog", (_req, res) => {
    res.set("Cache-Control", "no-store");
    return res.json({ items: getCatalog(), source: "telegram" });
  });

  app.post("/catalog/sync", (req, res) => {
    const expected = process.env.TELEGRAM_SYNC_SECRET;
    if (!expected || req.header("x-anivora-sync-secret") !== expected) {
      return res.status(401).json({ error: "Unauthorized" });
    }

    const items = Array.isArray(req.body?.items) ? req.body.items : [];
    const count = replaceCatalog(items);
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
    });
  });

  app.post("/catalog/admin/poster", (req, res) => {
    if (!authenticatedAdmin(req)) return res.status(403).json({ error: "Administrator access required" });

    const id = String(req.body?.id || "");
    const poster = String(req.body?.poster || "");
    return replacePoster(id, poster)
      ? res.json({ ok: true })
      : res.status(404).json({ error: "Anime not found" });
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
