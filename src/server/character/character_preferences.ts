const PINNED_SPECIAL_ATTACKS_PROP = 'pinnedSpecialAttacks';
const SKILL_FILTERS_PROP = 'skillFilters';
const SPELL_LAYOUTS_PROP = 'spellLayouts';
const QUICK_ACTIONS_PROP = 'quickActions';

export type SkillFilterMode = 'all' | 'trained' | 'active';
export type SpellLayoutMode = 'tabs' | 'list';
export type QuickActionEntry =
  | { kind: 'action'; name: string }
  | { kind: 'spell'; casterClass: string; spellName: string; level?: string };

export const DEFAULT_QUICK_ACTIONS: readonly QuickActionEntry[] = [
  { kind: 'action', name: 'Move' },
  { kind: 'action', name: 'Total Defense' }
];

const VALID_SKILL_FILTERS = new Set<SkillFilterMode>(['all', 'trained', 'active']);
const VALID_SPELL_LAYOUTS = new Set<SpellLayoutMode>(['tabs', 'list']);

export interface CharacterPreferences {
  pinnedSpecialAttack: string | null;
  skillFilter: SkillFilterMode | null;
  spellLayout: SpellLayoutMode | null;
  quickActions: QuickActionEntry[];
}

const ALL_PREF_KEYS = [
  PINNED_SPECIAL_ATTACKS_PROP,
  SKILL_FILTERS_PROP,
  SPELL_LAYOUTS_PROP,
  QUICK_ACTIONS_PROP
] as const;

let lastPropertiesServiceRef: unknown = null;
let rawPropsLoaded = false;
const parsedPrefCache = new Map<string, Record<string, any>>();

export function resetPreferencesCache(): void {
  rawPropsLoaded = false;
  parsedPrefCache.clear();
  lastPropertiesServiceRef = null;
}

function ensureCacheCurrent(): GoogleAppsScript.Properties.Properties | null {
  if (typeof PropertiesService === 'undefined') {
    resetPreferencesCache();
    return null;
  }
  if (PropertiesService !== lastPropertiesServiceRef) {
    rawPropsLoaded = false;
    parsedPrefCache.clear();
    lastPropertiesServiceRef = PropertiesService;
  }
  return PropertiesService.getUserProperties();
}

