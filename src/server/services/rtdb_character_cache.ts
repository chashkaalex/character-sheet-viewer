import {
  CachedCharacterDoc,
  CHARACTER_CACHE_SCHEMA_VERSION,
  QueuedDocOp,
  QueuedDocOpPayload
} from '../../db/character_cache_types';
import { AdapterResult } from '../character/common_types';
import { applyDocOpToLines, LineMutationResult } from '../character/line_mutations';
import { sanitizeDbLink } from '../character/parser_utils';
import { GetScriptProperty } from './gdoc_utilities';

export interface RtdbHttpResponse {
  statusCode: number;
  body: string;
}

export interface RtdbHttpTransport {
  get(url: string): RtdbHttpResponse | null;
  put(url: string, jsonBody: string): RtdbHttpResponse | null;
  delete(url: string): RtdbHttpResponse | null;
}

const VALID_RTDB_DOC_ID_REGEX = /^[A-Za-z0-9_-]+$/;

let opSequenceCounter = 0;

export function generateDocOpId(now: number = Date.now()): string {
  opSequenceCounter = (opSequenceCounter + 1) % 1000000;
  return `op_${now}_${opSequenceCounter}`;
}

/**
 * Validates that a document ID is safe to use as a single Firebase RTDB key segment.
 */
export function isValidRtdbDocKey(docId: string): boolean {
  return Boolean(docId && VALID_RTDB_DOC_ID_REGEX.test(docId));
}

/**
 * Executes `fn` inside Google Apps Script's ScriptLock when available, serializing
 * concurrent RTDB read-modify-write mutations and background GDoc flushes.
 */
export function withScriptLock<T>(fn: () => T, timeoutMs = 15000): T {
  if (typeof LockService === 'undefined' || !LockService?.getScriptLock) {
    return fn();
  }
  const lock = LockService.getScriptLock();
  if (!lock || typeof lock.waitLock !== 'function') {
    return fn();
  }
  lock.waitLock(timeoutMs);
  try {
    return fn();
  } finally {
    try {
      lock.releaseLock();
    } catch {
      // Ignore release errors
    }
  }
}

/**
 * Default Google Apps Script UrlFetchApp transport for Firebase Realtime Database REST calls.
 */
export function createGasRtdbTransport(): RtdbHttpTransport {
  return {
    get(url: string): RtdbHttpResponse | null {
      if (typeof UrlFetchApp === 'undefined') return null;
      try {
        const res = UrlFetchApp.fetch(url, {
          method: 'get',
          muteHttpExceptions: true
        });
        return {
          statusCode: res.getResponseCode(),
          body: res.getContentText()
        };
      } catch (e) {
        console.warn('[RtdbCharacterCache] GET failed:', e);
        return null;
      }
    },
    put(url: string, jsonBody: string): RtdbHttpResponse | null {
      if (typeof UrlFetchApp === 'undefined') return null;
      try {
        const res = UrlFetchApp.fetch(url, {
          method: 'put',
          contentType: 'application/json',
          payload: jsonBody,
          muteHttpExceptions: true
        });
        return {
          statusCode: res.getResponseCode(),
          body: res.getContentText()
        };
      } catch (e) {
        console.warn('[RtdbCharacterCache] PUT failed:', e);
        return null;
      }
    },
    delete(url: string): RtdbHttpResponse | null {
      if (typeof UrlFetchApp === 'undefined') return null;
      try {
        const res = UrlFetchApp.fetch(url, {
          method: 'delete',
          muteHttpExceptions: true
        });
        return {
          statusCode: res.getResponseCode(),
          body: res.getContentText()
        };
      } catch (e) {
        console.warn('[RtdbCharacterCache] DELETE failed:', e);
        return null;
      }
    }
  };
}

function normalizePendingOps(raw: unknown): QueuedDocOp[] {
  if (!raw) return [];
  const list = Array.isArray(raw)
    ? raw
    : typeof raw === 'object'
      ? Object.values(raw as Record<string, unknown>)
      : [];
  return list.filter(
    (item): item is QueuedDocOp =>
      Boolean(
        item &&
          typeof item === 'object' &&
          typeof (item as any).id === 'string' &&
          typeof (item as any).type === 'string'
      )
  );
}

