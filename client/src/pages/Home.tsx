import { useEffect, useMemo, useState } from "react";
import type { ReactNode } from "react";
import {
  Bell,
  Bookmark,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Copy,
  Film,
  Heart,
  Home as HomeIcon,
  Info,
  LayoutGrid,
  Play,
  Search,
  Share2,
  Send,
  RefreshCw,
  Server,
  Settings,
  Shield,
  SlidersHorizontal,
  Sparkles,
  UserRound,
} from "lucide-react";

declare global {
  interface TelegramUser {
    id: number;
    first_name: string;
    last_name?: string;
    username?: string;
    photo_url?: string;
  }
  interface Window {
    Telegram?: {
      WebApp?: {
        ready: () => void;
        expand: () => void;
        initData?: string;
        openTelegramLink?: (url: string) => void;
        initDataUnsafe?: { user?: TelegramUser; start_param?: string };
      };
    };
  }
}

type Episode = {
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

type Season = {
  number: number;
  versions: string[];
  qualities: string[];
  episodes: Episode[];
};

type Anime = {
  id: string;
  title: string;
  subtitle?: string;
  kind: "Série" | "Film";
  seasons: Season[];
  episodes: number;
  popularity?: number;
  episodeItems: Episode[];
  versions: string[];
  qualities: string[];
  synopsis?: string;
  poster?: string;
  posterSource?: "telegram" | "manual" | "fallback";
  progress?: number;
  badge?: string;
  accent: string;
};

type PublishChannel = {
  chatId: number;
  title: string;
  username?: string;
  connected: boolean;
  canPostMessages: boolean;
  canEditMessages: boolean;
  canDeleteMessages: boolean;
};

type Screen = "home" | "catalog" | "publish" | "favorites" | "anime" | "episode" | "profile" | "admin";

const FALLBACK_POSTER = "/fallback-poster.svg";
const ANIVORA_LOGO = "/assets/anivora-logo-512.png";
const QUALITY_ORDER = ["480p", "720p", "1080p"];

const previewCatalog: Anime[] = [
  "Re : Zero",
  "Jujutsu Kaisen",
  "A Silent Voice",
  "Demon Slayer",
  "Your Name",
  "Chainsaw Man",
].map((title, index) => ({
  id: title.toLowerCase().replace(/[^a-z0-9]+/g, "-"),
  title,
  subtitle: "Synchronisation Telegram en attente",
  kind: index === 2 || index === 4 ? "Film" : "Série",
  seasons: [],
  episodes: 0,
  episodeItems: [],
  versions: [],
  qualities: [],
  poster: FALLBACK_POSTER,
  posterSource: "fallback",
  accent: ["blue", "cyan", "sky", "indigo", "azure", "electric"][index],
}));

function normaliseAnime(item: Partial<Anime>, index: number): Anime {
  const seasons = Array.isArray(item.seasons)
    ? item.seasons.map((season) => ({
        number: Number(season.number),
        versions: Array.from(new Set(season.versions || [])),
        qualities: sortQualities(season.qualities || []),
        episodes: Array.isArray(season.episodes) ? season.episodes : [],
      }))
    : [];
  const episodeItems = Array.isArray(item.episodeItems) && item.episodeItems.length
    ? item.episodeItems
    : seasons.flatMap((season) => season.episodes);
  return {
    id: item.id || `anime-${index}`,
    title: item.title || "Animé sans titre",
    subtitle: item.synopsis || item.subtitle || "Synopsis indisponible",
    kind: item.kind === "Film" ? "Film" : "Série",
    seasons,
    episodes: episodeItems.length,
    popularity: Number(item.popularity) || 0,
    episodeItems,
    versions: Array.from(new Set(item.versions || episodeItems.map((episode) => episode.version))).filter(Boolean),
    qualities: sortQualities(item.qualities || episodeItems.map((episode) => episode.quality)),
    poster: item.poster || FALLBACK_POSTER,
    posterSource: item.posterSource || (item.poster ? "telegram" : "fallback"),
    progress: item.progress,
    badge: item.badge,
    accent: item.accent || "blue",
  };
}

function sortQualities(values: string[]) {
  return Array.from(new Set(values.filter((value) => value && value !== "unknown"))).sort((a, b) => QUALITY_ORDER.indexOf(a) - QUALITY_ORDER.indexOf(b));
}

function formatDuration(seconds?: number | null) {
  if (!seconds) return "Durée indisponible";
  const minutes = Math.floor(seconds / 60);
  const remaining = seconds % 60;
  return remaining >= 30 ? `${minutes} min ${remaining} s` : `${minutes} min`;
}

function formatSize(bytes?: number | null) {
  if (!bytes) return "Taille indisponible";
  const units = ["o", "Ko", "Mo", "Go"];
  let value = bytes;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit += 1;
  }
  return `${value.toFixed(unit ? 1 : 0)} ${units[unit]}`;
}

function telegramReady() {
  window.Telegram?.WebApp?.ready();
  window.Telegram?.WebApp?.expand();
}

