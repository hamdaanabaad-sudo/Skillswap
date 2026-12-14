import fs from 'node:fs';
import path from 'node:path';
import { auditCredits, isValidAppState } from '../core/rules.ts';
import { generateSeedState } from '../core/seed.ts';
import type { AppState, RuleResult } from '../core/types.ts';

const DATA_DIR = path.resolve(process.cwd(), 'data');
const STATE_FILE = path.join(DATA_DIR, 'skillswap.json');
const BACKUP_FILE = path.join(DATA_DIR, 'skillswap.backup.json');

function ensureDataDir(): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
}

function writeStateFile(state: AppState): void {
  ensureDataDir();
  const tmpFile = `${STATE_FILE}.tmp`;
  fs.writeFileSync(tmpFile, JSON.stringify(state, null, 2), 'utf8');
  fs.renameSync(tmpFile, STATE_FILE);
}

/**
 * Loads persisted server state from data/skillswap.json, validating shape and credit audit.
 * Missing file seeds fresh data. Corrupt or outdated file is backed up and reseeded.
 */
export function loadServerState(): { state: AppState; reseededNotice: string | null } {
  ensureDataDir();

  if (!fs.existsSync(STATE_FILE)) {
    const fresh = generateSeedState(Date.now());
    writeStateFile(fresh);
    return { state: fresh, reseededNotice: null };
  }

  let rawText = '';
  try {
    rawText = fs.readFileSync(STATE_FILE, 'utf8');
    const parsed = JSON.parse(rawText);
    if (isValidAppState(parsed)) {
      const audit = auditCredits(parsed);
      if (audit.ok) {
        return { state: parsed, reseededNotice: null };
      }
    }
  } catch {
    // Fall through to backup + reseed
  }

  // Backup corrupt/old state and reseed
  try {
    if (rawText) {
      fs.writeFileSync(BACKUP_FILE, rawText, 'utf8');
    }
  } catch {
    // Ignore backup write errors
  }

  const fresh = generateSeedState(Date.now());
  writeStateFile(fresh);
  return {
    state: fresh,
    reseededNotice: 'Saved data was corrupt or outdated. A backup was saved and demo data was reseeded.',
  };
}

/**
 * Atomically loads latest server state, applies a pure core rule, and persists if ok.
 */
export function mutateServerState<T>(
  fn: (state: AppState, now: number) => RuleResult<T>,
): RuleResult<T> {
  const { state } = loadServerState();
  const now = Date.now();
  const res = fn(state, now);
  if (res.ok) {
    const audit = auditCredits(res.state);
    if (!audit.ok) {
      return {
        ok: false,
        errors: [{ code: 'AUDIT_FAILED', message: audit.issues.join(' ') }],
      };
    }
    writeStateFile(res.state);
  }
  return res;
}

/**
 * Wipes saved data and reseeds fresh demo data from the current real time.
 */
export function resetServerState(): AppState {
  const fresh = generateSeedState(Date.now());
  writeStateFile(fresh);
  return fresh;
}