interface BatchBufferEntry {
  depth: number;
  entry: CachedCharacterDoc | null;
  dirty: boolean;
}

/**
 * Client for reading/writing cached character lines and pendingOps in Firebase Realtime Database
 * under `characters/{docId}.json`.
 */
export class RtdbCharacterCache {
  private transport: RtdbHttpTransport;
  private getDbLink: () => string | null;
  private batchBuffers = new Map<string, BatchBufferEntry>();
  private lastKnownPendingSync = new Map<string, boolean>();

  constructor(
    transport: RtdbHttpTransport = createGasRtdbTransport(),
    getDbLink: () => string | null = () => sanitizeDbLink(GetScriptProperty('DB_LINK'))
  ) {
    this.transport = transport;
    this.getDbLink = getDbLink;
  }

  private buildCharacterUrl(docId: string): string | null {
    if (!isValidRtdbDocKey(docId)) {
      return null;
    }
    const dbLink = sanitizeDbLink(this.getDbLink());
    if (!dbLink) {
      return null;
    }
    return `${dbLink}/characters/${encodeURIComponent(docId)}.json`;
  }

  public isConfigured(): boolean {
    return Boolean(sanitizeDbLink(this.getDbLink()));
  }

  public hasLastKnownPendingSync(docId: string): boolean {
    const batch = this.batchBuffers.get(docId);
    if (batch?.entry) {
      return Boolean(batch.entry.pendingOps && batch.entry.pendingOps.length > 0);
    }
    return this.lastKnownPendingSync.get(docId) ?? false;
  }

  public runBatch<T>(docId: string, fn: () => T): T {
    if (!this.isConfigured() || !isValidRtdbDocKey(docId)) {
      return fn();
    }
    const existing = this.batchBuffers.get(docId);
    if (existing) {
      existing.depth++;
      try {
        return fn();
      } finally {
        existing.depth--;
      }
    }

    const buffer: BatchBufferEntry = {
      depth: 1,
      entry: null,
      dirty: false
    };
    this.batchBuffers.set(docId, buffer);
    try {
      return fn();
    } finally {
      this.batchBuffers.delete(docId);
      if (buffer.dirty && buffer.entry) {
        this.writeDirectly(docId, buffer.entry);
      }
    }
  }

  public get(docId: string, options?: { bypassBatch?: boolean }): CachedCharacterDoc | null {
    if (!options?.bypassBatch) {
      const batch = this.batchBuffers.get(docId);
      if (batch && batch.entry) {
        return {
          ...batch.entry,
          lines: [...batch.entry.lines],
          pendingOps: batch.entry.pendingOps ? [...batch.entry.pendingOps] : undefined
        };
      }
    }

    const url = this.buildCharacterUrl(docId);
    if (!url) return null;

    const res = this.transport.get(url);
    if (!res || res.statusCode < 200 || res.statusCode >= 300 || !res.body) {
      return null;
    }

    const trimmed = res.body.trim();
    if (!trimmed || trimmed === 'null') {
      this.lastKnownPendingSync.set(docId, false);
      return null;
    }

    try {
      const parsed = JSON.parse(trimmed);
      if (
        !parsed ||
        typeof parsed !== 'object' ||
        !Array.isArray(parsed.lines) ||
        typeof parsed.lastSyncedGDocModifiedTime !== 'string' ||
        typeof parsed.updatedAt !== 'number' ||
        typeof parsed.schemaVersion !== 'number'
      ) {
        return null;
      }
      if (!parsed.lines.every((line: unknown) => typeof line === 'string')) {
        return null;
      }
      const pendingOps = normalizePendingOps(parsed.pendingOps);
      const entry: CachedCharacterDoc = {
        lines: parsed.lines,
        ...(pendingOps.length > 0 ? { pendingOps } : {}),
        lastSyncedGDocModifiedTime: parsed.lastSyncedGDocModifiedTime,
        updatedAt: parsed.updatedAt,
        schemaVersion: parsed.schemaVersion
      };
      this.lastKnownPendingSync.set(docId, pendingOps.length > 0);

      if (!options?.bypassBatch) {
        const batch = this.batchBuffers.get(docId);
        if (batch && !batch.entry) {
          batch.entry = entry;
        }
      }

      return entry;
    } catch (e) {
      console.warn('[RtdbCharacterCache] Failed to parse cached character JSON:', e);
      return null;
    }
  }