export default function Home() {
  const [screen, setScreen] = useState<Screen>("home");
  const [catalog, setCatalog] = useState<Anime[]>(previewCatalog);
  const [selected, setSelected] = useState<Anime>(previewCatalog[0]);
  const [selectedEpisode, setSelectedEpisode] = useState<Episode | null>(null);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<"Tous" | "Série" | "Film">("Tous");
  const [quality, setQuality] = useState("Tous");
  const [version, setVersion] = useState("Tous");
  const [favoriteIds, setFavoriteIds] = useState<string[]>([]);
  const [followIds, setFollowIds] = useState<string[]>([]);
  const [showFilters, setShowFilters] = useState(false);
  const [telegramUser, setTelegramUser] = useState<TelegramUser | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);
  const [rotation, setRotation] = useState(0);

  useEffect(() => {
    telegramReady();
    setTelegramUser(window.Telegram?.WebApp?.initDataUnsafe?.user ?? null);
    const initData = window.Telegram?.WebApp?.initData;
    const startParam = window.Telegram?.WebApp?.initDataUnsafe?.start_param || "";
    if (initData) {
      fetch("/api/admin/status", { headers: { "x-telegram-init-data": initData } })
        .then((response) => response.ok ? response.json() : Promise.reject(new Error("not-admin")))
        .then((payload) => setIsAdmin(payload.isAdmin === true))
        .catch(() => setIsAdmin(false));
      if (/^iv_\d+_[a-zA-Z0-9_-]{1,32}$/.test(startParam)) {
        fetch("/api/publish/referrals", { method: "POST", headers: { "x-telegram-init-data": initData } }).catch(() => undefined);
      }
      if (/^ac_\d+_[a-zA-Z0-9_-]{1,32}$/.test(startParam)) {
        fetch("/api/access/referrals", { method: "POST", headers: { "x-telegram-init-data": initData } }).catch(() => undefined);
      }
    }
    let deepLinkHandled = false;
    const loadCatalog = () => fetch("/api/catalog")
      .then((response) => response.ok ? response.json() : Promise.reject(new Error("catalog")))
      .then((payload) => {
        if (!Array.isArray(payload.items) || payload.items.length === 0) return;
        const items: Anime[] = payload.items.map((item: Partial<Anime>, index: number) => normaliseAnime(item, index));
        setCatalog(items);
        if (!deepLinkHandled && startParam && !startParam.startsWith("iv_") && !startParam.startsWith("ac_")) {
          const target = items.find((item) => item.id === startParam);
          if (target) {
            setSelected(target);
            setScreen("anime");
          }
          deepLinkHandled = true;
        }
      })
      .catch(() => undefined);
    loadCatalog();
    const refreshTimer = window.setInterval(loadCatalog, 30000);
    const rotationTimer = window.setInterval(() => setRotation((value) => value + 1), 12000);
    return () => { window.clearInterval(refreshTimer); window.clearInterval(rotationTimer); };
  }, []);

  const filtered = useMemo(() => catalog.filter((anime) => {
    const haystack = `${anime.title} ${anime.subtitle || ""}`.toLowerCase();
    const matchesQuery = haystack.includes(query.toLowerCase());
    const matchesType = filter === "Tous" || anime.kind === filter;
    const matchesQuality = quality === "Tous" || anime.qualities.includes(quality);
    const matchesVersion = version === "Tous" || anime.versions.includes(version);
    return matchesQuery && matchesType && matchesQuality && matchesVersion;
  }), [catalog, query, filter, quality, version]);

  const openAnime = (anime: Anime) => {
    setSelected(anime);
    setSelectedEpisode(null);
    setScreen("anime");
  };
  const openEpisode = (episode: Episode) => {
    setSelectedEpisode(episode);
    setScreen("episode");
  };
  const goHome = () => {
    setScreen("home");
    setQuery("");
  };
  const openTelegram = (url?: string | null) => {
    if (!url) return;
    if (window.Telegram?.WebApp?.openTelegramLink) window.Telegram.WebApp.openTelegramLink(url);
    else window.location.href = url;
  };

  return (
    <div className="app-shell">
      <header className="topbar">
        <button className="brand" onClick={goHome} aria-label="Accueil ANIVORA">
          <img src={ANIVORA_LOGO} alt="" className="brand-logo" />
          <span>ANIVORA</span>
        </button>
        <div className="top-actions">
          <button className="icon-button" onClick={() => setScreen("profile")} aria-label="Profil"><UserRound size={19} /></button>
          <button className="icon-button" onClick={() => setScreen("catalog")} aria-label="Rechercher"><Search size={19} /></button>
        </div>
      </header>

      <main className="content-area">
        {screen === "home" && <HomeView items={catalog} rotation={rotation} onOpen={openAnime} onCatalog={() => setScreen("catalog")} />}
        {screen === "catalog" && <CatalogView query={query} setQuery={setQuery} filter={filter} setFilter={setFilter} quality={quality} setQuality={setQuality} version={version} setVersion={setVersion} showFilters={showFilters} setShowFilters={setShowFilters} items={filtered} onOpen={openAnime} />}
        {screen === "publish" && <PublishView items={catalog} onBack={goHome} onTelegram={openTelegram} />}
        {screen === "favorites" && <CollectionView title="Mes favoris" subtitle="Tes séries et films enregistrés." items={catalog.filter((item) => favoriteIds.includes(item.id))} onOpen={openAnime} empty="Ajoute un titre à tes favoris depuis sa fiche." />}
        {screen === "anime" && <AnimeView anime={selected} favorite={favoriteIds.includes(selected.id)} followed={followIds.includes(selected.id)} onFavorite={() => setFavoriteIds((ids) => ids.includes(selected.id) ? ids.filter((id) => id !== selected.id) : [...ids, selected.id])} onFollow={() => setFollowIds((ids) => ids.includes(selected.id) ? ids.filter((id) => id !== selected.id) : [...ids, selected.id])} onOpenEpisode={openEpisode} onBack={() => setScreen("catalog")} />}
        {screen === "episode" && selectedEpisode && <EpisodeView anime={selected} episode={selectedEpisode} onBack={() => setScreen("anime")} onTelegram={openTelegram} />}
        {screen === "profile" && <ProfileView user={telegramUser} followCount={followIds.length} favoriteCount={favoriteIds.length} isAdmin={isAdmin} onBack={goHome} onAdmin={() => isAdmin && setScreen("admin")} />}
        {screen === "admin" && isAdmin && <AdminView initData={window.Telegram?.WebApp?.initData} onBack={() => setScreen("profile")} items={catalog} onPosterReplace={(id, poster) => setCatalog((items) => items.map((item) => item.id === id ? { ...item, poster, posterSource: "manual" } : item))} />}
      </main>

      <nav className="bottom-nav" aria-label="Navigation principale">
        <NavButton icon={<HomeIcon size={19} />} label="Accueil" active={screen === "home"} onClick={goHome} />
        <NavButton icon={<LayoutGrid size={19} />} label="Catalogue" active={screen === "catalog" || screen === "anime" || screen === "episode"} onClick={() => setScreen("catalog")} />
        <NavButton icon={<Send size={19} />} label="Publier" active={screen === "publish"} onClick={() => setScreen("publish")} />
        <NavButton icon={<Heart size={19} />} label="Favoris" active={screen === "favorites"} onClick={() => setScreen("favorites")} />
        <NavButton icon={<UserRound size={19} />} label="Profil" active={screen === "profile" || screen === "admin"} onClick={() => setScreen("profile")} />
      </nav>
    </div>
  );
}

