/**
 * TypeScript types for Firebase Realtime Database character lines caching (Track 1).
 * Path in RTDB: characters/{docId}
 */

export const CHARACTER_CACHE_SCHEMA_VERSION = 1;

export interface CachedCharacterDoc {
  /** Lossless raw document lines (matching ParseGDocToRawLines output, including [o] and [x] markers). */
  lines: string[];
  /** ISO timestamp from DriveApp.getFileById(docId).getLastUpdated().toISOString(); '' when awaiting post-mutation settle. */
  lastSyncedGDocModifiedTime: string;
  /** Unix epoch milliseconds when this cache entry was written. */
  updatedAt: number;
  /** Schema version for safe cache invalidation across format upgrades. */
  schemaVersion: number;
}
