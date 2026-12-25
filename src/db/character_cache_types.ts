import type { ManeuverStateUpdate } from '../server/character/maneuvers';
import type { ApplyLevelUpPayload } from '../server/character/level_up';

/**
 * TypeScript types for Firebase Realtime Database character lines caching & op queue (Track 1).
 * Path in RTDB: characters/{docId}
 */

export const CHARACTER_CACHE_SCHEMA_VERSION = 2;

export type QueuedDocOpPayload =
  | { type: 'UpdateHp'; newHp: number }
  | { type: 'AddStatus'; statusLine: string }
  | { type: 'RemoveStatus'; statusLine: string }
  | { type: 'RemoveAllStatuses' }
  | {
      type: 'MarkSpellAsCast';
      casterClass: string;
      spellLevel: string | number;
      slotIndex: number;
      spellName: string;
      isSpontaneous: boolean;
    }
  | {
      type: 'DecrementSpontaneousSlots';
      casterClass: string;
      spellLevel: string | number;
    }
  | {
      type: 'SetPreparedSpell';
      casterClass: string;
      spellLevel: string | number;
      slotIndex: number;
      spellName: string;
    }
  | { type: 'ReplenishPreparedSpells'; casterClass: string }
  | { type: 'ReplenishSpontaneousSlots'; casterClass: string }
  | {
      type: 'MoveItem';
      itemName: string;
      fromSection: string;
      toSection: string;
    }
  | {
      type: 'ConsumeItem';
      itemName: string;
      sectionName: string;
    }
  | {
      type: 'UpdateManeuverStates';
      updates: Record<string, ManeuverStateUpdate>;
    }
  | {
      type: 'UpdateXp';
      newXp: number;
      logLine?: string;
    }
  | {
      type: 'ApplyLevelUp';
      payload: ApplyLevelUpPayload;
    };

export type QueuedDocOp = QueuedDocOpPayload & {
  id: string;
};

export interface CachedCharacterDoc {
  /** Lossless raw document lines (matching ParseGDocToRawLines output, including [o] and [x] markers). */
  lines: string[];
  /** Ordered targeted document edits not yet flushed to Google Docs. Omitted/empty when clean. */
  pendingOps?: QueuedDocOp[];
  /** ISO timestamp from DriveApp.getFileById(docId).getLastUpdated().toISOString(); '' when awaiting settle. */
  lastSyncedGDocModifiedTime: string;
  /** Unix epoch milliseconds when this cache entry was written. */
  updatedAt: number;
  /** Schema version for safe cache invalidation across format upgrades. */
  schemaVersion: number;
}