function NavButton({ icon, label, active, onClick }: { icon: ReactNode; label: string; active: boolean; onClick: () => void }) {
  return <button className={`nav-item ${active ? "active" : ""}`} onClick={onClick}>{icon}<span>{label}</span></button>;
}

function HomeView({ items, rotation, onOpen, onCatalog }: { items: Anime[]; rotation: number; onOpen: (anime: Anime) => void; onCatalog: () => void }) {
  const withEpisodes = items.filter((item) => item.episodes > 0);
  const rotating = items.length ? items.slice(rotation % items.length).concat(items.slice(0, rotation % items.length)).slice(0, 8) : items;
  const popular = [...items].sort((a, b) => (b.popularity || 0) - (a.popularity || 0) || b.episodes - a.episodes).slice(0, 8);
  return <>
    <section className="hero-card" style={{ backgroundImage: `linear-gradient(110deg, rgba(234,246,255,.98), rgba(234,246,255,.68)), url(${items[0]?.poster || FALLBACK_POSTER})` }}>
      <div className="hero-copy"><span className="eyebrow"><Sparkles size={14} /> Catalogue Telegram</span><h1>Ton prochain<br /><em>monde animé.</em></h1><p>Explore les contenus réellement synchronisés depuis ton canal Telegram.</p><button className="primary-button" onClick={onCatalog}><LayoutGrid size={17} /> Explorer le catalogue</button></div>
      <img src={ANIVORA_LOGO} alt="" className="hero-logo" />
    </section>
    <section className="section-block"><SectionHeading title="À découvrir" action="Tout voir" onClick={onCatalog} /><Rail items={rotating} onOpen={onOpen} /></section>
    <section className="section-block"><SectionHeading title="Les plus populaires" action="Explorer" onClick={onCatalog} /><Rail items={popular} onOpen={onOpen} popular /></section>
    <section className="section-block"><SectionHeading title="Séries" action="Explorer" onClick={onCatalog} /><Rail items={items.filter((item) => item.kind === "Série").slice(0, 8)} onOpen={onOpen} /></section>
    <section className="section-block"><SectionHeading title="Films" action="Explorer" onClick={onCatalog} /><Rail items={items.filter((item) => item.kind === "Film").slice(0, 8)} onOpen={onOpen} /></section>
    <section className="section-block"><SectionHeading title="Disponibles maintenant" action="Catalogue" onClick={onCatalog} /><Rail items={withEpisodes.slice(0, 8)} onOpen={onOpen} /></section>
  </>;
}

function SectionHeading({ title, action, onClick }: { title: string; action: string; onClick: () => void }) {
  return <div className="section-heading"><h2>{title}</h2><button onClick={onClick}>{action} <ChevronRight size={14} /></button></div>;
}

function Rail({ items, onOpen, popular = false }: { items: Anime[]; onOpen: (anime: Anime) => void; popular?: boolean }) {
  if (!items.length) return <div className="rail-empty">Aucun contenu synchronisé dans cette section.</div>;
  return <div className="poster-rail">{items.map((item) => <button className="poster-card" key={item.id} onClick={() => onOpen(item)}><Poster item={item} /><strong>{item.title}</strong><small>{popular ? `${item.popularity || 0} vue${item.popularity === 1 ? "" : "s"}` : `${item.kind} · ${item.episodes} épisode${item.episodes > 1 ? "s" : ""}`}</small></button>)}</div>;
}

function Poster({ item, catalog = false }: { item: Anime; catalog?: boolean }) {
  return <div className={catalog ? "catalog-poster" : "poster-image"} style={{ backgroundImage: `linear-gradient(135deg, rgba(8,121,245,.02), rgba(23,43,70,.13)), url(${item.poster || FALLBACK_POSTER})` }}>
    {item.badge && <span className="badge">{item.badge}</span>}
    {item.qualities.length > 0 && <span className="quality-pill">{item.qualities.at(-1)}</span>}
  </div>;
}

function CatalogView(props: { query: string; setQuery: (value: string) => void; filter: "Tous" | "Série" | "Film"; setFilter: (value: "Tous" | "Série" | "Film") => void; quality: string; setQuality: (value: string) => void; version: string; setVersion: (value: string) => void; showFilters: boolean; setShowFilters: (value: boolean) => void; items: Anime[]; onOpen: (anime: Anime) => void }) {
  return <section className="catalog-page"><div className="page-heading"><div><span className="eyebrow">Bibliothèque ANIVORA</span><h1>Explorer</h1></div><button className="filter-toggle" onClick={() => props.setShowFilters(!props.showFilters)}><SlidersHorizontal size={17} /> Filtres</button></div><div className="search-box"><Search size={18} /><input value={props.query} onChange={(event) => props.setQuery(event.target.value)} placeholder="Rechercher un animé ou un film" /><span className="search-hint">Titre</span></div><div className="filter-row">{["Tous", "Série", "Film"].map((item) => <button key={item} className={props.filter === item ? "selected" : ""} onClick={() => props.setFilter(item as "Tous" | "Série" | "Film")}>{item}</button>)}</div>{props.showFilters && <div className="advanced-filters"><label>Qualité<select value={props.quality} onChange={(event) => props.setQuality(event.target.value)}><option>Tous</option>{QUALITY_ORDER.map((item) => <option key={item}>{item}</option>)}</select></label><label>Version<select value={props.version} onChange={(event) => props.setVersion(event.target.value)}><option>Tous</option><option>VF</option><option>VOSTFR</option></select></label></div>}<div className="catalog-grid">{props.items.map((item) => <button className="catalog-card" key={item.id} onClick={() => props.onOpen(item)}><Poster item={item} catalog /><div className="catalog-meta"><strong>{item.title}</strong><span>{item.kind} · {item.seasons.length ? `${item.seasons.length} saison${item.seasons.length > 1 ? "s" : ""}` : "Données en attente"}</span><small>{item.episodes} épisode{item.episodes > 1 ? "s" : ""} disponible{item.episodes > 1 ? "s" : ""}</small></div></button>)}</div>{props.items.length === 0 && <div className="empty-state"><Search size={32} /><strong>Aucun titre trouvé</strong><span>Essaie un autre mot-clé ou retire un filtre.</span></div>}</section>;
}

