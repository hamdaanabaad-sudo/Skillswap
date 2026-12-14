import {
  BACKUP_KEY,
  LAST_MEMBER_KEY,
  STORAGE_KEY,
  TAB_MEMBER_KEY,
  THEME_KEY,
} from '../core/config.ts';
import { isValidAppState } from '../core/rules.ts';
import { generateSeedState } from '../core/seed.ts';
import type { AppState, RuleResult } from '../core/types.ts';

let memoryFallbackState: AppState | null = null;

function safeLocalGet(key: string): { value: string | null; blocked: boolean } {
  try {
    return { value: window.localStorage.getItem(key), blocked: false };
  } catch {
    return { value: null, blocked: true };
  }
}

function safeLocalSet(key: string, value: string): boolean {
  try {
    window.localStorage.setItem(key, value);
    return true;
  } catch {
    return false;
  }
}

function safeSessionGet(key: string): string | null {
  try {
    return window.sessionStorage.getItem(key);
  } catch {
    return null;
  }
}

function safeSessionSet(key: string, value: string): void {
  try {
    window.sessionStorage.setItem(key, value);
  } catch {
    // Ignore when storage is blocked
  }
}

export function saveLocalState(state: AppState): boolean {
  memoryFallbackState = state;
  return safeLocalSet(STORAGE_KEY, JSON.stringify(state));
}

export function loadLocalStateOnly(): {
  state: AppState;
  storageBlocked: boolean;
  notice: string | null;
} {
  const { value, blocked } = safeLocalGet(STORAGE_KEY);
  if (blocked) {
    if (!memoryFallbackState) {
      memoryFallbackState = generateSeedState(Date.now());
    }
    return {
      state: memoryFallbackState,
      storageBlocked: true,
      notice: null,
    };
  }

  if (value) {
    try {
      const parsed = JSON.parse(value);
      if (isValidAppState(parsed)) {
        memoryFallbackState = parsed;
        return { state: parsed, storageBlocked: false, notice: null };
      }
    } catch {
      // Corrupt JSON -> backup and reseed below
    }

    safeLocalSet(BACKUP_KEY, value);
    const fresh = generateSeedState(Date.now());
    saveLocalState(fresh);
    return {
      state: fresh,
      storageBlocked: false,
      notice: 'Previous saved state was invalid or outdated; backed up to skillswap.backup and reseeded.',
    };
  }

  const fresh = generateSeedState(Date.now());
  saveLocalState(fresh);
  return { state: fresh, storageBlocked: false, notice: null };
}

/**
 * Loads authoritative state from the Express backend API, falling back to localStorage if offline.
 */
export async function loadInitialAppState(): Promise<{
  state: AppState;
  storageBlocked: boolean;
  notice: string | null;
  backendConnected: boolean;
}> {
  const localProbe = safeLocalGet(STORAGE_KEY);
  const storageBlocked = localProbe.blocked;

  try {
    const res = await fetch('/api/state', { cache: 'no-store' });
    if (res.ok) {
      const data = await res.json();
      if (data?.state && isValidAppState(data.state)) {
        saveLocalState(data.state);
        return {
          state: data.state,
          storageBlocked,
          notice: data.reseededNotice || null,
          backendConnected: true,
        };
      }
    }
  } catch {
    // Fall back to localStorage
  }

  const local = loadLocalStateOnly();
  return {
    ...local,
    backendConnected: false,
  };
}

export async function fetchLatestServerState(): Promise<AppState | null> {
  try {
    const res = await fetch('/api/state', { cache: 'no-store' });
    if (!res.ok) return null;
    const data = await res.json();
    if (data?.state && isValidAppState(data.state)) {
      saveLocalState(data.state);
      return data.state;
    }
  } catch {
    // Ignore when offline
  }
  return null;
}

/**
 * Executes a mutation through the Express backend first (authoritative persistence),
 * mirroring to localStorage in a single synchronous write, or falling back locally if offline.
 */
export async function executeMutation<T>(
  endpoint: string,
  payload: Record<string, unknown>,
  localMutator: (latestState: AppState, now: number) => RuleResult<T>,
): Promise<RuleResult<T> & { backendConnected: boolean; latestState?: AppState }> {
  try {
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-SkillSwap-Client': 'ui',
      },
      body: JSON.stringify(payload),
    });
    const contentType = res.headers.get('content-type') || '';
    if (contentType.includes('application/json')) {
      const data = await res.json();
      if (res.ok && data?.ok && data?.state) {
        saveLocalState(data.state);
        return { ok: true, state: data.state, result: data.result, backendConnected: true };
      }
      if (data && data.ok === false && Array.isArray(data.errors)) {
        const latestState = data.state && isValidAppState(data.state) ? data.state : undefined;
        if (latestState) {
          saveLocalState(latestState);
        }
        return { ok: false, errors: data.errors, latestState, backendConnected: true };
      }
    }
  } catch {
    // Fall back to local pure execution when offline or static host
  }

  const { state: latestState } = loadLocalStateOnly();
  const outcome = localMutator(latestState, Date.now());
  if (outcome.ok) {
    saveLocalState(outcome.state);
  }
  return { ...outcome, backendConnected: false };
}

export async function resetDemoState(): Promise<{
  state: AppState;
  backendConnected: boolean;
}> {
  try {
    const res = await fetch('/api/reset', { method: 'POST' });
    if (res.ok) {
      const data = await res.json();
      if (data?.state && isValidAppState(data.state)) {
        saveLocalState(data.state);
        return { state: data.state, backendConnected: true };
      }
    }
  } catch {
    // Offline fallback
  }

  const fresh = generateSeedState(Date.now());
  saveLocalState(fresh);
  return { state: fresh, backendConnected: false };
}

/**
 * Per-tab selected member stored in sessionStorage so two tabs can act as two different members.
 * Falls back to last-used member in localStorage for new tabs, then Aarav Mehta.
 */
export function resolveSelectedMemberId(state: AppState): string {
  const validIds = new Set(state.members.map((m) => m.id));
  const tabId = safeSessionGet(TAB_MEMBER_KEY);
  if (tabId && validIds.has(tabId)) {
    return tabId;
  }
  const { value: lastId } = safeLocalGet(LAST_MEMBER_KEY);
  if (lastId && validIds.has(lastId)) {
    safeSessionSet(TAB_MEMBER_KEY, lastId);
    return lastId;
  }
  const aarav = state.members.find((m) => m.name === 'Aarav Mehta') || state.members[0];
  if (aarav) {
    safeSessionSet(TAB_MEMBER_KEY, aarav.id);
    safeLocalSet(LAST_MEMBER_KEY, aarav.id);
    return aarav.id;
  }
  return '';
}

export function persistSelectedMemberId(memberId: string): void {
  safeSessionSet(TAB_MEMBER_KEY, memberId);
  safeLocalSet(LAST_MEMBER_KEY, memberId);
}

export function getSavedTheme(): 'light' | 'dark' {
  const { value } = safeLocalGet(THEME_KEY);
  if (value === 'dark' || value === 'light') {
    return value;
  }
  if (typeof window !== 'undefined' && window.matchMedia?.('(prefers-color-scheme: dark)').matches) {
    return 'dark';
  }
  return 'light';
}

export function saveTheme(theme: 'light' | 'dark'): void {
  safeLocalSet(THEME_KEY, theme);
}
