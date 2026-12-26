import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { dirname } from "node:path";

export type PublishChannel = {
  chatId: number;
  title: string;
  username?: string;
  userIds: number[];
  connected: boolean;
  canPostMessages: boolean;
  canEditMessages: boolean;
  canDeleteMessages: boolean;
  updatedAt: string;
};

type ChannelEvent = Omit<PublishChannel, "userIds" | "updatedAt"> & { actorUserId: number };
type PublishReferral = { ownerUserId: number; animeId: string; invitedUserId: number; createdAt: string };
export type AccessReferral = { ownerUserId: number; animeId: string; invitedUserId: number; createdAt: string };
export type PublishJob = { id: string; ownerUserId: number; animeId: string; targetChatId: number; status: "pending" | "processing" | "done" | "failed"; createdAt: string; claimedAt?: string; finishedAt?: string; error?: string };
type PublishStoreData = { channels: PublishChannel[]; referrals: PublishReferral[]; accessReferrals: AccessReferral[]; jobs: PublishJob[] };
const storePath = () => process.env.PUBLISH_CHANNELS_PATH || "./data/publish_channels.json";

function readStore(): PublishStoreData {
  try {
    const value = JSON.parse(readFileSync(storePath(), "utf8")) as { channels?: PublishChannel[]; referrals?: PublishReferral[]; accessReferrals?: AccessReferral[]; jobs?: PublishJob[] };
    return { channels: Array.isArray(value.channels) ? value.channels : [], referrals: Array.isArray(value.referrals) ? value.referrals : [], accessReferrals: Array.isArray(value.accessReferrals) ? value.accessReferrals : [], jobs: Array.isArray(value.jobs) ? value.jobs : [] };
  } catch {
    return { channels: [], referrals: [], accessReferrals: [], jobs: [] };
  }
}

function writeStore(value: PublishStoreData) {
  const path = storePath();
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, JSON.stringify(value, null, 2));
}

export function upsertPublishChannel(event: ChannelEvent) {
  const store = readStore();
  const channels = store.channels;
  const existing = channels.find((channel) => channel.chatId === event.chatId);
  const userIds = new Set(existing?.userIds || []);
  if (event.connected) userIds.add(event.actorUserId);
  const next: PublishChannel = {
    chatId: event.chatId,
    title: event.title,
    username: event.username,
    userIds: [...userIds],
    connected: event.connected,
    canPostMessages: event.canPostMessages,
    canEditMessages: event.canEditMessages,
    canDeleteMessages: event.canDeleteMessages,
    updatedAt: new Date().toISOString(),
  };
  writeStore({ ...store, channels: existing
    ? channels.map((channel) => channel.chatId === event.chatId ? next : channel)
    : [...channels, next] });
}

export function getPublishChannelsForUser(userId: number) {
  return readStore().channels
    .filter((channel) => channel.userIds.includes(userId))
    .map(({ userIds: _userIds, ...channel }) => channel)
    .sort((a, b) => a.title.localeCompare(b.title, "fr"));
}

export function recordPublishReferral(ownerUserId: number, animeId: string, invitedUserId: number) {
  if (ownerUserId === invitedUserId) return false;
  const store = readStore();
  const duplicate = store.referrals.some((referral) => referral.ownerUserId === ownerUserId && referral.animeId === animeId && referral.invitedUserId === invitedUserId);
  if (duplicate) return false;
  store.referrals.push({ ownerUserId, animeId, invitedUserId, createdAt: new Date().toISOString() });
  writeStore(store);
  return true;
}

export function getPublishReferralCount(ownerUserId: number, animeId: string) {
  return readStore().referrals.filter((referral) => referral.ownerUserId === ownerUserId && referral.animeId === animeId).length;
}

export function recordAccessReferral(ownerUserId: number, animeId: string, invitedUserId: number) {
  if (ownerUserId === invitedUserId) return false;
  const store = readStore();
  if (store.accessReferrals.some((referral) => referral.ownerUserId === ownerUserId && referral.animeId === animeId && referral.invitedUserId === invitedUserId)) return false;
  store.accessReferrals.push({ ownerUserId, animeId, invitedUserId, createdAt: new Date().toISOString() });
  writeStore(store);
  return true;
}

export function claimAccessReferrals(limit = 100) {
  const store = readStore();
  const claimed = store.accessReferrals.splice(0, limit);
  if (claimed.length) writeStore(store);
  return claimed;
}

export function createPublishJob(ownerUserId: number, animeId: string, targetChatId: number) {
  const store = readStore();
  const existing = store.jobs.find((job) => job.ownerUserId === ownerUserId && job.animeId === animeId && job.targetChatId === targetChatId && (job.status === "pending" || job.status === "processing"));
  if (existing) return existing;
  const job: PublishJob = { id: randomUUID(), ownerUserId, animeId, targetChatId, status: "pending", createdAt: new Date().toISOString() };
  store.jobs.push(job);
  writeStore(store);
  return job;
}

export function getPublishJobsForUser(ownerUserId: number) {
  return readStore().jobs.filter((job) => job.ownerUserId === ownerUserId).sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 20);
}

export function claimPublishJobs(limit = 5) {
  const store = readStore();
  const staleBefore = Date.now() - 5 * 60 * 1000;
  const claimable = store.jobs.filter((job) => job.status === "pending" || (job.status === "processing" && Date.parse(job.claimedAt || "") < staleBefore)).slice(0, limit);
  const now = new Date().toISOString();
  for (const job of claimable) {
    job.status = "processing";
    job.claimedAt = now;
  }
  if (claimable.length) writeStore(store);
  return claimable;
}

export function finishPublishJob(id: string, error?: string) {
  const store = readStore();
  const job = store.jobs.find((entry) => entry.id === id);
  if (!job) return false;
  job.status = error ? "failed" : "done";
  job.error = error ? error.slice(0, 500) : undefined;
  job.finishedAt = new Date().toISOString();
  job.claimedAt = undefined;
  writeStore(store);
  return true;
}