function PublishView({ items, onBack, onTelegram }: { items: Anime[]; onBack: () => void; onTelegram: (url?: string | null) => void }) {
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState<Anime | null>(null);
  const [botUsername, setBotUsername] = useState("");
  const [channels, setChannels] = useState<PublishChannel[]>([]);
  const [channelsError, setChannelsError] = useState("");
  const [loadingChannels, setLoadingChannels] = useState(false);
  const [referralCount, setReferralCount] = useState(0);
  const [referralRequired, setReferralRequired] = useState(3);
  const [inviteUrl, setInviteUrl] = useState("");
  const [shareStatus, setShareStatus] = useState("");
  const [publishStatus, setPublishStatus] = useState("");
  const [publishJobStatus, setPublishJobStatus] = useState("");
  const [requestingPublish, setRequestingPublish] = useState(false);
  useEffect(() => {
    fetch("/api/publish/config")
      .then((response) => response.ok ? response.json() : Promise.reject(new Error("config")))
      .then((payload) => setBotUsername(typeof payload.botUsername === "string" ? payload.botUsername.replace(/^@/, "") : ""))
      .catch(() => setBotUsername(""));
  }, []);

  useEffect(() => {
    if (!selected) return;
    let active = true;
    const loadChannels = async () => {
      const initData = window.Telegram?.WebApp?.initData;
      if (!initData) {
        setChannelsError("Ouvre ANIVORA depuis Telegram pour afficher tes canaux connectés.");
        return;
      }
      try {
        const referralResponse = await fetch(`/api/publish/referrals?animeId=${encodeURIComponent(selected.id)}`, { headers: { "x-telegram-init-data": initData } });
        if (referralResponse.ok) {
          const referralPayload = await referralResponse.json();
          if (active) {
            setReferralCount(Number(referralPayload.count) || 0);
            setReferralRequired(Number(referralPayload.required) || 3);
            setInviteUrl(typeof referralPayload.inviteUrl === "string" ? referralPayload.inviteUrl : "");
          }
        }
      } catch {
        if (active) setShareStatus("Impossible de charger le lien d’invitation.");
      }
      setLoadingChannels(true);
      try {
        const response = await fetch("/api/publish/channels", { headers: { "x-telegram-init-data": initData } });
        if (!response.ok) throw new Error(response.status === 401 ? "Session Telegram expirée. Ferme puis rouvre la Mini App." : "Impossible de charger les canaux.");
        const payload = await response.json();
        if (active) {
          setChannels(Array.isArray(payload.channels) ? payload.channels : []);
          setChannelsError("");
        }
      } catch (error) {
        if (active) setChannelsError(error instanceof Error ? error.message : "Impossible de charger les canaux.");
      } finally {
        if (active) setLoadingChannels(false);
      }
      try {
        const response = await fetch("/api/publish/jobs", { headers: { "x-telegram-init-data": initData } });
        if (!response.ok) return;
        const payload = await response.json();
        const latest = (Array.isArray(payload.jobs) ? payload.jobs : []).find((job: { animeId: string }) => job.animeId === selected.id);
        if (active && latest) {
          const messages: Record<string, string> = { pending: "Demande en attente de traitement par le bot…", processing: "Publication en cours dans ton canal…", done: "Publication terminée dans ton canal.", failed: "La publication a échoué. Vérifie que le bot est toujours administrateur et réessaie." };
          setPublishJobStatus(messages[latest.status] || "");
        }
      } catch {
        // L’actualisation du statut ne doit pas interrompre l’affichage des canaux.
      }
    };
    const initData = window.Telegram?.WebApp?.initData;
    if (initData) {
      fetch("/api/publish/referrals", { method: "POST", headers: { "x-telegram-init-data": initData } }).finally(loadChannels);
    } else {
      loadChannels();
    }
    const timer = window.setInterval(loadChannels, 7000);
    return () => { active = false; window.clearInterval(timer); };
  }, [selected?.id]);

  const visible = items.filter((item) => item.title.toLowerCase().includes(query.toLowerCase()));
  const connectUrl = botUsername
    ? `https://t.me/${encodeURIComponent(botUsername)}?startchannel&admin=post_messages+edit_messages+delete_messages`
    : null;
  const copyInviteLink = async () => {
    if (!inviteUrl) return;
    try {
      await navigator.clipboard.writeText(inviteUrl);
      setShareStatus("Lien copié.");
    } catch {
      setShareStatus("La copie automatique a échoué. Utilise le bouton Partager.");
    }
  };
  const shareInviteLink = () => {
    if (!inviteUrl) return;
    const text = `Rejoins ANIVORA pour découvrir ${selected?.title || "cet animé"} !`;
    onTelegram(`https://t.me/share/url?url=${encodeURIComponent(inviteUrl)}&text=${encodeURIComponent(text)}`);
  };
  const requestPublish = async (channelId: number) => {
    const initData = window.Telegram?.WebApp?.initData;
    if (!initData || !selected) {
      setPublishStatus("Ouvre ANIVORA depuis Telegram pour demander une publication.");
      return;
    }
    setRequestingPublish(true);
    setPublishStatus("");
    try {
      const response = await fetch("/api/publish/request", { method: "POST", headers: { "content-type": "application/json", "x-telegram-init-data": initData }, body: JSON.stringify({ animeId: selected.id, channelId }) });
      const payload = await response.json();
      if (!response.ok) {
        setPublishStatus(payload.referralCount !== undefined ? `Il te faut encore ${Math.max(0, (payload.required || 3) - payload.referralCount)} invitation(s) unique(s) pour publier.` : payload.error || "La demande de publication a été refusée.");
        return;
      }
      setPublishJobStatus("Demande en attente de traitement par le bot…");
      setPublishStatus("Demande enregistrée. Le bot va publier le contenu dans ton canal.");
    } catch {
      setPublishStatus("Impossible d’envoyer la demande. Vérifie ta connexion et réessaie.");
    } finally {
      setRequestingPublish(false);
    }
  };

  if (selected) {
    return <section className="catalog-page"><button className="back-link" onClick={() => setSelected(null)}><ChevronLeft size={17} /> Liste des animés</button><div className="page-heading"><div><span className="eyebrow">Partage communautaire</span><h1>Publier</h1></div><Send className="section-icon" /></div><div className="publish-selected"><Poster item={selected} catalog /><div><span className="eyebrow">{selected.kind}</span><h2>{selected.title}</h2><p>{selected.subtitle || "Synopsis indisponible"}</p><span className="muted">{selected.episodes} épisode{selected.episodes > 1 ? "s" : ""} disponible{selected.episodes > 1 ? "s" : ""}</span></div></div><div className="publish-intro"><strong>Connecte ton canal Telegram</strong><p>Ajoute le bot comme administrateur et accorde-lui les droits de publier, modifier et supprimer des messages. Telegram te demandera de choisir le canal. La liste ci-dessous se met à jour lorsque le bot reçoit la confirmation de Telegram.</p></div><button className="primary-button wide-button" disabled={!connectUrl} onClick={() => onTelegram(connectUrl)}><Send size={17} /> Connecter un nouveau canal</button>{!connectUrl && <p className="publish-status">La configuration du bot est indisponible. Renseigne TELEGRAM_BOT_USERNAME dans les variables du service Mini App.</p>}<div className="connected-channels"><div className="section-heading"><h2>Mes canaux</h2><span className="muted">{loadingChannels ? "Actualisation…" : `${channels.length} connecté${channels.length === 1 ? "" : "s"}`}</span></div>{channelsError && <p className="publish-status">{channelsError}</p>}{!channelsError && channels.length === 0 && <p className="publish-status">Aucun canal détecté pour le moment. Après l’ajout du bot, reviens ici : les droits seront vérifiés automatiquement.</p>}{channels.map((channel) => { const ready = channel.connected && channel.canPostMessages && channel.canEditMessages && channel.canDeleteMessages; return <div className="connected-channel" key={channel.chatId}><div><strong>{channel.title}</strong>{channel.username && <small>@{channel.username}</small>}<small>{channel.canPostMessages ? "✓ Publier" : "✗ Publier"} · {channel.canEditMessages ? "✓ Modifier" : "✗ Modifier"} · {channel.canDeleteMessages ? "✓ Supprimer" : "✗ Supprimer"}</small></div><span className={ready ? "channel-ready" : "channel-needs-rights"}>{ready ? "Prêt" : "Droits à corriger"}</span>{ready && <button className="filter-toggle" disabled={requestingPublish || referralCount < referralRequired} onClick={() => requestPublish(channel.chatId)}>{requestingPublish ? "Envoi…" : "Publier dans ce canal"}</button>}</div>; })}</div><div className="invite-panel"><div><span className="eyebrow">Accès publication</span><strong>{referralCount} / {referralRequired} invitations</strong><p>Chaque personne compte une seule fois pour cet animé lorsqu’elle ouvre le bot via ton lien personnel.</p></div><div className="invite-actions"><button className="filter-toggle" disabled={!inviteUrl} onClick={copyInviteLink}><Copy size={15} /> Copier</button><button className="primary-button" disabled={!inviteUrl} onClick={shareInviteLink}><Share2 size={15} /> Partager</button></div>{shareStatus && <small className="admin-status">{shareStatus}</small>}</div>{publishStatus && <p className="publish-status">{publishStatus}</p>}{publishJobStatus && <p className="publish-status">{publishJobStatus}</p>}</section>;
  }

  return <section className="catalog-page"><button className="back-link" onClick={onBack}><ChevronLeft size={17} /> Accueil</button><div className="page-heading"><div><span className="eyebrow">Partage communautaire</span><h1>Publier</h1></div><Send className="section-icon" /></div><div className="publish-intro"><strong>Partage un anime disponible sur ANIVORA</strong><p>Choisis un titre dans le catalogue, puis ajoute le bot au canal où tu souhaites le partager.</p></div><div className="search-box"><Search size={18} /><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Rechercher un anime à publier" /><span className="search-hint">Titre</span></div><div className="catalog-grid">{visible.map((item) => <button className="catalog-card" key={item.id} onClick={() => setSelected(item)}><Poster item={item} catalog /><div className="catalog-meta"><strong>{item.title}</strong><span>{item.kind}</span><small>{item.episodes} épisode{item.episodes > 1 ? "s" : ""} disponible{item.episodes > 1 ? "s" : ""}</small></div></button>)}</div>{visible.length === 0 && <div className="empty-state"><Search size={32} /><strong>Aucun titre trouvé</strong><span>Le titre demandé n'est pas encore disponible dans le catalogue.</span></div>}</section>;
}

