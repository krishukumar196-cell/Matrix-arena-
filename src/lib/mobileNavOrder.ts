export type MobileNavTabId = 'ranks' | 'wallet' | 'lobby' | 'matches' | 'profile';

export const DEFAULT_MOBILE_NAV_ORDER: readonly MobileNavTabId[] = [
  'ranks',
  'wallet',
  'lobby',
  'matches',
  'profile',
] as const;

const STORAGE_PREFIX = 'matrix_arena_mobile_nav_order_v1';

function buildStorageKey(uid?: string | null): string {
  const clean = typeof uid === 'string' ? uid.trim() : '';
  return clean ? `${STORAGE_PREFIX}_${clean}` : STORAGE_PREFIX;
}

export function isValidMobileNavOrder(candidate: unknown): candidate is MobileNavTabId[] {
  if (!Array.isArray(candidate) || candidate.length !== DEFAULT_MOBILE_NAV_ORDER.length) {
    return false;
  }
  const seen = new Set<string>();
  for (const item of candidate) {
    if (typeof item !== 'string') return false;
    if (!DEFAULT_MOBILE_NAV_ORDER.includes(item as MobileNavTabId)) return false;
    if (seen.has(item)) return false;
    seen.add(item);
  }
  return seen.size === DEFAULT_MOBILE_NAV_ORDER.length;
}

export function normalizeMobileNavOrder(candidate: unknown): MobileNavTabId[] {
  return isValidMobileNavOrder(candidate) ? [...candidate] : [...DEFAULT_MOBILE_NAV_ORDER];
}

export function swapMobileNavTabs(
  order: readonly MobileNavTabId[],
  fromIndex: number,
  toIndex: number,
): MobileNavTabId[] {
  const safeOrder = normalizeMobileNavOrder(order);
  if (
    !Number.isInteger(fromIndex) ||
    !Number.isInteger(toIndex) ||
    fromIndex < 0 ||
    toIndex < 0 ||
    fromIndex >= safeOrder.length ||
    toIndex >= safeOrder.length ||
    fromIndex === toIndex
  ) {
    return safeOrder;
  }
  const next = [...safeOrder];
  const temp = next[fromIndex];
  next[fromIndex] = next[toIndex];
  next[toIndex] = temp;
  return next;
}

export function isDefaultMobileNavOrder(order: readonly MobileNavTabId[]): boolean {
  if (order.length !== DEFAULT_MOBILE_NAV_ORDER.length) return false;
  return DEFAULT_MOBILE_NAV_ORDER.every((id, index) => order[index] === id);
}

export function loadMobileNavOrder(uid?: string | null): MobileNavTabId[] {
  if (typeof window === 'undefined') {
    return [...DEFAULT_MOBILE_NAV_ORDER];
  }
  try {
    const specificKey = buildStorageKey(uid);
    const raw = window.localStorage.getItem(specificKey);
    if (raw) {
      return normalizeMobileNavOrder(JSON.parse(raw));
    }
    if (uid) {
      const guestRaw = window.localStorage.getItem(STORAGE_PREFIX);
      if (guestRaw) {
        return normalizeMobileNavOrder(JSON.parse(guestRaw));
      }
    }
  } catch {
    // Ignore storage read errors
  }
  return [...DEFAULT_MOBILE_NAV_ORDER];
}

export function saveMobileNavOrder(order: readonly MobileNavTabId[], uid?: string | null): MobileNavTabId[] {
  const normalized = normalizeMobileNavOrder(order);
  if (typeof window !== 'undefined') {
    try {
      const serialized = JSON.stringify(normalized);
      window.localStorage.setItem(buildStorageKey(uid), serialized);
      if (uid) {
        window.localStorage.setItem(STORAGE_PREFIX, serialized);
      }
    } catch {
      // Ignore storage quota/access errors
    }
  }
  return normalized;
}
