import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";

export type EpisodeItem = { id: number; number?: number | null; title: string; version: string; quality: string; durationSeconds?: number | null; sizeBytes?: number | null; updatedAt?: string; deepLink?: string | null };
export type SeasonItem = { number: number; versions: string[]; qualities: string[]; episodes: EpisodeItem[] };
export type AdminReport = { id: number; user_id: number; media_id?: number | null; title: string; description: string; created_at: string; resolved?: number };

export type CatalogItem = { id: string; title: string; subtitle?: string; kind: "Série" | "Film"; seasons: SeasonItem[]; episodes: number; episodeItems?: EpisodeItem[]; versions: string[]; qualities: string[]; poster?: string; posterFileId?: string; posterSource?: "telegram" | "manual" | "fallback"; synopsis?: string; updatedAt?: string };

type CatalogStore = { reports?: AdminReport[]; items?: CatalogItem[]; lastSyncedAt?: string | null; hiddenIds?: string[]; hiddenEpisodeIds?: Record<string, number[]>; titleOverrides?: Record<string, string>; posterOverrides?: Record<string, string> };
const demoCatalog: CatalogItem[] = [];
let syncedCatalog: CatalogItem[] = [];
let lastSyncedAt: string | null = null;
let syncedReports: AdminReport[] = [];
let hiddenIds = new Set<string>();
let hiddenEpisodeIds: Record<string, number[]> = {};
let titleOverrides: Record<string, string> = {};
let posterOverrides: Record<string, string> = {};
const catalogStorePath = () => process.env.CATALOG_STORE_PATH || "./data/catalog.json";
function qualityRank(value: string) { return ({ "480p": 1, "720p": 2, "1080p": 3 } as Record<string, number>)[value] ?? 9; }
function normaliseCatalogItem(item: CatalogItem): CatalogItem {
  const seasons = Array.isArray(item.seasons) ? item.seasons.map((season) => ({ ...season, number: Number(season.number), versions: Array.from(new Set(season.versions || [])), qualities: Array.from(new Set(season.qualities || [])).sort((a,b)=>qualityRank(a)-qualityRank(b)), episodes: Array.isArray(season.episodes) ? season.episodes : [] })).sort((a,b)=>a.number-b.number) : [];
  const episodeItems = Array.isArray(item.episodeItems) ? item.episodeItems : seasons.flatMap((season)=>season.episodes);
  const exclusions = new Set(hiddenEpisodeIds[item.id] || []);
  const visibleEpisodes = episodeItems.filter((episode) => !exclusions.has(episode.id));
  const visibleSeasons = seasons.map((season) => ({ ...season, episodes: season.episodes.filter((episode) => !exclusions.has(episode.id)) })).filter((season) => season.episodes.length > 0);
  return { ...item, title: titleOverrides[item.id] || item.title, poster: posterOverrides[item.id] || item.poster, posterSource: posterOverrides[item.id] ? "manual" : item.posterSource, seasons: visibleSeasons, episodeItems: visibleEpisodes, episodes: visibleEpisodes.length, versions: Array.from(new Set(visibleEpisodes.map((episode)=>episode.version))).filter(Boolean), qualities: Array.from(new Set(visibleEpisodes.map((episode)=>episode.quality).filter((quality)=>quality!=="unknown"))).sort((a,b)=>qualityRank(a)-qualityRank(b)) };
}
function persistCatalog() {
  try { mkdirSync(dirname(catalogStorePath()), { recursive: true }); writeFileSync(catalogStorePath(), JSON.stringify({ items: syncedCatalog, reports: syncedReports, lastSyncedAt, hiddenIds: [...hiddenIds], hiddenEpisodeIds, titleOverrides, posterOverrides }, null, 2)); }
  catch (error) { console.warn("Catalogue non persistant:", error instanceof Error ? error.message : error); }
}
function loadCatalog() {
  try { const stored = JSON.parse(readFileSync(catalogStorePath(), "utf8")) as CatalogStore; if (Array.isArray(stored.items)) syncedCatalog=stored.items; lastSyncedAt=stored.lastSyncedAt||null; syncedReports=Array.isArray(stored.reports)?stored.reports:[]; hiddenIds=new Set(stored.hiddenIds||[]); hiddenEpisodeIds=stored.hiddenEpisodeIds||{}; titleOverrides=stored.titleOverrides||{}; posterOverrides=stored.posterOverrides||{}; syncedCatalog=syncedCatalog.map(normaliseCatalogItem); }
  catch { /* Premier démarrage, le bot synchronisera le catalogue. */ }
}
loadCatalog();
function visibleItems() { return (syncedCatalog.length ? syncedCatalog : demoCatalog).filter(item=>!hiddenIds.has(item.id)); }
export function getCatalog() { return visibleItems().map(item=>({ ...item, poster:item.poster||(item.posterFileId?`/api/posters/${encodeURIComponent(item.id)}`:undefined), posterSource:item.posterSource||(item.posterFileId?"telegram":"fallback") })); }
export function replaceCatalog(items: CatalogItem[], reports: AdminReport[] = syncedReports) { syncedReports=Array.isArray(reports)?reports:syncedReports; syncedCatalog=items.filter(item=>item.id&&item.title&&["Série","Film"].includes(item.kind)).map(normaliseCatalogItem); lastSyncedAt=new Date().toISOString(); persistCatalog(); return visibleItems().length; }
export function getCatalogStatus() { const items=getCatalog(); return { catalogCount:items.length, episodeCount:items.reduce((total,item)=>total+item.episodes,0), lastSyncedAt, hasTelegramCatalog:syncedCatalog.length>0, reportCount:syncedReports.filter(report=>!report.resolved).length }; }
export function getAdminReports() { return syncedReports; }
export function removePoster(id:string) { const item=syncedCatalog.find(entry=>entry.id===id); if(!item)return false; item.poster="/fallback-poster.svg"; item.posterSource="fallback"; item.posterFileId=undefined; persistCatalog(); return true; }
export function updateCatalogEpisode(id:string,episodeId:number,title:string,deepLink?:string) { const item=syncedCatalog.find(entry=>entry.id===id); if(!item)return false; const ep=(item.episodeItems||[]).find(entry=>entry.id===episodeId); if(!ep)return false; if(title.trim())ep.title=title.trim().slice(0,180); if(deepLink!==undefined)ep.deepLink=deepLink.trim()||null; item.seasons=item.seasons.map(season=>({...season,episodes:season.episodes.map(entry=>entry.id===episodeId?ep:entry)})); persistCatalog(); return true; }
export function removeCatalogEpisode(id:string,episodeId:number) { return deleteCatalogEpisode(id,episodeId); }
export function removeCatalogItem(id:string) { return deleteCatalogItem(id); }
export function replacePoster(id:string,poster:string) { if(!syncedCatalog.some(entry=>entry.id===id))return false; posterOverrides[id]=poster; syncedCatalog=syncedCatalog.map(item=>item.id===id?{...item,poster,posterSource:"manual",posterFileId:undefined}:item); persistCatalog(); return true; }
export function renameCatalogItem(id:string,title:string) { const cleaned=title.trim().slice(0,120); if(!cleaned||!syncedCatalog.some(item=>item.id===id))return false; titleOverrides[id]=cleaned; syncedCatalog=syncedCatalog.map(item=>item.id===id?{...item,title:cleaned}:item); persistCatalog(); return true; }
export function deleteCatalogItem(id:string) { if(!syncedCatalog.some(item=>item.id===id))return false; hiddenIds.add(id); persistCatalog(); return true; }
export function deleteCatalogEpisode(id:string,episodeId:number) { const item=syncedCatalog.find(entry=>entry.id===id); if(!item||!(item.episodeItems||[]).some(episode=>episode.id===episodeId))return false; hiddenEpisodeIds[id]=[...new Set([...(hiddenEpisodeIds[id]||[]),episodeId])]; syncedCatalog=syncedCatalog.map(normaliseCatalogItem); persistCatalog(); return true; }
export function findCatalogItem(id:string) { return visibleItems().find(item=>item.id===id); }
