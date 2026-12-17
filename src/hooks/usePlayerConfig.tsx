import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';
import {
  collection,
  doc,
  limit,
  onSnapshot,
  orderBy,
  query,
  where,
} from 'firebase/firestore';
import { db, isFirebaseConfigured } from '../lib/firebase';
import {
  ARENA_ARTWORK,
  HERO_BANNER_IMAGE,
  MAP_VISUALS,
} from '../lib/scoring';
export {
  matchesCustomOrStandardMode,
  resolveModeRouteParam,
} from '../lib/playerConfigHelpers';
import { useAuth } from './useAuth';
import type {
  PlayerBannerDoc,
  PlayerCustomization,
  PlayerModeDoc,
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
  logoUrl: '/matrix-logo.png',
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

interface PlayerConfigContextValue {
  customization: ResolvedPlayerCustomization;
  hasCustomBanners: boolean;
  banners: PlayerBannerDoc[];
  hasCustomModes: boolean;
  modes: PlayerModeDoc[];
  loading: boolean;
  getMapPosterUrl: (mapName: string) => string | null;
}

const PlayerConfigContext = createContext<PlayerConfigContextValue | null>(null);

export function PlayerConfigProvider({ children }: { children: React.ReactNode }) {
  const { user, isAdmin, authReady } = useAuth();
  const [rawCustom, setRawCustom] = useState<PlayerCustomization | null>(null);
  const [rawBanners, setRawBanners] = useState<PlayerBannerDoc[]>([]);
  const [rawModes, setRawModes] = useState<PlayerModeDoc[]>([]);
  const [loading, setLoading] = useState(isFirebaseConfigured);

  // Public branding & customization document (works before & after sign-in)
  useEffect(() => {
    if (!db || !isFirebaseConfigured) {
      setLoading(false);
      return;
    }

    const unsub = onSnapshot(
      doc(db, 'app_config', 'player_customization'),
      (snap) => {
        if (snap.exists()) {
          setRawCustom(snap.data() as PlayerCustomization);
        } else {
          setRawCustom(null);
        }
        setLoading(false);
      },
      () => {
        setLoading(false);
      },
    );

    return unsub;
  }, []);

  // Dynamic banners & modes collections (for signed-in players and admins)
  useEffect(() => {
    if (!authReady) return;
    if (!db || !isFirebaseConfigured || !user) {
      setRawBanners([]);
      setRawModes([]);
      return;
    }

    const bannersQuery = isAdmin
      ? query(collection(db, 'player_banners'), orderBy('order', 'asc'), limit(30))
      : query(collection(db, 'player_banners'), where('active', '==', true), limit(30));

    const modesQuery = isAdmin
      ? query(collection(db, 'player_modes'), orderBy('order', 'asc'), limit(40))
      : query(collection(db, 'player_modes'), where('active', '==', true), limit(40));

    const unsubBanners = onSnapshot(
      bannersQuery,
      (snap) => {
        const list: PlayerBannerDoc[] = snap.docs
          .map((d) => ({
            id: d.id,
            ...(d.data() as Omit<PlayerBannerDoc, 'id'>),
          }))
          .sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
        setRawBanners(list);
      },
      () => {},
    );

    const unsubModes = onSnapshot(
      modesQuery,
      (snap) => {
        const list: PlayerModeDoc[] = snap.docs
          .map((d) => ({
            id: d.id,
            ...(d.data() as Omit<PlayerModeDoc, 'id'>),
          }))
          .sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
        setRawModes(list);
      },
      () => {},
    );

    return () => {
      unsubBanners();
      unsubModes();
    };
  }, [authReady, user?.uid, isAdmin]);

  const customization = useMemo<ResolvedPlayerCustomization>(() => {
    const pick = (val: string | undefined, fallback: string) =>
      typeof val === 'string' && val.trim() ? val.trim() : fallback;

    return {
      appName: pick(rawCustom?.appName, DEFAULT_PLAYER_CUSTOMIZATION.appName),
      appTagline: pick(rawCustom?.appTagline, DEFAULT_PLAYER_CUSTOMIZATION.appTagline),
      logoUrl: pick(rawCustom?.logoUrl, DEFAULT_PLAYER_CUSTOMIZATION.logoUrl),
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

  const value = useMemo<PlayerConfigContextValue>(() => {
    const getMapPosterUrl = (mapName: string): string | null => {
      const custom = customization.mapPosters[mapName]?.trim();
      if (custom) return custom;
      return MAP_VISUALS[mapName]?.imageUrl ?? null;
    };

    return {
      customization,
      hasCustomBanners: rawBanners.length > 0,
      banners: rawBanners,
      hasCustomModes: rawModes.length > 0,
      modes: rawModes,
      loading,
      getMapPosterUrl,
    };
  }, [customization, rawBanners, rawModes, loading]);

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