  private writeDirectly(docId: string, entry: CachedCharacterDoc): boolean {
    const url = this.buildCharacterUrl(docId);
    if (!url) return false;
    if (!Array.isArray(entry.lines) || entry.lines.length === 0) {
      return false;
    }

    const pendingOps = entry.pendingOps && entry.pendingOps.length > 0 ? entry.pendingOps : undefined;
    const cleanPayload: CachedCharacterDoc = {
      lines: entry.lines,
      ...(pendingOps ? { pendingOps } : {}),
      lastSyncedGDocModifiedTime: entry.lastSyncedGDocModifiedTime,
      updatedAt: entry.updatedAt,
      schemaVersion: entry.schemaVersion
    };

    const res = this.transport.put(url, JSON.stringify(cleanPayload));
    if (!res || res.statusCode < 200 || res.statusCode >= 300) {
      if (res) {
        console.warn(`[RtdbCharacterCache] Failed to write cache for ${docId} (HTTP ${res.statusCode}): ${res.body}`);
      }
      return false;
    }
    this.lastKnownPendingSync.set(docId, Boolean(pendingOps && pendingOps.length > 0));
    return true;
  }

  public set(docId: string, entry: CachedCharacterDoc, options?: { bypassBatch?: boolean }): boolean {
    if (!Array.isArray(entry.lines) || entry.lines.length === 0) {
      return false;
    }
    if (!options?.bypassBatch) {
      const batch = this.batchBuffers.get(docId);
      if (batch) {
        const pendingOps = entry.pendingOps && entry.pendingOps.length > 0 ? [...entry.pendingOps] : undefined;
        batch.entry = {
          lines: [...entry.lines],
          ...(pendingOps ? { pendingOps } : {}),
          lastSyncedGDocModifiedTime: entry.lastSyncedGDocModifiedTime,
          updatedAt: entry.updatedAt,
          schemaVersion: entry.schemaVersion
        };
        batch.dirty = true;
        this.lastKnownPendingSync.set(docId, Boolean(pendingOps && pendingOps.length > 0));
        return true;
      }
    }
    return this.writeDirectly(docId, entry);
  }

  public invalidate(docId: string): boolean {
    const url = this.buildCharacterUrl(docId);
    if (!url) return false;

    this.batchBuffers.delete(docId);
    this.lastKnownPendingSync.delete(docId);
    const res = this.transport.delete(url);
    return Boolean(res && res.statusCode >= 200 && res.statusCode < 300);
  }
}

export interface ResolveCharacterLinesDeps {
  cache: RtdbCharacterCache;
  readLinesFromGDoc: (docId: string) => string[];
  getGDocModifiedTime: (docId: string) => string | null;
  consumeInSessionMutationFlag?: (docId: string) => boolean;
  flushPendingOps?: (docId: string) => { success: boolean; flushedCount: number; error?: string };
  now?: () => number;
}

export interface ResolveCharacterLinesOptions {
  forceRefresh?: boolean;
}

/**
 * Read-through cache resolver for character sheet raw lines:
 * - On `forceRefresh` (e.g. Refresh Data button): flushes any pendingOps to Google Docs first,
 *   then reads the full Google Doc fresh and resets RTDB cache.
 * - When RTDB has un-flushed `pendingOps`: serves `cached.lines` immediately so unsynced
 *   in-app edits are never overwritten by pre-flush GDoc content.
 * - When clean: compares Drive's modifiedTime and serves RTDB lines on match, or refreshes on miss/staleness.
 */
