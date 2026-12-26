import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";

export type EpisodeItem = {
  id: number;
  number?: number | null;
  title: string;
  version: string;
  quality: string;
  durationSeconds?: number | null;
  sizeBytes?: number | null;
  updatedAt?: string;
  deepLink?: string | null;
};

export type SeasonItem = {
  number: number;
  versions: string[];
  qualities: string[];
  episodes: EpisodeItem[];
};

export type CatalogItem = {
  id: string;
  title: string;
  subtitle?: string;
  kind: "Série" | "Film";
  seasons: SeasonItem[];
  episodes: number;
  episodeItems?: EpisodeItem[];
  versions: string[];
  qualities: string[];
  poster?: string;
  posterFileId?: string;
  posterSource?: "telegram" | "manual" | "fallback";
  synopsis?: string;
  updatedAt?: string;
};
export type AdminReport = { id: number; user_id: number; media_id?: number | null; title: string; description: string; created_at: string; resolved?: number };

const demoCatalog: CatalogItem[] = [
  { id: "rezero", title: "Re : Zero", subtitle: "Catalogue Telegram en attente de synchronisation", kind: "Série", seasons: [], episodes: 0, episodeItems: [], versions: [], qualities: [], poster: "/fallback-poster.svg", posterSource: "fallback" },
  { id: "jujutsu", title: "Jujutsu Kaisen", subtitle: "Catalogue Telegram en attente de synchronisation", kind: "Série", seasons: [], episodes: 0, episodeItems: [], versions: [], qualities: [], poster: "/fallback-poster.svg", posterSource: "fallback" },
  { id: "silent-voice", title: "A Silent Voice", subtitle: "Catalogue Telegram en attente de synchronisation", kind: "Film", seasons: [], episodes: 0, episodeItems: [], versions: [], qualities: [], poster: "/fallback-poster.svg", posterSource: "fallback" },
  { id: "demon-slayer", title: "Demon Slayer", subtitle: "Catalogue Telegram en attente de synchronisation", kind: "Série", seasons: [], episodes: 0, episodeItems: [], versions: [], qualities: [], poster: "/fallback-poster.svg", posterSource: "fallback" },
  { id: "your-name", title: "Your Name", subtitle: "Catalogue Telegram en attente de synchronisation", kind: "Film", seasons: [], episodes: 0, episodeItems: [], versions: [], qualities: [], poster: "/fallback-poster.svg", posterSource: "fallback" },
  { id: "chainsaw", title: "Chainsaw Man", subtitle: "Catalogue Telegram en attente de synchronisation", kind: "Série", seasons: [], episodes: 0, episodeItems: [], versions: [], qualities: [], poster: "/fallback-poster.svg", posterSource: "fallback" },
];

let syncedCatalog: CatalogItem[] = [];
let lastSyncedAt: string | null = null;
let syncedReports: AdminReport[] = [];
const catalogStorePath = process.env.CATALOG_STORE_PATH || "./data/catalog.json";

function qualityRank(value: string) {
  return { "480p": 1, "720p": 2, "1080p": 3 }[value] ?? 9;
}

function normaliseCatalogItem(item: CatalogItem): CatalogItem {
  const seasons = Array.isArray(item.seasons) ? item.seasons.map((season) => ({
    ...season,
    number: Number(season.number),
    versions: Array.from(new Set(season.versions || [])),
    qualities: Array.from(new Set(season.qualities || [])).sort((a, b) => qualityRank(a) - qualityRank(b)),
    episodes: Array.isArray(season.episodes) ? season.episodes : [],
  })).sort((a, b) => a.number - b.number) : [];
  const episodeItems = Array.isArray(item.episodeItems) ? item.episodeItems : seasons.flatMap((season) => season.episodes);
  const versions = Array.from(new Set(item.versions?.length ? item.versions : episodeItems.map((episode) => episode.version))).filter(Boolean);
  const qualities = Array.from(new Set(item.qualities?.length ? item.qualities : episodeItems.map((episode) => episode.quality).filter((quality) => quality !== "unknown"))).sort((a, b) => qualityRank(a) - qualityRank(b));
  return {
    ...item,
    seasons,
    episodeItems,
    episodes: episodeItems.length,
    versions,
    qualities,
  };
}

function persistCatalog() {
  try {
    mkdirSync(dirname(catalogStorePath), { recursive: true });
    writeFileSync(catalogStorePath, JSON.stringify({ items: syncedCatalog, reports: syncedReports, lastSyncedAt }, null, 2));
  } catch (error) {
    console.warn("Catalogue non persistant dans cet environnement:", error instanceof Error ? error.message : error);
  }
}

