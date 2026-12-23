import React, { createContext, useContext, useEffect, useMemo, useRef, useState } from 'react';
import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  where,
} from 'firebase/firestore';
import { db, isFirebaseConfigured } from '../lib/firebase';
import { CACHE_TTL_5_MIN } from '../lib/firestoreCache';
import {
  ARENA_ARTWORK,
  HERO_BANNER_IMAGE,
  MAP_VISUALS,
} from '../lib/scoring';
export {
  matchesCustomOrStandardMode,
  resolveBannerLink,
  resolveModeRouteParam,
} from '../lib/playerConfigHelpers';
import { useAuth } from './useAuth';
import type {
  PlayerBannerDoc,
  PlayerCustomization,
  PlayerModeDoc,
  SupportSettings,
} from '../types/models';

export interface ResolvedPlayerCustomization {
  appName: string;
  appTagline: string;
  logoUrl: string;
  announcementEnabled: boolean;
  announcementText: string;
  announcementLink: string;
  divisionsTitle: string;
  paidCardTitle: string;
  paidCardImageUrl: string;
  freeCardTitle: string;
  freeCardImageUrl: string;
  popularModesTitle: string;
  allMatchesFolderTitle: string;
  allMatchesFolderImageUrl: string;
  topPlayersTitle: string;
  mapPosters: Record<string, string>;
}

export const DEFAULT_PLAYER_CUSTOMIZATION: ResolvedPlayerCustomization = {
  appName: 'MATRIX ARENA',
  appTagline: 'FREE FIRE ESPORTS',
  logoUrl: '/matrix-logo-hero.png',
  announcementEnabled: false,
  announcementText: '',
  announcementLink: '/browse/all',
  divisionsTitle: 'TOURNAMENT DIVISIONS',
  paidCardTitle: 'PAID MATCHES',
  paidCardImageUrl: ARENA_ARTWORK.paidCard,
  freeCardTitle: 'FREE MATCHES',
  freeCardImageUrl: ARENA_ARTWORK.freeCard,
  popularModesTitle: 'POPULAR MODES',
  allMatchesFolderTitle: 'ALL MATCHES',
  allMatchesFolderImageUrl: ARENA_ARTWORK.promoBanner,
  topPlayersTitle: 'TOP PLAYERS',
  mapPosters: {},
};

export const DEFAULT_BANNER_TEMPLATES: Omit<PlayerBannerDoc, 'updatedAt'>[] = [
  {
    id: 'default_paid_arena',
    kicker: 'COMPETITIVE CUSTOM LOBBIES',
    title: 'PLAY & WIN PRIZES',
    subtitle: 'Daily Free Fire Custom Rooms',
    ctaLabel: 'Enter Paid Arena',
    link: '/browse/paid',
    imageUrl: ARENA_ARTWORK.promoBanner,
    order: 0,
    active: true,
  },
  {
    id: 'default_wallet',
    kicker: 'WALLET & UPI PAYOUTS',
    title: 'INSTANT WALLET',
    subtitle: 'Deposit via UPI · Withdraw Winnings Anytime',
    ctaLabel: 'Open Wallet',
    link: '/wallet',
    imageUrl: HERO_BANNER_IMAGE,
    order: 1,
    active: true,
  },
  {
    id: 'default_rankings',
    kicker: 'SEASON STANDINGS',
    title: 'TOP RANKINGS',
    subtitle: 'Verified Match Points Leaderboard',
    ctaLabel: 'View Ranks',
    link: '/leaderboard',
    imageUrl: MAP_VISUALS.Kalahari.imageUrl || HERO_BANNER_IMAGE,
    order: 2,
    active: true,
  },
];