export function resolveCharacterLinesWithCache(
  docId: string,
  deps: ResolveCharacterLinesDeps,
  options: ResolveCharacterLinesOptions = {}
): string[] {
  const mutatedInSession = deps.consumeInSessionMutationFlag
    ? deps.consumeInSessionMutationFlag(docId)
    : false;
  const forceRefresh = Boolean(options.forceRefresh) || mutatedInSession;
  const nowFn = deps.now || (() => Date.now());

  if (!deps.cache.isConfigured() || !isValidRtdbDocKey(docId)) {
    return deps.readLinesFromGDoc(docId);
  }

  if (options.forceRefresh && deps.flushPendingOps) {
    deps.flushPendingOps(docId);
  }

  if (!forceRefresh) {
    const cached = deps.cache.get(docId);
    if (
      cached &&
      cached.schemaVersion === CHARACTER_CACHE_SCHEMA_VERSION &&
      cached.lines.length > 0
    ) {
      // Dirty RTDB state always takes precedence until flushed to Google Docs
      if (cached.pendingOps && cached.pendingOps.length > 0) {
        return cached.lines;
      }

      const gdocModifiedTime = deps.getGDocModifiedTime(docId);
      if (
        gdocModifiedTime &&
        cached.lastSyncedGDocModifiedTime !== '' &&
        cached.lastSyncedGDocModifiedTime === gdocModifiedTime
      ) {
        return cached.lines;
      }
    }
  }

  const gdocModifiedTime = mutatedInSession ? null : deps.getGDocModifiedTime(docId);
  const freshLines = deps.readLinesFromGDoc(docId);
  if (freshLines.length > 0) {
    const syncedTime = mutatedInSession ? '' : (gdocModifiedTime || '');
    deps.cache.set(docId, {
      lines: freshLines,
      lastSyncedGDocModifiedTime: syncedTime,
      updatedAt: nowFn(),
      schemaVersion: CHARACTER_CACHE_SCHEMA_VERSION
    });
  }

  return freshLines;
}

export interface MutateCharacterInRtdbDeps {
  cache: RtdbCharacterCache;
  readLinesFromGDoc: (docId: string) => string[];
  getGDocModifiedTime: (docId: string) => string | null;
  now?: () => number;
}

/**
 * Applies a document mutation directly to the cached character lines in Firebase RTDB
 * and appends the operation to `pendingOps` for asynchronous Google Doc replay.
 * Returns `null` if RTDB is unconfigured or unreachable so callers can fall back to direct GDoc edits.
 */
export function mutateCharacterInRtdb(
  docId: string,
  opPayload: QueuedDocOpPayload,
  deps: MutateCharacterInRtdbDeps
): LineMutationResult | null {
  if (!deps.cache.isConfigured() || !isValidRtdbDocKey(docId)) {
    return null;
  }

  const nowFn = deps.now || (() => Date.now());

  return withScriptLock(() => {
    let baseEntry = deps.cache.get(docId);

    if (
      !baseEntry ||
      baseEntry.schemaVersion !== CHARACTER_CACHE_SCHEMA_VERSION ||
      baseEntry.lines.length === 0
    ) {
      // Cold cache: seed from Google Docs once
      const modifiedTime = deps.getGDocModifiedTime(docId) || '';
      const freshLines = deps.readLinesFromGDoc(docId);
      if (freshLines.length === 0) {
        return null;
      }
      baseEntry = {
        lines: freshLines,
        lastSyncedGDocModifiedTime: modifiedTime,
        updatedAt: nowFn(),
        schemaVersion: CHARACTER_CACHE_SCHEMA_VERSION
      };
    }

    const mutationResult = applyDocOpToLines(baseEntry.lines, opPayload);
    if (!mutationResult.success) {
      return mutationResult;
    }

    if (mutationResult.changed === false) {
      return mutationResult;
    }

    const nowTs = nowFn();
    const queuedOp: QueuedDocOp = {
      ...opPayload,
      id: generateDocOpId(nowTs)
    };
    const nextPendingOps = [...(baseEntry.pendingOps || []), queuedOp];

    const wrote = deps.cache.set(docId, {
      lines: mutationResult.lines,
      pendingOps: nextPendingOps,
      lastSyncedGDocModifiedTime: baseEntry.lastSyncedGDocModifiedTime,
      updatedAt: nowTs,
      schemaVersion: CHARACTER_CACHE_SCHEMA_VERSION
    });

    if (!wrote) {
      // RTDB write failed -> signal caller to fall back to direct GDoc mutation
      return null;
    }

    return mutationResult;
  });
}

