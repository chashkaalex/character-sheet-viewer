import { ICharacter } from './icharacter';
import { ActionsData } from './actions/actions_effects';

export type ManeuverType = 'Strike' | 'Boost' | 'Counter' | 'Stance' | 'Maneuver';

export interface ManeuverEntry {
  name: string;
  type: ManeuverType;
  isExpended: boolean;
}

const MANEUVER_TYPE_REGEX = /\s*(?:\((Strike|Boost|Counter|Stance)\)|\[(Strike|Boost|Counter|Stance)\])\s*$/i;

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

export function ParseManeuvers(character: ICharacter): ManeuverEntry[] {
  const lines = [
    ...(character.sectionLines['Stances and Maneuvers'] || []),
    ...(character.sectionLines['Readied Maneuvers'] || []),
    ...(character.sectionLines['Maneuvers'] || [])
  ];
  const entries: ManeuverEntry[] = [];
  const seen = new Set<string>();

  lines.forEach(rawLine => {
    let clean = rawLine.trim().replace(/[,.]$/, '').trim();
    if (!clean) return;

    // Strip optional trailing description separated by en-dash/em-dash/spaced hyphen (e.g. "Iron Guard's Glare (Stance) - Enemies...")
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

    if (!clean) return;

    if (type === 'Stance') {
      const stanceAction = findMatchingStanceAction(clean);
      if (stanceAction && !character.actions.includes(stanceAction)) {
        character.actions.push(stanceAction);
      }
      return;
    }

    const key = clean.toLowerCase();
    if (seen.has(key)) return;
    seen.add(key);

    const isExpended = character.HasStatus(`${clean} (Expended)`);
    entries.push({
      name: clean,
      type,
      isExpended
    });
  });

  return entries;
}