function CollectionView({ title, subtitle, items, onOpen, empty }: { title: string; subtitle: string; items: Anime[]; onOpen: (anime: Anime) => void; empty: string }) {
  return <section className="catalog-page"><div className="page-heading"><div><span className="eyebrow">Ta collection</span><h1>{title}</h1></div></div><p className="page-subtitle">{subtitle}</p><div className="catalog-grid">{items.map((item) => <button className="catalog-card" key={item.id} onClick={() => onOpen(item)}><Poster item={item} catalog /><div className="catalog-meta"><strong>{item.title}</strong><span>{item.kind} · {item.episodes} épisodes</span></div></button>)}</div>{items.length === 0 && <div className="empty-state"><Heart size={32} /><strong>Ta collection est vide</strong><span>{empty}</span></div>}</section>;
}

function AnimeView({ anime, favorite, followed, onFavorite, onFollow, onOpenEpisode, onBack }: { anime: Anime; favorite: boolean; followed: boolean; onFavorite: () => void; onFollow: () => void; onOpenEpisode: (episode: Episode) => void; onBack: () => void }) {
  const [seasonNumber, setSeasonNumber] = useState(anime.seasons[0]?.number ?? 0);
  const [selectedQuality, setSelectedQuality] = useState("Tous");
  const [selectedVersion, setSelectedVersion] = useState("Tous");
  const [page, setPage] = useState(0);
  const activeSeason = anime.seasons.find((season) => season.number === seasonNumber);
  const sourceEpisodes = activeSeason?.episodes || (anime.seasons.length ? [] : anime.episodeItems);
  const availableQualities = sortQualities(activeSeason?.qualities || sourceEpisodes.map((episode) => episode.quality));
  const availableVersions = Array.from(new Set(activeSeason?.versions || sourceEpisodes.map((episode) => episode.version))).filter(Boolean);

  useEffect(() => {
    const firstSeason = anime.seasons[0]?.number ?? 0;
    setSeasonNumber(firstSeason);
    setSelectedQuality("Tous");
    setSelectedVersion("Tous");
    setPage(0);
  }, [anime.id]);

  useEffect(() => {
    setSelectedQuality(availableQualities[0] || "Tous");
    setSelectedVersion(availableVersions.includes("VF") ? "VF" : (availableVersions[0] || "Tous"));
    setPage(0);
  }, [seasonNumber, anime.id]);

  const visibleEpisodes = sourceEpisodes.filter((episode) => (selectedQuality === "Tous" || episode.quality === selectedQuality) && (selectedVersion === "Tous" || episode.version === selectedVersion));
  const pageItems = visibleEpisodes.slice(page * 10, page * 10 + 10);
  const totalPages = Math.max(1, Math.ceil(visibleEpisodes.length / 10));

  return <section className="detail-page"><button className="back-link" onClick={onBack}><ChevronLeft size={17} /> Retour au catalogue</button><div className="detail-hero" style={{ backgroundImage: `linear-gradient(90deg, rgba(23,43,70,.04), rgba(23,43,70,.9)), url(${anime.poster || FALLBACK_POSTER})` }}><div><span className="badge">{anime.kind}</span><h1>{anime.title}</h1><p>{anime.subtitle}</p><div className="meta-line"><span>{anime.kind}</span><span>{anime.seasons.length ? `${anime.seasons.length} saison${anime.seasons.length > 1 ? "s" : ""}` : "Film"}</span><span>{anime.episodes} épisode{anime.episodes > 1 ? "s" : ""}</span></div><div className="detail-actions"><button className="primary-button" onClick={() => pageItems[0] && onOpenEpisode(pageItems[0])} disabled={!pageItems.length}><Play size={16} /> Ouvrir un épisode</button><button className={`round-action ${favorite ? "on" : ""}`} onClick={onFavorite} aria-label="Ajouter aux favoris"><Heart size={17} fill={favorite ? "currentColor" : "none"} /></button><button className={`round-action ${followed ? "on" : ""}`} onClick={onFollow} aria-label="Suivre cet animé"><Bell size={17} fill={followed ? "currentColor" : "none"} /></button></div></div></div><div className="detail-stats"><div><strong>{anime.episodes}</strong><span>Épisodes réels</span></div><div><strong>{anime.versions.length}</strong><span>Versions</span></div><div><strong>{anime.qualities.length}</strong><span>Qualités</span></div></div>{anime.seasons.length > 0 && <div className="season-selector"><div className="section-heading"><h2>Saisons</h2><span className="muted">Disponibles</span></div><div className="chip-row">{anime.seasons.map((season) => <button key={season.number} className={season.number === seasonNumber ? "chip selected" : "chip"} onClick={() => setSeasonNumber(season.number)}>Saison {season.number}</button>)}</div></div>}<div className="episode-section"><div className="section-heading"><div><h2>{anime.kind === "Film" ? "Film" : "Épisodes"}</h2><span className="muted">{anime.seasons.length ? `Saison ${seasonNumber}` : "Disponible"} · {visibleEpisodes.length} disponible{visibleEpisodes.length > 1 ? "s" : ""}</span></div></div><div className="episode-filters"><div><span className="filter-label">Qualité</span><div className="chip-row">{availableQualities.map((item) => <button key={item} className={selectedQuality === item ? "chip selected" : "chip"} onClick={() => { setSelectedQuality(item); setPage(0); }}>{item}</button>)}</div></div><div className="version-selector"><span className="filter-label">Version</span><div className="chip-row">{availableVersions.map((item) => <button key={item} className={selectedVersion === item ? "chip selected" : "chip"} onClick={() => { setSelectedVersion(item); setPage(0); }}>{item}</button>)}</div></div></div>{pageItems.length > 0 ? <div className="episode-list">{pageItems.map((episode) => <button key={episode.id} className="episode-row" onClick={() => onOpenEpisode(episode)}><span className="episode-number">{String(episode.number ?? "—").padStart(2, "0")}</span><span className="episode-info"><strong>{episode.title}</strong><small>{episode.version} · {episode.quality} · {formatDuration(episode.durationSeconds)} · {formatSize(episode.sizeBytes)}</small></span><ChevronRight size={17} /></button>)}</div> : <div className="empty-state compact"><Film size={28} /><strong>Aucun épisode pour ces filtres</strong><span>Choisis une autre qualité ou une autre version.</span></div>}{visibleEpisodes.length > 10 && <div className="pagination"><button disabled={page === 0} onClick={() => setPage(page - 1)}><ChevronLeft size={16} /> Précédent</button><span>Page {page + 1} / {totalPages}</span><button disabled={page >= totalPages - 1} onClick={() => setPage(page + 1)}>Suivant <ChevronRight size={16} /></button></div>}</div></section>;
}

