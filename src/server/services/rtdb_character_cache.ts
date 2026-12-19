import {
  CachedCharacterDoc,
  CHARACTER_CACHE_SCHEMA_VERSION
} from '../../db/character_cache_types';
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

/**
 * Validates that a document ID is safe to use as a single Firebase RTDB key segment.
 */
export function isValidRtdbDocKey(docId: string): boolean {
  return Boolean(docId && VALID_RTDB_DOC_ID_REGEX.test(docId));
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

/**
 * Client for reading/writing cached character lines in Firebase Realtime Database
 * under `characters/{docId}.json`.
 */
export class RtdbCharacterCache {
  private transport: RtdbHttpTransport;
  private getDbLink: () => string | null;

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

  public get(docId: string): CachedCharacterDoc | null {
    const url = this.buildCharacterUrl(docId);
    if (!url) return null;

    const res = this.transport.get(url);
    if (!res || res.statusCode < 200 || res.statusCode >= 300 || !res.body) {
      return null;
    }

    const trimmed = res.body.trim();
    if (!trimmed || trimmed === 'null') {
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
      return {
        lines: parsed.lines,
        lastSyncedGDocModifiedTime: parsed.lastSyncedGDocModifiedTime,
        updatedAt: parsed.updatedAt,
        schemaVersion: parsed.schemaVersion
      };
    } catch (e) {
      console.warn('[RtdbCharacterCache] Failed to parse cached character JSON:', e);
      return null;
    }
  }

  public set(docId: string, entry: CachedCharacterDoc): boolean {
    const url = this.buildCharacterUrl(docId);
    if (!url) return false;
    // Firebase RTDB drops empty arrays as null; never cache empty line sets.
    if (!Array.isArray(entry.lines) || entry.lines.length === 0) {
      return false;
    }

    const res = this.transport.put(url, JSON.stringify(entry));
    if (!res || res.statusCode < 200 || res.statusCode >= 300) {
      if (res) {
        console.warn(`[RtdbCharacterCache] Failed to write cache for ${docId} (HTTP ${res.statusCode}): ${res.body}`);
      }
      return false;
    }
    return true;
  }

  public invalidate(docId: string): boolean {
    const url = this.buildCharacterUrl(docId);
    if (!url) return false;

    const res = this.transport.delete(url);
    return Boolean(res && res.statusCode >= 200 && res.statusCode < 300);
  }
}

export interface ResolveCharacterLinesDeps {
  cache: RtdbCharacterCache;
  readLinesFromGDoc: (docId: string) => string[];
  getGDocModifiedTime: (docId: string) => string | null;
  consumeInSessionMutationFlag?: (docId: string) => boolean;
  now?: () => number;
}

export interface ResolveCharacterLinesOptions {
  forceRefresh?: boolean;
}

/**
 * Read-through cache resolver for character sheet raw lines:
 * - Serves cached RTDB lines when schemaVersion matches and Drive's modifiedTime is unchanged.
 * - Falls back to reading Google Docs and updating RTDB on cache miss, staleness, forceRefresh,
 *   in-session GDoc mutation, or RTDB failure.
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

  const gdocModifiedTime = mutatedInSession ? null : deps.getGDocModifiedTime(docId);

  if (!forceRefresh && gdocModifiedTime) {
    const cached = deps.cache.get(docId);
    if (
      cached &&
      cached.schemaVersion === CHARACTER_CACHE_SCHEMA_VERSION &&
      cached.lines.length > 0 &&
      cached.lastSyncedGDocModifiedTime !== '' &&
      cached.lastSyncedGDocModifiedTime === gdocModifiedTime
    ) {
      return cached.lines;
    }
  }

  const freshLines = deps.readLinesFromGDoc(docId);
  if (freshLines.length > 0) {
    // When mutated in-session via DocumentApp, Drive's lastUpdated hasn't settled until execution ends,
    // so we store the fresh lines immediately with '' to force timestamp capture on the next read.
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
