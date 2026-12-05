import { ICharacter } from './icharacter';
import { ActionsData } from './actions/actions_effects';

export type ManeuverType = 'Strike' | 'Boost' | 'Counter' | 'Stance' | 'Maneuver';

export interface ManeuverStateUpdate {
  isReadied: boolean;
  isAvailable: boolean;
  isExpended: boolean;
}

export interface ManeuverLimits {
  maxReadied: number;
  initialGranted?: number;
}

export interface ManeuverEntry {
  name: string;
  type: ManeuverType;
  isReadied: boolean;
  isAvailable: boolean;
  isExpended: boolean;
}

const MANEUVER_TYPE_REGEX = /\s*(?:\((Strike|Boost|Counter|Stance)\)|\[(Strike|Boost|Counter|Stance)\])\s*$/i;
const LEADING_STATE_TAGS_REGEX = /^((?:\[[RAX]\]\s*)+)/i;

function normalizeManeuverType(raw?: string): ManeuverType {
  if (!raw) return 'Maneuver';
  const lower = raw.toLowerCase();
  if (lower === 'strike') return 'Strike';
  if (lower === 'boost') return 'Boost';
  if (lower === 'counter') return 'Counter';
  if (lower === 'stance') return 'Stance';
  return 'Maneuver';
}

function findMatchingStanceAction(stanceName: string): string | null {
  const lower = stanceName.toLowerCase();
  const withStance = lower.endsWith(' stance') ? lower : `${lower} stance`;
  for (const [actionName, actionData] of Object.entries(ActionsData)) {
    if (actionData.category !== 'stance') continue;
    const actionLower = actionName.toLowerCase();
    if (actionLower === lower || actionLower === withStance) {
      return actionName;
    }
  }
  return null;
}

export function ExtractManeuverFromLine(
  rawLine: string,
  defaultReadiedAndAvailable: boolean = false
): ManeuverEntry | null {
  let clean = rawLine.trim();
  if (!clean) return null;

  let isReadied = false;
  let isAvailable = false;
  let isExpended = false;
  let hasExplicitTags = false;

  const tagMatch = clean.match(LEADING_STATE_TAGS_REGEX);
  if (tagMatch) {
    hasExplicitTags = true;
    const tagBlock = tagMatch[1].toUpperCase();
    isReadied = tagBlock.includes('[R]');
    isAvailable = tagBlock.includes('[A]');
    isExpended = tagBlock.includes('[X]');
    clean = clean.slice(tagMatch[0].length).trim();
  }

  clean = clean.replace(/[,.]$/, '').trim();
  if (!clean) return null;

  // Strip optional trailing description separated by en-dash/em-dash/spaced hyphen
  const descMatch = clean.match(/^(.+?)\s+[–—-]\s+(.+)$/);
  if (descMatch) {
    clean = descMatch[1].trim();
  }

  let type: ManeuverType = 'Maneuver';
  const typeMatch = clean.match(MANEUVER_TYPE_REGEX);
  if (typeMatch) {
    type = normalizeManeuverType(typeMatch[1] || typeMatch[2]);
    clean = clean.replace(MANEUVER_TYPE_REGEX, '').trim();
  }

  if (!clean) return null;

  if (defaultReadiedAndAvailable && !hasExplicitTags) {
    isReadied = true;
    isAvailable = true;
    isExpended = false;
  } else if (defaultReadiedAndAvailable && isExpended && !isReadied) {
    isReadied = true;
  }

  return {
    name: clean,
    type,
    isReadied,
    isAvailable,
    isExpended
  };
}

export function FormatManeuverStatePrefix(state: ManeuverStateUpdate): string {
  let prefix = '';
  if (state.isReadied) prefix += '[R]';
  if (state.isAvailable) prefix += '[A]';
  if (state.isExpended) prefix += '[X]';
  return prefix ? `${prefix} ` : '';
}

export interface ManeuverPrefixEdit {
  changed: boolean;
  deleteStart: number;
  deleteEndInclusive: number;
  insertIndex: number;
  insertText: string;
}

/**
 * Computes a surgical prefix-only edit for a maneuver line so Google Docs
 * updates only the leading [R]/[A]/[X] tag block without rewriting or risking
 * duplication of the maneuver name text.
 */
export function ComputeManeuverPrefixEdit(rawLine: string, state: ManeuverStateUpdate): ManeuverPrefixEdit {
  const indentMatch = rawLine.match(/^(\s*)/);
  const indentLen = indentMatch ? indentMatch[1].length : 0;
  const afterIndent = rawLine.slice(indentLen);
  const tagMatch = afterIndent.match(/^((?:\[[RAX]\])+\s*)/i);
  const oldPrefix = tagMatch ? tagMatch[1] : '';
  const newPrefix = FormatManeuverStatePrefix(state);

  if (oldPrefix === newPrefix) {
    return { changed: false, deleteStart: -1, deleteEndInclusive: -1, insertIndex: indentLen, insertText: '' };
  }

  return {
    changed: true,
    deleteStart: oldPrefix.length > 0 ? indentLen : -1,
    deleteEndInclusive: oldPrefix.length > 0 ? indentLen + oldPrefix.length - 1 : -1,
    insertIndex: indentLen,
    insertText: newPrefix
  };
}

export function FormatManeuverLineWithState(rawLine: string, state: ManeuverStateUpdate): string {
  const indentMatch = rawLine.match(/^(\s*)/);
  const indent = indentMatch ? indentMatch[1] : '';
  let body = rawLine.trim();
  body = body.replace(LEADING_STATE_TAGS_REGEX, '').trim();

  const prefix = FormatManeuverStatePrefix(state);
  return `${indent}${prefix}${body}`;
}

export function ParseManeuvers(character: ICharacter): ManeuverEntry[] {
  const sections: Array<{ lines: string[]; defaultReadied: boolean }> = [
    { lines: character.sectionLines['Stances and Maneuvers'] || [], defaultReadied: false },
    { lines: character.sectionLines['Readied Maneuvers'] || [], defaultReadied: true },
    { lines: character.sectionLines['Maneuvers'] || [], defaultReadied: false }
  ];

  const entries: ManeuverEntry[] = [];
  const seen = new Set<string>();

  sections.forEach(({ lines, defaultReadied }) => {
    lines.forEach(rawLine => {
      const parsed = ExtractManeuverFromLine(rawLine, defaultReadied);
      if (!parsed) return;

      if (parsed.type === 'Stance') {
        const stanceAction = findMatchingStanceAction(parsed.name);
        if (stanceAction && !character.actions.includes(stanceAction)) {
          character.actions.push(stanceAction);
        }
        return;
      }

      const key = parsed.name.toLowerCase();
      if (seen.has(key)) return;
      seen.add(key);

      // Backward compatibility: if legacy "(Expended)" status exists, honor it too
      if (character.HasStatus(`${parsed.name} (Expended)`)) {
        parsed.isExpended = true;
        parsed.isAvailable = false;
      }

      entries.push(parsed);
    });
  });

  return entries;
}