function parseJsonObject(raw: string | null | undefined): Record<string, any> {
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function readCachedPrefMap<T>(propKey: string): Record<string, T> {
  const userProps = ensureCacheCurrent();
  if (!userProps) {
    return {};
  }

  if (parsedPrefCache.has(propKey)) {
    return parsedPrefCache.get(propKey) as Record<string, T>;
  }

  // Batch-load all user preferences in a single GAS RPC when getProperties() is available
  if (!rawPropsLoaded && typeof userProps.getProperties === 'function') {
    rawPropsLoaded = true;
    try {
      const allProps = userProps.getProperties() || {};
      ALL_PREF_KEYS.forEach(key => {
        parsedPrefCache.set(key, parseJsonObject(allProps[key]));
      });
      if (parsedPrefCache.has(propKey)) {
        return parsedPrefCache.get(propKey) as Record<string, T>;
      }
    } catch {
      // Fall through to single-key lookup
    }
  }

  try {
    const parsed = parseJsonObject(userProps.getProperty(propKey));
    parsedPrefCache.set(propKey, parsed);
    return parsed as Record<string, T>;
  } catch {
    return {};
  }
}

function writeCachedPrefMap<T>(propKey: string, map: Record<string, T>): void {
  const userProps = ensureCacheCurrent();
  if (!userProps) return;
  parsedPrefCache.set(propKey, map);
  userProps.setProperty(propKey, JSON.stringify(map));
}

function readPreferenceMap(propKey: string): Record<string, string> {
  return readCachedPrefMap<string>(propKey);
}

function writePreferenceMap(propKey: string, map: Record<string, string>): void {
  writeCachedPrefMap<string>(propKey, map);
}

/**
 * Retrieves the pinned favorite special attack for a character from GAS UserProperties.
 */
export function getPinnedSpecialAttack(docId: string): string | null {
  if (!docId) return null;
  const map = readPreferenceMap(PINNED_SPECIAL_ATTACKS_PROP);
  return typeof map[docId] === 'string' ? map[docId] : null;
}

/**
 * Persists or clears the pinned favorite special attack for a character in GAS UserProperties.
 */
export function SetPinnedSpecialAttack(
  docId: string,
  attackName: string | null
): { success: boolean; pinnedSpecialAttack: string | null } {
  if (!docId || typeof PropertiesService === 'undefined') {
    return { success: false, pinnedSpecialAttack: null };
  }
  const map = readPreferenceMap(PINNED_SPECIAL_ATTACKS_PROP);
  const normalized = attackName ? String(attackName).trim() : null;
  if (normalized) {
    map[docId] = normalized;
  } else {
    delete map[docId];
  }
  writePreferenceMap(PINNED_SPECIAL_ATTACKS_PROP, map);
  return { success: true, pinnedSpecialAttack: normalized };
}

/**
 * Retrieves the preferred skill filter mode for a character from GAS UserProperties.
 */
export function getSkillFilterPreference(docId: string): SkillFilterMode | null {
  if (!docId) return null;
  const map = readPreferenceMap(SKILL_FILTERS_PROP);
  const val = map[docId] as SkillFilterMode | undefined;
  return val && VALID_SKILL_FILTERS.has(val) ? val : null;
}

/**
 * Persists the preferred skill filter mode for a character in GAS UserProperties.
 */
export function SetSkillFilterPreference(
  docId: string,
  mode: SkillFilterMode | string | null
): { success: boolean; skillFilter: SkillFilterMode | null } {
  if (!docId || typeof PropertiesService === 'undefined') {
    return { success: false, skillFilter: null };
  }
  const map = readPreferenceMap(SKILL_FILTERS_PROP);
  const normalized = mode ? String(mode).trim().toLowerCase() as SkillFilterMode : null;
  if (normalized && VALID_SKILL_FILTERS.has(normalized)) {
    map[docId] = normalized;
    writePreferenceMap(SKILL_FILTERS_PROP, map);
    return { success: true, skillFilter: normalized };
  }
  delete map[docId];
  writePreferenceMap(SKILL_FILTERS_PROP, map);
  return { success: true, skillFilter: null };
}

/**
 * Retrieves the preferred spell layout mode ('tabs' | 'list') for a character from GAS UserProperties.
 */
export function getSpellLayoutPreference(docId: string): SpellLayoutMode | null {
  if (!docId) return null;
  const map = readPreferenceMap(SPELL_LAYOUTS_PROP);
  const val = map[docId] as SpellLayoutMode | undefined;
  return val && VALID_SPELL_LAYOUTS.has(val) ? val : null;
}

/**
 * Persists the preferred spell layout mode ('tabs' | 'list') for a character in GAS UserProperties.
 */
export function SetSpellLayoutPreference(
  docId: string,
  mode: SpellLayoutMode | string | null
): { success: boolean; spellLayout: SpellLayoutMode | null } {
  if (!docId || typeof PropertiesService === 'undefined') {
    return { success: false, spellLayout: null };
  }
  const map = readPreferenceMap(SPELL_LAYOUTS_PROP);
  const normalized = mode ? String(mode).trim().toLowerCase() as SpellLayoutMode : null;
  if (normalized && VALID_SPELL_LAYOUTS.has(normalized)) {
    map[docId] = normalized;
    writePreferenceMap(SPELL_LAYOUTS_PROP, map);
    return { success: true, spellLayout: normalized };
  }
  delete map[docId];
  writePreferenceMap(SPELL_LAYOUTS_PROP, map);
  return { success: true, spellLayout: null };
}

function readQuickActionsMap(): Record<string, QuickActionEntry[]> {
  return readCachedPrefMap<QuickActionEntry[]>(QUICK_ACTIONS_PROP);
}

function writeQuickActionsMap(map: Record<string, QuickActionEntry[]>): void {
  writeCachedPrefMap<QuickActionEntry[]>(QUICK_ACTIONS_PROP, map);
}

export function quickActionKey(entry: QuickActionEntry): string {
  if (entry.kind === 'action') {
    return `action:${entry.name.trim().toLowerCase()}`;
  }
  return `spell:${entry.casterClass.trim().toLowerCase()}:${entry.spellName.trim().toLowerCase()}`;
}

export function sanitizeQuickActions(entries: unknown): QuickActionEntry[] {
  if (!Array.isArray(entries)) return [];
  const seen = new Set<string>();
  const result: QuickActionEntry[] = [];

  for (const raw of entries) {
    if (!raw || typeof raw !== 'object') continue;
    const item = raw as Record<string, unknown>;
    if (item.kind === 'action' && typeof item.name === 'string') {
      const name = item.name.trim();
      if (!name) continue;
      const entry: QuickActionEntry = { kind: 'action', name };
      const key = quickActionKey(entry);
      if (!seen.has(key)) {
        seen.add(key);
        result.push(entry);
      }
    } else if (
      item.kind === 'spell' &&
      typeof item.casterClass === 'string' &&
      typeof item.spellName === 'string'
    ) {
      const casterClass = item.casterClass.trim();
      const spellName = item.spellName.trim();
      if (!casterClass || !spellName) continue;
      const level = typeof item.level === 'string' && item.level.trim() ? item.level.trim() : undefined;
      const entry: QuickActionEntry = level
        ? { kind: 'spell', casterClass, spellName, level }
        : { kind: 'spell', casterClass, spellName };
      const key = quickActionKey(entry);
      if (!seen.has(key)) {
        seen.add(key);
        result.push(entry);
      }
    }
  }

  return result;
}

/**
 * Retrieves the Quick Actions list for a character from GAS UserProperties.
 * Pre-seeds with DEFAULT_QUICK_ACTIONS (Move, Total Defense) when never customized;
 * respects an explicitly saved empty array [] once customized.
 */
export function getQuickActionsPreference(docId: string): QuickActionEntry[] {
  if (!docId) {
    return DEFAULT_QUICK_ACTIONS.map(entry => ({ ...entry }));
  }
  const map = readQuickActionsMap();
  if (!Object.prototype.hasOwnProperty.call(map, docId)) {
    return DEFAULT_QUICK_ACTIONS.map(entry => ({ ...entry }));
  }
  return sanitizeQuickActions(map[docId]);
}

/**
 * Persists the Quick Actions list for a character in GAS UserProperties.
 */
export function SetQuickActionsPreference(
  docId: string,
  entries: QuickActionEntry[]
): { success: boolean; quickActions: QuickActionEntry[] } {
  const sanitized = sanitizeQuickActions(entries);
  if (!docId || typeof PropertiesService === 'undefined') {
    return { success: false, quickActions: sanitized };
  }
  const map = readQuickActionsMap();
  map[docId] = sanitized;
  writeQuickActionsMap(map);
  return { success: true, quickActions: sanitized };
}

/**
 * Retrieves all UI preferences for a character in a single batched UserProperties read.
 */
export function getCharacterPreferences(docId: string): CharacterPreferences {
  return {
    pinnedSpecialAttack: getPinnedSpecialAttack(docId),
    skillFilter: getSkillFilterPreference(docId),
    spellLayout: getSpellLayoutPreference(docId),
    quickActions: getQuickActionsPreference(docId)
  };
}