function loadCatalog() {
  try {
    const stored = JSON.parse(readFileSync(catalogStorePath, "utf8")) as { items?: CatalogItem[]; reports?: AdminReport[]; lastSyncedAt?: string | null };
    if (Array.isArray(stored.items) && stored.items.length > 0) syncedCatalog = stored.items.map(normaliseCatalogItem);
    lastSyncedAt = stored.lastSyncedAt || null;
    syncedReports = Array.isArray(stored.reports) ? stored.reports : [];
  } catch {
    // Première exécution ou environnement sans volume : le bot remplira le catalogue.
  }
}

loadCatalog();

export function getCatalog() {
  return (syncedCatalog.length ? syncedCatalog : demoCatalog).map((item) => ({
    ...item,
    poster: item.poster || (item.posterFileId ? `/api/posters/${encodeURIComponent(item.id)}` : undefined),
    posterSource: item.posterSource || (item.posterFileId ? "telegram" : "fallback"),
  }));
}

export function replaceCatalog(items: CatalogItem[], reports: AdminReport[] = syncedReports) {
  syncedCatalog = items
    .filter((item) => item.id && item.title && ["Série", "Film"].includes(item.kind))
    .map(normaliseCatalogItem);
  lastSyncedAt = new Date().toISOString();
  syncedReports = Array.isArray(reports) ? reports : [];
  persistCatalog();
  return syncedCatalog.length;
}

export function getCatalogStatus() {
  const items = getCatalog();
  return {
    catalogCount: items.length,
    episodeCount: items.reduce((total, item) => total + item.episodes, 0),
    lastSyncedAt,
    hasTelegramCatalog: syncedCatalog.length > 0,
    reportCount: syncedReports.filter((report) => !report.resolved).length,
  };
}

export function getAdminReports() { return syncedReports; }

export function replacePoster(id: string, poster: string) {
  const item = syncedCatalog.find((entry) => entry.id === id);
  if (!item) return false;
  item.poster = poster;
  item.posterSource = "manual";
  item.posterFileId = undefined;
  persistCatalog();
  return true;
}

export function removePoster(id: string) {
  const item = syncedCatalog.find((entry) => entry.id === id);
  if (!item) return false;
  item.poster = "/fallback-poster.svg";
  item.posterSource = "fallback";
  item.posterFileId = undefined;
  persistCatalog();
  return true;
}

export function updateCatalogEpisode(id: string, episodeId: number, title: string, deepLink?: string) {
  const item = syncedCatalog.find((entry) => entry.id === id);
  if (!item) return false;
  const episode = (item.episodeItems || []).find((entry) => entry.id === episodeId);
  if (!episode) return false;
  if (title.trim()) episode.title = title.trim().slice(0, 180);
  if (deepLink !== undefined) episode.deepLink = deepLink.trim() || null;
  item.seasons = item.seasons.map((season) => ({ ...season, episodes: season.episodes.map((entry) => entry.id === episodeId ? episode : entry) }));
  persistCatalog();
  return true;
}

export function renameCatalogItem(id: string, title: string) {
  const item = syncedCatalog.find((entry) => entry.id === id);
  const clean = title.trim().replace(/\s+/g, " ").slice(0, 180);
  if (!item || !clean) return false;
  item.title = clean;
  persistCatalog();
  return true;
}

export function removeCatalogItem(id: string) {
  const before = syncedCatalog.length;
  syncedCatalog = syncedCatalog.filter((entry) => entry.id !== id);
  if (syncedCatalog.length === before) return false;
  persistCatalog();
  return true;
}

export function removeCatalogEpisode(id: string, episodeId: number) {
  const item = syncedCatalog.find((entry) => entry.id === id);
  if (!item) return false;
  const before = item.episodeItems?.length || 0;
  item.episodeItems = (item.episodeItems || []).filter((episode) => episode.id !== episodeId);
  item.seasons = item.seasons.map((season) => ({ ...season, episodes: season.episodes.filter((episode) => episode.id !== episodeId) }));
  if ((item.episodeItems?.length || 0) === before) return false;
  const normalized = normaliseCatalogItem(item);
  Object.assign(item, normalized);
  persistCatalog();
  return true;
}

export function findCatalogItem(id: string) {
  return (syncedCatalog.length ? syncedCatalog : demoCatalog).find((item) => item.id === id);
}