function EpisodeView({ anime, episode, onBack, onTelegram }: { anime: Anime; episode: Episode; onBack: () => void; onTelegram: (url?: string | null) => void }) {
  return <section className="player-page"><button className="back-link" onClick={onBack}><ChevronLeft size={17} /> Fiche de l’animé</button><div className="video-frame"><div className="video-glow" /><Play size={46} /><span>Aperçu Telegram</span><strong>Aucun lecteur vidéo dans ANIVORA</strong><small>La vidéo sera envoyée dans Telegram.</small></div><div className="episode-heading"><div><span className="eyebrow">Épisode sélectionné</span><h1>{anime.title}</h1><p>Saison {anime.seasons.find((season) => season.episodes.some((item) => item.id === episode.id))?.number ?? "—"} · Épisode {episode.number ?? "—"}</p></div><span className="episode-quality">{episode.quality}</span></div><div className="episode-detail-grid"><div><span>Version</span><strong>{episode.version}</strong></div><div><span>Qualité</span><strong>{episode.quality}</strong></div><div><span>Durée</span><strong>{formatDuration(episode.durationSeconds)}</strong></div><div><span>Taille</span><strong>{formatSize(episode.sizeBytes)}</strong></div></div><button className="primary-button wide-button" disabled={!episode.deepLink} onClick={() => onTelegram(episode.deepLink)}><Send size={17} /> Télécharger et regarder</button><div className="player-note"><Info size={17} /><span>ANIVORA ouvre le Bot Telegram avec un lien unique. Le Bot vérifie l’épisode et envoie le média correspondant.</span></div></section>;
}