export const DEFAULT_MODE_TEMPLATES: Omit<PlayerModeDoc, 'updatedAt'>[] = [
  {
    id: 'mode_br_solo',
    key: 'BR_SOLO',
    label: 'BR Solo',
    filterTag: '',
    imageUrl: MAP_VISUALS.Bermuda.imageUrl || HERO_BANNER_IMAGE,
    showInLobby: true,
    showInBrowse: true,
    order: 0,
    active: true,
  },
  {
    id: 'mode_br_duo',
    key: 'BR_DUO',
    label: 'BR Duo',
    filterTag: '',
    imageUrl: MAP_VISUALS.Kalahari.imageUrl || HERO_BANNER_IMAGE,
    showInLobby: true,
    showInBrowse: true,
    order: 1,
    active: true,
  },
  {
    id: 'mode_br_squad',
    key: 'BR_SQUAD',
    label: 'BR Squad',
    filterTag: '',
    imageUrl: MAP_VISUALS.Purgatory.imageUrl || HERO_BANNER_IMAGE,
    showInLobby: true,
    showInBrowse: true,
    order: 2,
    active: true,
  },
  {
    id: 'mode_clash_squad',
    key: 'CLASH_SQUAD',
    label: 'Clash Squad',
    filterTag: '',
    imageUrl: ARENA_ARTWORK.clashMode,
    showInLobby: true,
    showInBrowse: false,
    order: 3,
    active: true,
  },
  {
    id: 'mode_lone_wolf',
    key: 'LONE_WOLF',
    label: 'Lone Wolf',
    filterTag: '',
    imageUrl: MAP_VISUALS['Iron Cage'].imageUrl || ARENA_ARTWORK.clashMode,
    showInLobby: true,
    showInBrowse: false,
    order: 4,
    active: true,
  },
  {
    id: 'mode_cs_1v1',
    key: 'CS_1V1',
    label: 'CS 1V1',
    filterTag: '',
    imageUrl: ARENA_ARTWORK.clashMode,
    showInLobby: false,
    showInBrowse: true,
    order: 5,
    active: true,
  },
  {
    id: 'mode_cs_2v2',
    key: 'CS_2V2',
    label: 'CS 2V2',
    filterTag: '',
    imageUrl: ARENA_ARTWORK.paidCard,
    showInLobby: false,
    showInBrowse: true,
    order: 6,
    active: true,
  },
  {
    id: 'mode_cs_squad',
    key: 'CS_SQUAD',
    label: 'CS SQUAD',
    filterTag: '',
    imageUrl: HERO_BANNER_IMAGE,
    showInLobby: false,
    showInBrowse: true,
    order: 7,
    active: true,
  },
  {
    id: 'mode_lw_1v1',
    key: 'LONE_WOLF_1V1',
    label: 'LW 1V1',
    filterTag: '',
    imageUrl: MAP_VISUALS['Iron Cage'].imageUrl || ARENA_ARTWORK.clashMode,
    showInLobby: false,
    showInBrowse: true,
    order: 8,
    active: true,
  },
  {
    id: 'mode_lw_2v2',
    key: 'LONE_WOLF_2V2',
    label: 'LW 2V2',
    filterTag: '',
    imageUrl: ARENA_ARTWORK.freeCard,
    showInLobby: false,
    showInBrowse: true,
    order: 9,
    active: true,
  },
];

export interface ResolvedSupportSettings {
  telegramId: string;
  whatsappNumber: string;
  supportNote: string;
  youtubeUrl: string;
  instagramUrl: string;
  telegramChannelUrl: string;
  whatsappChannelUrl: string;
  communityTitle: string;
  communitySubtitle: string;
}

interface PlayerConfigContextValue {
  customization: ResolvedPlayerCustomization;
  support: ResolvedSupportSettings;
  hasCustomBanners: boolean;
  banners: PlayerBannerDoc[];
  hasCustomModes: boolean;
  modes: PlayerModeDoc[];
  loading: boolean;
  getMapPosterUrl: (mapName: string) => string | null;
}

const PlayerConfigContext = createContext<PlayerConfigContextValue | null>(null);

const PLAYER_CONFIG_CACHE_KEY = 'matrix_arena_player_config_cache_v1';
const PLAYER_CONFIG_IDB_NAME = 'matrix_arena_player_config_idb';
const PLAYER_CONFIG_IDB_STORE = 'config';
const PLAYER_CONFIG_IDB_KEY = 'latest';

interface CachedPlayerConfig {
  custom: PlayerCustomization | null;
  support?: SupportSettings | null;
  banners: PlayerBannerDoc[];
  modes: PlayerModeDoc[];
  customKnown?: boolean;
  bannersKnown?: boolean;
  modesKnown?: boolean;
  savedAt: number;
}

function emptyConfigCache(): CachedPlayerConfig {
  return {
    custom: null,
    banners: [],
    modes: [],
    customKnown: false,
    bannersKnown: false,
    modesKnown: false,
    savedAt: 0,
  };
}