export interface FlushPendingOpsDeps {
  cache: RtdbCharacterCache;
  replayOpToGDoc: (docId: string, op: QueuedDocOpPayload) => AdapterResult;
  saveAndCloseGDoc: (docId: string) => void;
  getGDocModifiedTime: (docId: string) => string | null;
  now?: () => number;
}

export interface FlushResult extends AdapterResult {
  flushedCount: number;
}

/**
 * Replays all queued `pendingOps` for `docId` onto the Google Doc inside a single DocumentApp
 * session and ScriptLock, saves & closes the doc, and clears the flushed op IDs in RTDB.
 */
export function flushPendingOpsToGDoc(
  docId: string,
  deps: FlushPendingOpsDeps
): FlushResult {
  if (!deps.cache.isConfigured() || !isValidRtdbDocKey(docId)) {
    return { success: true, flushedCount: 0 };
  }

  const nowFn = deps.now || (() => Date.now());

  return withScriptLock(() => {
    const cached = deps.cache.get(docId, { bypassBatch: true });
    if (!cached || !cached.pendingOps || cached.pendingOps.length === 0) {
      return { success: true, flushedCount: 0 };
    }

    const opsToFlush = [...cached.pendingOps];
    const flushedIds = new Set<string>();
    const replayErrors: string[] = [];

    for (const op of opsToFlush) {
      try {
        const res = deps.replayOpToGDoc(docId, op);
        if (!res.success) {
          console.warn(`[RtdbCharacterCache] Replay warning for op ${op.id} (${op.type}) on ${docId}: ${res.error}`);
          replayErrors.push(`${op.type}: ${res.error || 'failed'}`);
        }
        // Mark op processed so a stale edit (e.g. removing an already-deleted status) never blocks the queue forever
        flushedIds.add(op.id);
      } catch (e) {
        console.error(`[RtdbCharacterCache] Replay exception for op ${op.id} (${op.type}) on ${docId}:`, e);
        return {
          success: false,
          flushedCount: flushedIds.size,
          error: (e as Error).toString()
        };
      }
    }

    deps.saveAndCloseGDoc(docId);
    const settledModifiedTime = deps.getGDocModifiedTime(docId) || '';

    const latest = deps.cache.get(docId, { bypassBatch: true }) || cached;
    const remainingOps = (latest.pendingOps || []).filter(op => !flushedIds.has(op.id));

    deps.cache.set(
      docId,
      {
        lines: latest.lines,
        ...(remainingOps.length > 0 ? { pendingOps: remainingOps } : {}),
        lastSyncedGDocModifiedTime: settledModifiedTime,
        updatedAt: nowFn(),
        schemaVersion: CHARACTER_CACHE_SCHEMA_VERSION
      },
      { bypassBatch: true }
    );

    return {
      success: true,
      flushedCount: flushedIds.size,
      ...(replayErrors.length > 0 ? { error: replayErrors.join('; ') } : {})
    };
  });
}

let activeRtdbCharacterCache: RtdbCharacterCache | null = null;

export function getRtdbCharacterCache(): RtdbCharacterCache {
  if (!activeRtdbCharacterCache) {
    activeRtdbCharacterCache = new RtdbCharacterCache();
  }
  return activeRtdbCharacterCache;
}

export function setRtdbCharacterCache(cache: RtdbCharacterCache | null): void {
  activeRtdbCharacterCache = cache;
}