function ProfileView({ user, followCount, favoriteCount, isAdmin, onBack, onAdmin }: { user: TelegramUser | null; followCount: number; favoriteCount: number; isAdmin: boolean; onBack: () => void; onAdmin: () => void }) {
  const displayName = user ? [user.first_name, user.last_name].filter(Boolean).join(" ") : "Utilisateur Telegram";
  return <section className="profile-page"><button className="back-link" onClick={onBack}><ChevronLeft size={17} /> Accueil</button><div className="profile-card"><div className="avatar">{user?.photo_url ? <img src={user.photo_url} alt="" /> : displayName.slice(0, 2).toUpperCase()}</div><div><span className="eyebrow">Identité Telegram</span><h1>{displayName}</h1><p>{user?.username ? `@${user.username}` : "Profil fourni par Telegram."}</p></div></div><div className="profile-stats"><div><strong>{favoriteCount}</strong><span>Favoris</span></div><div><strong>{followCount}</strong><span>Suivis</span></div><div><strong>0</strong><span>Historique</span></div></div><div className="settings-list"><button><Bell size={18} /><span>Notifications</span><ChevronRight size={16} /></button><button><Bookmark size={18} /><span>Demandes d’animés</span><ChevronRight size={16} /></button><button><Shield size={18} /><span>Confidentialité Telegram</span><ChevronRight size={16} /></button>{isAdmin && <button onClick={onAdmin}><Settings size={18} /><span>Espace administration</span><ChevronRight size={16} /></button>}</div></section>;
}

