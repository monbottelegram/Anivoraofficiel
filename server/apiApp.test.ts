import crypto from "node:crypto";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";

afterEach(() => { vi.unstubAllEnvs(); vi.resetModules(); });

describe("publish configuration endpoint", () => {
  it("returns the public bot username without the @ prefix", async () => {
    vi.stubEnv("TELEGRAM_BOT_USERNAME", "@anivora_test_bot");
    const { createApiApp } = await import("./apiApp");
    const server = createServer(createApiApp());
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const address = server.address() as AddressInfo;

    try {
      const response = await fetch(`http://127.0.0.1:${address.port}/publish/config`);
      expect(response.status).toBe(200);
      const body = await response.json();
      expect(body).toEqual({ botUsername: "anivora_test_bot" });
      expect(body).not.toHaveProperty("token");
    } finally {
      await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
    }
  });

  it("stores bot-reported rights and returns the channel only to its linked Telegram user", async () => {
    const directory = mkdtempSync(join(tmpdir(), "anivora-publish-test-"));
    vi.stubEnv("TELEGRAM_BOT_TOKEN", "bot-token-test");
    vi.stubEnv("TELEGRAM_SYNC_SECRET", "sync-secret-test");
    vi.stubEnv("TELEGRAM_BOT_USERNAME", "anivora_test_bot");
    vi.stubEnv("TELEGRAM_MINI_APP_SHORT_NAME", "Anivora");
    vi.stubEnv("PUBLISH_CHANNELS_PATH", join(directory, "channels.json"));
    vi.stubEnv("CATALOG_STORE_PATH", join(directory, "catalog.json"));
    const { createApiApp } = await import("./apiApp");
    const server = createServer(createApiApp());
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const address = server.address() as AddressInfo;
    const base = `http://127.0.0.1:${address.port}`;

    try {
      const catalogSync = await fetch(`${base}/catalog/sync`, {
        method: "POST",
        headers: { "content-type": "application/json", "x-anivora-sync-secret": "sync-secret-test" },
        body: JSON.stringify({ items: [{ id: "rezero", title: "Re : Zero", kind: "Série", seasons: [], episodeItems: [{ id: 1, number: 1, title: "Re : Zero", version: "VF", quality: "720p" }], episodes: 1, versions: ["VF"], qualities: ["720p"] }, { id: "jujutsu", title: "Jujutsu Kaisen", kind: "Série", seasons: [], episodeItems: [], episodes: 0, versions: [], qualities: [] }] }),
      });
      expect(catalogSync.status).toBe(200);

      const sync = await fetch(`${base}/publish/channel-sync`, {
        method: "POST",
        headers: { "content-type": "application/json", "x-anivora-sync-secret": "sync-secret-test" },
        body: JSON.stringify({ actorUserId: 12345, chatId: -1009876, title: "Mon canal", username: "mon_canal", connected: true, canPostMessages: true, canEditMessages: true, canDeleteMessages: false }),
      });
      expect(sync.status).toBe(200);

      const ownerChannels = await fetch(`${base}/publish/channels`, { headers: { "x-telegram-init-data": signedInitData(12345) } });
      expect(ownerChannels.status).toBe(200);
      expect(await ownerChannels.json()).toMatchObject({ channels: [{ chatId: -1009876, title: "Mon canal", canPostMessages: true, canEditMessages: true, canDeleteMessages: false }] });

      const otherUserChannels = await fetch(`${base}/publish/channels`, { headers: { "x-telegram-init-data": signedInitData(99999) } });
      expect(await otherUserChannels.json()).toEqual({ channels: [] });

      const forgedSync = await fetch(`${base}/publish/channel-sync`, { method: "POST", headers: { "content-type": "application/json", "x-anivora-sync-secret": "wrong" }, body: "{}" });
      expect(forgedSync.status).toBe(401);

      const invite = await fetch(`${base}/publish/referrals?animeId=rezero`, { headers: { "x-telegram-init-data": signedInitData(12345) } });
      expect(await invite.json()).toMatchObject({ count: 0, required: 3, inviteUrl: "https://t.me/anivora_test_bot/Anivora?startapp=iv_12345_rezero" });

      const referral = { ownerUserId: 12345, invitedUserId: 22222, animeId: "rezero" };
      const referralSync = () => fetch(`${base}/publish/referral-sync`, {
        method: "POST",
        headers: { "content-type": "application/json", "x-anivora-sync-secret": "sync-secret-test" },
        body: JSON.stringify(referral),
      });
      expect((await referralSync()).status).toBe(200);
      expect((await referralSync()).status).toBe(200);

      const directReferral = () => fetch(`${base}/publish/referrals`, { method: "POST", headers: { "x-telegram-init-data": signedInitData(33333, "iv_12345_rezero") } });
      expect((await directReferral()).status).toBe(200);
      expect((await directReferral()).status).toBe(200);
      const referralStatus = await fetch(`${base}/publish/referrals?animeId=rezero`, { headers: { "x-telegram-init-data": signedInitData(12345) } });
      expect(await referralStatus.json()).toMatchObject({ count: 2, required: 3 });
      const otherAnime = await fetch(`${base}/publish/referrals?animeId=jujutsu`, { headers: { "x-telegram-init-data": signedInitData(12345) } });
      expect(await otherAnime.json()).toMatchObject({ count: 0, required: 3 });

      const earlyRequest = await fetch(`${base}/publish/request`, { method: "POST", headers: { "content-type": "application/json", "x-telegram-init-data": signedInitData(12345) }, body: JSON.stringify({ animeId: "rezero", channelId: -1009876 }) });
      expect(earlyRequest.status).toBe(403);
      expect(await earlyRequest.json()).toMatchObject({ error: "Bot is missing required channel permissions" });
      await fetch(`${base}/publish/channel-sync`, { method: "POST", headers: { "content-type": "application/json", "x-anivora-sync-secret": "sync-secret-test" }, body: JSON.stringify({ actorUserId: 12345, chatId: -1009876, title: "Mon canal", connected: true, canPostMessages: true, canEditMessages: true, canDeleteMessages: true }) });
      const tooFewInvites = await fetch(`${base}/publish/request`, { method: "POST", headers: { "content-type": "application/json", "x-telegram-init-data": signedInitData(12345) }, body: JSON.stringify({ animeId: "rezero", channelId: -1009876 }) });
      expect(tooFewInvites.status).toBe(403);
      expect(await tooFewInvites.json()).toMatchObject({ referralCount: 2, required: 3 });
      await fetch(`${base}/publish/referral-sync`, { method: "POST", headers: { "content-type": "application/json", "x-anivora-sync-secret": "sync-secret-test" }, body: JSON.stringify({ ownerUserId: 12345, invitedUserId: 44444, animeId: "rezero" }) });
      await fetch(`${base}/publish/channel-sync`, { method: "POST", headers: { "content-type": "application/json", "x-anivora-sync-secret": "sync-secret-test" }, body: JSON.stringify({ actorUserId: 12345, chatId: -1009876, title: "Mon canal", connected: true, canPostMessages: true, canEditMessages: true, canDeleteMessages: true }) });
      const request = await fetch(`${base}/publish/request`, { method: "POST", headers: { "content-type": "application/json", "x-telegram-init-data": signedInitData(12345) }, body: JSON.stringify({ animeId: "rezero", channelId: -1009876 }) });
      expect(request.status).toBe(202);
      const { job } = await request.json();
      expect(job).toMatchObject({ status: "pending" });
      expect((await fetch(`${base}/publish/queue/claim`, { method: "POST", headers: { "x-anivora-sync-secret": "wrong" } })).status).toBe(401);
      const claim = await fetch(`${base}/publish/queue/claim`, { method: "POST", headers: { "x-anivora-sync-secret": "sync-secret-test" } });
      expect((await claim.json()).jobs).toMatchObject([{ id: job.id, animeId: "rezero", targetChatId: -1009876, status: "processing" }]);
      const finish = await fetch(`${base}/publish/queue/${job.id}/finish`, { method: "POST", headers: { "content-type": "application/json", "x-anivora-sync-secret": "sync-secret-test" }, body: JSON.stringify({}) });
      expect(finish.status).toBe(200);
      const jobStatus = await fetch(`${base}/publish/jobs`, { headers: { "x-telegram-init-data": signedInitData(12345) } });
      expect((await jobStatus.json()).jobs).toMatchObject([{ id: job.id, status: "done" }]);
    } finally {
      await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
      rmSync(directory, { recursive: true, force: true });
    }
  });
});

function signedInitData(userId: number, startParam?: string) {
  const values = new URLSearchParams({ auth_date: String(Math.floor(Date.now() / 1000)), user: JSON.stringify({ id: userId, first_name: "Test" }) });
  if (startParam) values.set("start_param", startParam);
  const checkString = [...values.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([key, value]) => `${key}=${value}`).join("\n");
  const secretKey = crypto.createHmac("sha256", "WebAppData").update("bot-token-test").digest();
  const hash = crypto.createHmac("sha256", secretKey).update(checkString).digest("hex");
  values.set("hash", hash);
  return values.toString();
}