function sanitizeConfigCache(
  input: Partial<CachedPlayerConfig> | null | undefined,
): CachedPlayerConfig {
  if (!input || typeof input !== 'object') return emptyConfigCache();
  const custom = input.custom && typeof input.custom === 'object' ? input.custom : null;
  const support = input.support && typeof input.support === 'object' ? input.support : null;
  const banners = Array.isArray(input.banners) ? input.banners : [];
  const modes = Array.isArray(input.modes) ? input.modes : [];
  return {
    custom,
    support,
    banners,
    modes,
    customKnown: input.customKnown === true || Boolean(custom),
    bannersKnown: input.bannersKnown === true || banners.length > 0,
    modesKnown: input.modesKnown === true || modes.length > 0,
    savedAt: typeof input.savedAt === 'number' ? input.savedAt : 0,
  };
}

function readPlayerConfigCache(): CachedPlayerConfig {
  if (typeof window === 'undefined') {
    return emptyConfigCache();
  }
  try {
    const raw = window.localStorage.getItem(PLAYER_CONFIG_CACHE_KEY);
    if (!raw) return emptyConfigCache();
    return sanitizeConfigCache(JSON.parse(raw) as Partial<CachedPlayerConfig>);
  } catch {
    return emptyConfigCache();
  }
}

