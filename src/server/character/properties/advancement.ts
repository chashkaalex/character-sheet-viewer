/**
 * D&D 3.5 Character Advancement & Experience Points (PHB Table 3-2, p. 22; DMG p. 206).
 * Parses the dedicated `Advancement:` section from a character sheet.
 */

export interface XpLogEntry {
  kind: 'xp';
  date: string;
  amount: number;
  comment?: string;
  rawLine: string;
}

export interface LevelUpLogEntry {
  kind: 'levelUp';
  level: number;
  summary: string;
  rawLine: string;
}

export interface NoteLogEntry {
  kind: 'note';
  text: string;
  rawLine: string;
}

export type AdvancementLogEntry = XpLogEntry | LevelUpLogEntry | NoteLogEntry;

export interface CharacterAdvancementState {
  xp: number;
  levelAdjustment: number;
  effectiveCharacterLevel: number;
  currentLevelFloor: number;
  nextLevelXp: number;
  xpToNextLevel: number;
  canLevelUp: boolean;
  attainableLevel: number;
  entries: AdvancementLogEntry[];
}

/**
 * Standard D&D 3.5 PHB Table 3-2 (and Epic DMG p. 206) minimum XP for a given character level.
 * Formula: L * (L - 1) * 500 for L >= 1.
 */
export function getXpForLevel(level: number): number {
  const safeLevel = Math.floor(level);
  if (!Number.isFinite(safeLevel) || safeLevel <= 1) {
    return 0;
  }
  return safeLevel * (safeLevel - 1) * 500;
}

/**
 * Returns the highest character level attainable with `xp` under PHB Table 3-2.
 */
export function getAttainableLevelForXp(xp: number): number {
  if (!Number.isFinite(xp) || xp <= 0) {
    return 1;
  }
  // Solve L*(L-1)*500 <= xp  =>  L^2 - L - (xp / 500) <= 0
  let level = Math.floor((1 + Math.sqrt(1 + (4 * xp) / 500)) / 2);
  if (level < 1) level = 1;
  while (getXpForLevel(level + 1) <= xp) {
    level++;
  }
  while (level > 1 && getXpForLevel(level) > xp) {
    level--;
  }
  return level;
}

/**
 * Formats a chronological XP acquisition/cost log line for the `Advancement:` section.
 * Example: "2026-12-20 - +200 - The battle of Brindol"
 */
export function formatXpLogLine(dateStr: string, amount: number, comment?: string): string {
  const cleanDate = (dateStr || '').trim() || new Date().toISOString().slice(0, 10);
  const rounded = Math.trunc(amount);
  const signedAmount = rounded >= 0 ? `+${rounded}` : `${rounded}`;
  const cleanComment = (comment || '').trim();
  return cleanComment
    ? `${cleanDate} - ${signedAmount} - ${cleanComment}`
    : `${cleanDate} - ${signedAmount}`;
}

const XP_HEADER_REGEX = /^\s*(?:XP|ExP|Experience(?:\s+Points)?)\s*:\s*(.*)$/i;
const LA_HEADER_REGEX = /^\s*(?:Level\s+Adjustment|LA)\s*:\s*\+?(\d+)\s*$/i;
const LEVEL_UP_ENTRY_REGEX = /^\s*Level\s+(\d+)\s*:\s*(.*)$/i;
const XP_LOG_ENTRY_REGEX = /^\s*(\d{4}-\d{2}-\d{2}|\d{1,2}[./-]\d{1,2}[./-]\d{2,4})\s*[-–—]\s*([+-]?[\d,]+)\s*(?:[-–—]\s*(.*))?$/;

function parseXpNumber(rawValue: string): number | null {
  const cleaned = rawValue.replace(/,/g, '').trim();
  const afterEquals = cleaned.includes('=') ? cleaned.substring(cleaned.lastIndexOf('=') + 1).trim() : cleaned;
  const match = afterEquals.match(/^(-?\d+)/);
  if (!match) return null;
  const val = parseInt(match[1], 10);
  return isNaN(val) ? null : Math.max(0, val);
}

/**
 * Parses the optional `Advancement:` section lines into a structured `CharacterAdvancementState`.
 * Returns `null` when the sheet does not define an `Advancement:` section at all.
 */
export function parseAdvancementSection(
  advancementLines: readonly string[] | undefined,
  characterHD: number
): CharacterAdvancementState | null {
  if (!advancementLines) {
    return null;
  }

  let xp: number | null = null;
  let levelAdjustment = 0;
  const entries: AdvancementLogEntry[] = [];

  for (const rawLine of advancementLines) {
    const trimmed = rawLine.trim();
    if (!trimmed) continue;

    const xpMatch = trimmed.match(XP_HEADER_REGEX);
    if (xpMatch) {
      const parsedXp = parseXpNumber(xpMatch[1]);
      if (parsedXp !== null) {
        xp = parsedXp;
      }
      continue;
    }

    const laMatch = trimmed.match(LA_HEADER_REGEX);
    if (laMatch) {
      const parsedLa = parseInt(laMatch[1], 10);
      if (!isNaN(parsedLa) && parsedLa >= 0) {
        levelAdjustment = parsedLa;
      }
      continue;
    }

    const levelUpMatch = trimmed.match(LEVEL_UP_ENTRY_REGEX);
    if (levelUpMatch) {
      entries.push({
        kind: 'levelUp',
        level: parseInt(levelUpMatch[1], 10),
        summary: levelUpMatch[2].trim(),
        rawLine: trimmed
      });
      continue;
    }

    const xpLogMatch = trimmed.match(XP_LOG_ENTRY_REGEX);
    if (xpLogMatch) {
      const amount = parseInt(xpLogMatch[2].replace(/,/g, ''), 10);
      if (!isNaN(amount)) {
        const comment = (xpLogMatch[3] || '').trim();
        entries.push({
          kind: 'xp',
          date: xpLogMatch[1].trim(),
          amount,
          ...(comment ? { comment } : {}),
          rawLine: trimmed
        });
        continue;
      }
    }

    entries.push({
      kind: 'note',
      text: trimmed,
      rawLine: trimmed
    });
  }

  const baseLevel = Math.max(1, Math.floor(characterHD || 1));
  const effectiveCharacterLevel = baseLevel + levelAdjustment;
  const currentLevelFloor = getXpForLevel(effectiveCharacterLevel);
  const nextLevelXp = getXpForLevel(effectiveCharacterLevel + 1);
  const resolvedXp = xp !== null ? xp : currentLevelFloor;
  const xpToNextLevel = Math.max(0, nextLevelXp - resolvedXp);
  const attainableLevel = getAttainableLevelForXp(resolvedXp);

  return {
    xp: resolvedXp,
    levelAdjustment,
    effectiveCharacterLevel,
    currentLevelFloor,
    nextLevelXp,
    xpToNextLevel,
    canLevelUp: resolvedXp >= nextLevelXp,
    attainableLevel,
    entries
  };
}