function AdminView({ initData, onBack, items, onPosterReplace }: { initData?: string; onBack: () => void; items: Anime[]; onPosterReplace: (id: string, poster: string) => void }) {
  const [catalogues, setCatalogues] = useState(items);
  const [selectedId, setSelectedId] = useState(items[0]?.id || "");
  const [selectedEpisodeId, setSelectedEpisodeId] = useState<number | null>(null);
  const [poster, setPoster] = useState("");
  const [title, setTitle] = useState("");
  const [episodeTitle, setEpisodeTitle] = useState("");
  const [episodeLink, setEpisodeLink] = useState("");
  const [reports, setReports] = useState<Array<{ id: number; title: string; description: string; created_at: string }>>([]);
  const [status, setStatus] = useState("");
  const [adminStatus, setAdminStatus] = useState<{ catalogCount: number; episodeCount: number; reportCount?: number; lastSyncedAt: string | null; telegramConfigured: boolean; syncConfigured: boolean } | null>(null);
  const [loadingStatus, setLoadingStatus] = useState(false);
  const selected = catalogues.find((item) => item.id === selectedId) || catalogues[0];
  const selectedEpisode = selected?.episodeItems.find((episode) => episode.id === selectedEpisodeId);

  useEffect(() => {
    setCatalogues(items);
    if (!selectedId && items[0]) setSelectedId(items[0].id);
  }, [items]);

  const headers = { "Content-Type": "application/json", "x-telegram-init-data": initData || "" };
  const loadAdmin = async () => {
    if (!initData) return;
    setLoadingStatus(true);
    try {
      const [statusResponse, reportsResponse] = await Promise.all([
        fetch("/api/admin/status", { headers }),
        fetch("/api/admin/reports", { headers }),
      ]);
      if (!statusResponse.ok) throw new Error("status");
      setAdminStatus(await statusResponse.json());
      if (reportsResponse.ok) setReports((await reportsResponse.json()).reports || []);
    } catch { setStatus("Impossible de lire l’état administrateur"); }
    finally { setLoadingStatus(false); }
  };
  useEffect(() => { loadAdmin(); }, [initData]);

  const action = async (url: string, body: Record<string, unknown>, success: string) => {
    setStatus("Enregistrement…");
    try {
      const response = await fetch(url, { method: "POST", headers, body: JSON.stringify(body) });
      if (!response.ok) throw new Error("action");
      setStatus(success);
      await loadAdmin();
      return true;
    } catch { setStatus("Action administrateur refusée ou impossible"); return false; }
  };
  const rename = async () => {
    if (!selected || !title.trim()) return;
    if (await action("/api/catalog/admin/title", { id: selected.id, title }, "Catalogue renommé")) {
      setCatalogues((all) => all.map((item) => item.id === selected.id ? { ...item, title: title.trim() } : item));
      setTitle("");
    }
  };
  const deleteCatalogue = async () => {
    if (!selected || !window.confirm(`Supprimer le catalogue « ${selected.title} » et ses épisodes ?`)) return;
    if (await action("/api/catalog/admin/delete", { id: selected.id }, "Catalogue supprimé")) {
      setCatalogues((all) => all.filter((item) => item.id !== selected.id));
      setSelectedId(catalogues.find((item) => item.id !== selected.id)?.id || "");
    }
  };
  const savePoster = async () => {
    if (!selected || !poster.trim()) return;
    if (await action("/api/catalog/admin/poster", { id: selected.id, poster }, "Affiche enregistrée")) {
      onPosterReplace(selected.id, poster.trim());
      setCatalogues((all) => all.map((item) => item.id === selected.id ? { ...item, poster: poster.trim(), posterSource: "manual" } : item));
      setPoster("");
    }
  };
  const deletePoster = async () => {
    if (!selected || !window.confirm("Supprimer l’affiche de ce catalogue ?")) return;
    if (await action("/api/catalog/admin/poster/delete", { id: selected.id }, "Affiche supprimée")) {
      setCatalogues((all) => all.map((item) => item.id === selected.id ? { ...item, poster: FALLBACK_POSTER, posterSource: "fallback" } : item));
    }
  };
  const editEpisode = async () => {
    if (!selected || selectedEpisodeId === null) return;
    if (await action("/api/catalog/admin/episode/update", { id: selected.id, episodeId: selectedEpisodeId, title: episodeTitle, deepLink: episodeLink }, "Épisode modifié")) {
      setCatalogues((all) => all.map((item) => item.id === selected.id ? { ...item, episodeItems: item.episodeItems.map((episode) => episode.id === selectedEpisodeId ? { ...episode, title: episodeTitle || episode.title, deepLink: episodeLink || episode.deepLink } : episode) } : item));
    }
  };
  const deleteEpisode = async () => {
    if (!selected || selectedEpisodeId === null || !window.confirm("Supprimer cet épisode du catalogue ?")) return;
    if (await action("/api/catalog/admin/episode/delete", { id: selected.id, episodeId: selectedEpisodeId }, "Épisode supprimé")) {
      setCatalogues((all) => all.map((item) => item.id === selected.id ? { ...item, episodeItems: item.episodeItems.filter((episode) => episode.id !== selectedEpisodeId), episodes: Math.max(0, item.episodes - 1) } : item));
      setSelectedEpisodeId(null);
    }
  };

  return <section className="profile-page admin-page">
    <button className="back-link" onClick={onBack}><ChevronLeft size={17} /> Mon espace</button>
    <div className="page-heading"><div><span className="eyebrow">Accès réservé</span><h1>Administration</h1></div><Shield className="section-icon" /></div>
    <div className="admin-toolbar"><div><span className="eyebrow">Gestion complète</span><h2>Gérer les catalogues</h2></div><button className="filter-toggle" onClick={loadAdmin} disabled={loadingStatus}><RefreshCw size={16} className={loadingStatus ? "spin" : ""} /> Actualiser</button></div>
    <div className="admin-grid"><div><strong>{adminStatus?.catalogCount ?? catalogues.length}</strong><span>Catalogues</span></div><div><strong>{adminStatus?.episodeCount ?? catalogues.reduce((total, item) => total + item.episodes, 0)}</strong><span>Épisodes</span></div><div><strong>{adminStatus?.reportCount ?? reports.length}</strong><span>Signalements</span></div><div><strong>{catalogues.reduce((total, item) => total + (item.popularity || 0), 0)}</strong><span>Vues épisodes</span></div></div>
    <div className="admin-health-list"><div><Server size={17} /><span>Bot Telegram</span><strong className={adminStatus?.telegramConfigured ? "health-ok" : "health-error"}>{adminStatus?.telegramConfigured ? <><CheckCircle2 size={15} /> Configuré</> : "À configurer"}</strong></div><div><RefreshCw size={17} /><span>Synchronisation Mini App</span><strong className={adminStatus?.syncConfigured ? "health-ok" : "health-error"}>{adminStatus?.syncConfigured ? <><CheckCircle2 size={15} /> Active</> : "À configurer"}</strong></div></div>
    <div className="admin-catalog-grid">{catalogues.map((item) => <button className={`admin-catalog-card ${item.id === selectedId ? "selected" : ""}`} key={item.id} onClick={() => { setSelectedId(item.id); setSelectedEpisodeId(null); }}><Poster item={item} catalog /><span><strong>{item.title}</strong><small>{item.kind} · {item.episodes} épisode{item.episodes > 1 ? "s" : ""}</small></span></button>)}</div>
    {selected && <div className="admin-editor"><div className="admin-editor-heading"><div><span className="eyebrow">Catalogue sélectionné</span><h2>{selected.title}</h2></div><button className="danger-button" onClick={deleteCatalogue}>Supprimer le catalogue</button></div><div className="admin-poster-editor"><div className="admin-large-poster"><Poster item={selected} catalog /></div><div className="admin-editor-fields"><label>Modifier le titre<input value={title} onChange={(event) => setTitle(event.target.value)} placeholder={selected.title} /></label><button className="primary-button" disabled={!title.trim()} onClick={rename}>Enregistrer le titre</button><label>Remplacer l’affiche<input value={poster} onChange={(event) => setPoster(event.target.value)} placeholder="URL de la nouvelle affiche" /></label><div className="admin-action-row"><button className="primary-button" disabled={!poster.trim()} onClick={savePoster}>Remplacer</button><button className="danger-button" onClick={deletePoster}>Supprimer l’affiche</button></div></div></div><div className="admin-episodes"><div className="section-heading"><h2>Épisodes du catalogue</h2><span className="muted">Sélectionne un épisode pour le modifier ou le supprimer</span></div>{selected.episodeItems.length === 0 && <p className="publish-status">Aucun épisode dans ce catalogue.</p>}{selected.episodeItems.map((episode) => <button className={`admin-episode-row ${episode.id === selectedEpisodeId ? "selected" : ""}`} key={episode.id} onClick={() => { setSelectedEpisodeId(episode.id); setEpisodeTitle(episode.title); setEpisodeLink(episode.deepLink || ""); }}><span className="episode-number">{String(episode.number ?? "—").padStart(2, "0")}</span><span><strong>{episode.title}</strong><small>{episode.version} · {episode.quality} · {formatDuration(episode.durationSeconds)} · {formatSize(episode.sizeBytes)}</small></span><ChevronRight size={17} /></button>)}{selectedEpisode && <div className="admin-episode-editor"><h3>Épisode {selectedEpisode.number ?? "film"}</h3><label>Titre ou libellé<input value={episodeTitle} onChange={(event) => setEpisodeTitle(event.target.value)} /></label><label>Lien Telegram de remplacement<input value={episodeLink} onChange={(event) => setEpisodeLink(event.target.value)} placeholder="Lien deep link optionnel" /></label><div className="admin-action-row"><button className="primary-button" onClick={editEpisode}>Modifier l’épisode</button><button className="danger-button" onClick={deleteEpisode}>Supprimer l’épisode</button></div></div>}</div></div>}
    <div className="admin-reports"><div className="section-heading"><h2>Signalements reçus</h2><span className="muted">Messages envoyés par les utilisateurs</span></div>{reports.length === 0 ? <p className="publish-status">Aucun signalement en attente.</p> : reports.map((report) => <article className="admin-report" key={report.id}><strong>{report.title}</strong><small>{new Date(report.created_at).toLocaleString("fr-FR")}</small><p>{report.description}</p></article>)}</div>
    {status && <p className="admin-status">{status}</p>}
  </section>;
}