function openConfigIdb(): Promise<IDBDatabase | null> {
  if (typeof window === 'undefined' || !('indexedDB' in window)) {
    return Promise.resolve(null);
  }
  return new Promise((resolve) => {
    try {
      const req = window.indexedDB.open(PLAYER_CONFIG_IDB_NAME, 1);
      req.onupgradeneeded = () => {
        const database = req.result;
        if (!database.objectStoreNames.contains(PLAYER_CONFIG_IDB_STORE)) {
          database.createObjectStore(PLAYER_CONFIG_IDB_STORE);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function readPlayerConfigIdb(): Promise<CachedPlayerConfig | null> {
  const database = await openConfigIdb();
  if (!database) return null;
  return new Promise((resolve) => {
    try {
      const tx = database.transaction(PLAYER_CONFIG_IDB_STORE, 'readonly');
      const store = tx.objectStore(PLAYER_CONFIG_IDB_STORE);
      const req = store.get(PLAYER_CONFIG_IDB_KEY);
      req.onsuccess = () => {
        database.close();
        if (!req.result) {
          resolve(null);
          return;
        }
        resolve(sanitizeConfigCache(req.result as Partial<CachedPlayerConfig>));
      };
      req.onerror = () => {
        database.close();
        resolve(null);
      };
    } catch {
      database.close();
      resolve(null);
    }
  });
}

async function writePlayerConfigIdb(payload: CachedPlayerConfig): Promise<void> {
  const database = await openConfigIdb();
  if (!database) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = database.transaction(PLAYER_CONFIG_IDB_STORE, 'readwrite');
      const store = tx.objectStore(PLAYER_CONFIG_IDB_STORE);
      store.put(payload, PLAYER_CONFIG_IDB_KEY);
      tx.oncomplete = () => {
        database.close();
        resolve();
      };
      tx.onerror = () => {
        database.close();
        resolve();
      };
    } catch {
      database.close();
      resolve();
    }
  });
}

function writePlayerConfigCache(next: Omit<CachedPlayerConfig, 'savedAt'>): void {
  if (typeof window === 'undefined') return;
  const payload: CachedPlayerConfig = {
    custom: next.custom ? { ...next.custom, updatedAt: null } : null,
    support: next.support ? { ...next.support, updatedAt: null } : null,
    banners: next.banners.map((b) => ({ ...b, updatedAt: null })),
    modes: next.modes.map((m) => ({ ...m, updatedAt: null })),
    customKnown: next.customKnown,
    bannersKnown: next.bannersKnown,
    modesKnown: next.modesKnown,
    savedAt: Date.now(),
  };

  void writePlayerConfigIdb(payload);

  try {
    window.localStorage.setItem(PLAYER_CONFIG_CACHE_KEY, JSON.stringify(payload));
  } catch {
    // Fallback when large base64 images exceed localStorage 5MB quota:
    // keep custom branding/posters if possible (IndexedDB holds the full payload),
    // and mark dropped banners/modes as unknown in localStorage so IDB still hydrates them.
    try {
      window.localStorage.setItem(
        PLAYER_CONFIG_CACHE_KEY,
        JSON.stringify({
          custom: payload.custom,
          support: payload.support,
          banners: payload.banners.length === 0 ? [] : [],
          modes: payload.modes.length === 0 ? [] : [],
          customKnown: payload.customKnown,
          bannersKnown: payload.banners.length === 0 ? payload.bannersKnown : false,
          modesKnown: payload.modes.length === 0 ? payload.modesKnown : false,
          savedAt: payload.savedAt,
        }),
      );
    } catch {
      // Ignore storage quota errors; IndexedDB retains the full cache
    }
  }
}

export function PlayerConfigProvider({ children }: { children: React.ReactNode }) {
  const { isAdmin } = useAuth();
  const [initialCache] = useState<CachedPlayerConfig>(() => readPlayerConfigCache());
  const hasWarmCustom = Boolean(initialCache.customKnown || initialCache.custom);
  const hasWarmBanners = Boolean(initialCache.bannersKnown || initialCache.banners.length > 0);
  const hasWarmModes = Boolean(initialCache.modesKnown || initialCache.modes.length > 0);

  const [rawCustom, setRawCustom] = useState<PlayerCustomization | null>(initialCache.custom);
  const [rawSupport, setRawSupport] = useState<SupportSettings | null>(initialCache.support ?? null);
  const [rawBanners, setRawBanners] = useState<PlayerBannerDoc[]>(initialCache.banners);
  const [rawModes, setRawModes] = useState<PlayerModeDoc[]>(initialCache.modes);

  const [customReady, setCustomReady] = useState(!isFirebaseConfigured || hasWarmCustom);
  const [bannersReady, setBannersReady] = useState(!isFirebaseConfigured || hasWarmBanners);
  const [modesReady, setModesReady] = useState(!isFirebaseConfigured || hasWarmModes);

  const [customSynced, setCustomSynced] = useState(false);
  const [supportSynced, setSupportSynced] = useState(false);
  const [bannersSynced, setBannersSynced] = useState(false);
  const [modesSynced, setModesSynced] = useState(false);

  const customSyncedRef = useRef(false);
  const supportSyncedRef = useRef(false);
  const bannersSyncedRef = useRef(false);
  const modesSyncedRef = useRef(false);

  // Never keep users waiting on loading skeletons beyond 900ms on slow mobile networks
  useEffect(() => {
    if (customReady && bannersReady && modesReady) return;
    const timer = window.setTimeout(() => {
      setCustomReady(true);
      setBannersReady(true);
      setModesReady(true);
    }, 900);
    return () => window.clearTimeout(timer);
  }, [customReady, bannersReady, modesReady]);

  // Hydrate once on mount from IndexedDB when localStorage was cleared or hit quota with large base64 images
  useEffect(() => {
    let cancelled = false;
    void readPlayerConfigIdb().then((idbCache) => {
      if (cancelled || !idbCache) return;
      if (idbCache.support && !supportSyncedRef.current) {
        setRawSupport((prev) => prev ?? idbCache.support ?? null);
      }
      if ((idbCache.custom || idbCache.customKnown) && !customSyncedRef.current) {
        if (idbCache.custom) {
          setRawCustom((prev) => prev ?? idbCache.custom);
        }
        setCustomReady(true);
      }
      if ((idbCache.banners.length > 0 || idbCache.bannersKnown) && !bannersSyncedRef.current) {
        if (idbCache.banners.length > 0) {
          setRawBanners((prev) => (prev.length > 0 ? prev : idbCache.banners));
        }
        setBannersReady(true);
      }
      if ((idbCache.modes.length > 0 || idbCache.modesKnown) && !modesSyncedRef.current) {
        if (idbCache.modes.length > 0) {
          setRawModes((prev) => (prev.length > 0 ? prev : idbCache.modes));
        }
        setModesReady(true);
      }
    });
    return () => {
      cancelled = true;
    };
  }, []);

  // Persist live server-synced Admin config to IndexedDB & localStorage so future reloads never flash defaults
  useEffect(() => {
    if (!customSynced && !supportSynced && !bannersSynced && !modesSynced) return;
    writePlayerConfigCache({
      custom: rawCustom,
      support: rawSupport,
      banners: rawBanners,
      modes: rawModes,
      customKnown: customSynced || hasWarmCustom,
      bannersKnown: bannersSynced || hasWarmBanners,
      modesKnown: modesSynced || hasWarmModes,
    });
  }, [
    rawCustom,
    rawSupport,
    rawBanners,
    rawModes,
    customSynced,
    supportSynced,
    bannersSynced,
    modesSynced,
    hasWarmCustom,
    hasWarmBanners,
    hasWarmModes,
  ]);

  // One-time / 5-minute TTL cached fetch for config, support, banners & modes (zero permanent onSnapshot listeners)
  useEffect(() => {
    if (!db || !isFirebaseConfigured) {
      setCustomReady(true);
      setBannersReady(true);
      setModesReady(true);
      return;
    }

    let cancelled = false;
    const firestore = db;

    const syncIfStale = async () => {
      let cached = readPlayerConfigCache();
      if (!cached.customKnown || !cached.bannersKnown || !cached.modesKnown || !cached.savedAt) {
        const idbCache = await readPlayerConfigIdb();
        if (cancelled) return;
        if (idbCache) {
          cached = idbCache;
        }
      }

      const ageMs = cached.savedAt > 0 ? Date.now() - cached.savedAt : Number.POSITIVE_INFINITY;
      const isFresh =
        ageMs < CACHE_TTL_5_MIN &&
        Boolean(cached.customKnown) &&
        Boolean(cached.bannersKnown) &&
        Boolean(cached.modesKnown);

      if (isFresh && !isAdmin) {
        setCustomReady(true);
        setBannersReady(true);
        setModesReady(true);
        return;
      }

      const bannersQuery = isAdmin
        ? query(collection(firestore, 'player_banners'), limit(30))
        : query(collection(firestore, 'player_banners'), where('active', '==', true), limit(30));

      const modesQuery = isAdmin
        ? query(collection(firestore, 'player_modes'), limit(40))
        : query(collection(firestore, 'player_modes'), where('active', '==', true), limit(40));

      await Promise.all([
        getDoc(doc(firestore, 'app_config', 'player_customization'))
          .then((snap) => {
            if (cancelled) return;
            setRawCustom(snap.exists() ? (snap.data() as PlayerCustomization) : null);
            customSyncedRef.current = true;
            setCustomSynced(true);
            setCustomReady(true);
          })
          .catch(() => {
            if (!cancelled) setCustomReady(true);
          }),

        getDoc(doc(firestore, 'app_config', 'support_settings'))
          .then((snap) => {
            if (cancelled) return;
            setRawSupport(snap.exists() ? (snap.data() as SupportSettings) : null);
            supportSyncedRef.current = true;
            setSupportSynced(true);
          })
          .catch(() => {}),

        getDocs(bannersQuery)
          .then((snap) => {
            if (cancelled) return;
            const list: PlayerBannerDoc[] = snap.docs
              .map((d) => ({
                id: d.id,
                ...(d.data() as Omit<PlayerBannerDoc, 'id'>),
              }))
              .sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
            setRawBanners(list);
            bannersSyncedRef.current = true;
            setBannersSynced(true);
            setBannersReady(true);
          })
          .catch(() => {
            if (!cancelled) setBannersReady(true);
          }),

        getDocs(modesQuery)
          .then((snap) => {
            if (cancelled) return;
            const list: PlayerModeDoc[] = snap.docs
              .map((d) => ({
                id: d.id,
                ...(d.data() as Omit<PlayerModeDoc, 'id'>),
              }))
              .sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
            setRawModes(list);
            modesSyncedRef.current = true;
            setModesSynced(true);
            setModesReady(true);
          })
          .catch(() => {
            if (!cancelled) setModesReady(true);
          }),
      ]);
    };

    void syncIfStale();

    return () => {
      cancelled = true;
    };
  }, [isAdmin]);

  const loading = isFirebaseConfigured && (!customReady || !bannersReady || !modesReady);

  const customization = useMemo<ResolvedPlayerCustomization>(() => {
    const pick = (val: string | undefined, fallback: string) =>
      typeof val === 'string' && val.trim() ? val.trim() : fallback;

    const rawLogo = pick(rawCustom?.logoUrl, DEFAULT_PLAYER_CUSTOMIZATION.logoUrl);
    return {
      appName: pick(rawCustom?.appName, DEFAULT_PLAYER_CUSTOMIZATION.appName),
      appTagline: pick(rawCustom?.appTagline, DEFAULT_PLAYER_CUSTOMIZATION.appTagline),
      logoUrl: rawLogo === '/matrix-logo.png' ? '/matrix-logo-hero.png' : rawLogo,
      announcementEnabled: Boolean(rawCustom?.announcementEnabled),
      announcementText: rawCustom?.announcementText?.trim() || '',
      announcementLink: pick(
        rawCustom?.announcementLink,
        DEFAULT_PLAYER_CUSTOMIZATION.announcementLink,
      ),
      divisionsTitle: pick(rawCustom?.divisionsTitle, DEFAULT_PLAYER_CUSTOMIZATION.divisionsTitle),
      paidCardTitle: pick(rawCustom?.paidCardTitle, DEFAULT_PLAYER_CUSTOMIZATION.paidCardTitle),
      paidCardImageUrl: pick(
        rawCustom?.paidCardImageUrl,
        DEFAULT_PLAYER_CUSTOMIZATION.paidCardImageUrl,
      ),
      freeCardTitle: pick(rawCustom?.freeCardTitle, DEFAULT_PLAYER_CUSTOMIZATION.freeCardTitle),
      freeCardImageUrl: pick(
        rawCustom?.freeCardImageUrl,
        DEFAULT_PLAYER_CUSTOMIZATION.freeCardImageUrl,
      ),
      popularModesTitle: pick(
        rawCustom?.popularModesTitle,
        DEFAULT_PLAYER_CUSTOMIZATION.popularModesTitle,
      ),
      allMatchesFolderTitle: pick(
        rawCustom?.allMatchesFolderTitle,
        DEFAULT_PLAYER_CUSTOMIZATION.allMatchesFolderTitle,
      ),
      allMatchesFolderImageUrl: pick(
        rawCustom?.allMatchesFolderImageUrl,
        DEFAULT_PLAYER_CUSTOMIZATION.allMatchesFolderImageUrl,
      ),
      topPlayersTitle: pick(rawCustom?.topPlayersTitle, DEFAULT_PLAYER_CUSTOMIZATION.topPlayersTitle),
      mapPosters:
        rawCustom?.mapPosters && typeof rawCustom.mapPosters === 'object'
          ? rawCustom.mapPosters
          : {},
    };
  }, [rawCustom]);

  const support = useMemo<ResolvedSupportSettings>(() => {
    const telegramId =
      rawSupport?.telegramId?.trim() || rawCustom?.supportTelegram?.trim() || '';
    const whatsappNumber =
      rawSupport?.whatsappNumber?.trim() || rawCustom?.supportWhatsapp?.trim() || '';
    const supportNote =
      rawSupport?.supportNote?.trim() ||
      'Facing any issue with matches, room IDs, or wallet? Reach out directly on Telegram or WhatsApp.';
    const youtubeUrl =
      rawSupport?.youtubeUrl?.trim() || rawCustom?.youtubeUrl?.trim() || '';
    const instagramUrl =
      rawSupport?.instagramUrl?.trim() || rawCustom?.instagramUrl?.trim() || '';
    const telegramChannelUrl =
      rawSupport?.telegramChannelUrl?.trim() ||
      rawCustom?.telegramChannelUrl?.trim() ||
      telegramId;
    const whatsappChannelUrl =
      rawSupport?.whatsappChannelUrl?.trim() ||
      rawCustom?.whatsappChannelUrl?.trim() ||
      whatsappNumber;
    const communityTitle =
      rawSupport?.communityTitle?.trim() ||
      rawCustom?.communityTitle?.trim() ||
      'Join us for updates and new information';
    const communitySubtitle =
      rawSupport?.communitySubtitle?.trim() ||
      rawCustom?.communitySubtitle?.trim() ||
      'Follow us to get room updates, giveaways and new tournaments first.';
    return {
      telegramId,
      whatsappNumber,
      supportNote,
      youtubeUrl,
      instagramUrl,
      telegramChannelUrl,
      whatsappChannelUrl,
      communityTitle,
      communitySubtitle,
    };
  }, [rawSupport, rawCustom]);

  const value = useMemo<PlayerConfigContextValue>(() => {
    const getMapPosterUrl = (mapName: string): string | null => {
      const custom = customization.mapPosters[mapName]?.trim();
      if (custom) return custom;
      return MAP_VISUALS[mapName]?.imageUrl ?? null;
    };

    return {
      customization,
      support,
      hasCustomBanners: rawBanners.length > 0,
      banners: rawBanners,
      hasCustomModes: rawModes.length > 0,
      modes: rawModes,
      loading,
      getMapPosterUrl,
    };
  }, [customization, support, rawBanners, rawModes, loading]);

  return (
    <PlayerConfigContext.Provider value={value}>{children}</PlayerConfigContext.Provider>
  );
}

export function useOptionalPlayerConfig(): PlayerConfigContextValue | null {
  return useContext(PlayerConfigContext);
}

export function usePlayerConfig(): PlayerConfigContextValue {
  const ctx = useContext(PlayerConfigContext);
  if (!ctx) {
    throw new Error('usePlayerConfig must be used inside PlayerConfigProvider');
  }
  return ctx;
}
