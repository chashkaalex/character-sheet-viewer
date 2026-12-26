import {
  DEFAULT_QUICK_ACTIONS,
  getCharacterPreferences,
  getQuickActionsPreference,
  SetQuickActionsPreference,
  sanitizeQuickActions,
  QuickActionEntry
} from '../../server/character/character_preferences';

describe('Quick Actions server preferences (UserProperties)', () => {
  const originalPropertiesService = (global as any).PropertiesService;
  let store: Record<string, string> = {};

  beforeEach(() => {
    store = {};
    (global as any).PropertiesService = {
      getUserProperties: () => ({
        getProperty: (key: string) => (key in store ? store[key] : null),
        setProperty: (key: string, val: string) => {
          store[key] = val;
        }
      })
    };
  });

  afterEach(() => {
    (global as any).PropertiesService = originalPropertiesService;
  });

  test('pre-seeds with Move and Total Defense when never customized', () => {
    const entries = getQuickActionsPreference('doc-new');
    expect(entries).toEqual([
      { kind: 'action', name: 'Move' },
      { kind: 'action', name: 'Total Defense' }
    ]);
    expect(entries).toEqual(DEFAULT_QUICK_ACTIONS);
  });

  test('persists explicit empty array [] without reverting to defaults', () => {
    const res = SetQuickActionsPreference('doc-empty', []);
    expect(res.success).toBe(true);
    expect(res.quickActions).toEqual([]);

    const reloaded = getQuickActionsPreference('doc-empty');
    expect(reloaded).toEqual([]);
  });

  test('persists mixed actions and spells and deduplicates case-insensitively', () => {
    const input: QuickActionEntry[] = [
      { kind: 'action', name: 'Total Defense' },
      { kind: 'action', name: 'total defense' },
      { kind: 'spell', casterClass: 'Cleric', spellName: 'Cure Light Wounds', level: '1' },
      { kind: 'spell', casterClass: 'cleric', spellName: 'cure light wounds', level: '1' },
      { kind: 'spell', casterClass: 'Beguiler', spellName: 'Haste', level: '3' }
    ];

    const res = SetQuickActionsPreference('doc-1', input);
    expect(res.success).toBe(true);
    expect(res.quickActions).toEqual([
      { kind: 'action', name: 'Total Defense' },
      { kind: 'spell', casterClass: 'Cleric', spellName: 'Cure Light Wounds', level: '1' },
      { kind: 'spell', casterClass: 'Beguiler', spellName: 'Haste', level: '3' }
    ]);

    expect(getQuickActionsPreference('doc-1')).toEqual(res.quickActions);
    // Other characters still get defaults
    expect(getQuickActionsPreference('doc-2')).toEqual(DEFAULT_QUICK_ACTIONS);
  });

  test('sanitizeQuickActions drops malformed or blank entries', () => {
    const sanitized = sanitizeQuickActions([
      null,
      'invalid',
      { kind: 'action', name: '   ' },
      { kind: 'spell', casterClass: 'Cleric', spellName: '' },
      { kind: 'action', name: 'Power Attack' }
    ]);
    expect(sanitized).toEqual([{ kind: 'action', name: 'Power Attack' }]);
  });

  test('getCharacterPreferences batches all preferences into a single getProperties() read and caches JSON.parse', () => {
    const getPropertiesMock = jest.fn(() => ({
      pinnedSpecialAttacks: JSON.stringify({ 'doc-batch': 'Trip' }),
      skillFilters: JSON.stringify({ 'doc-batch': 'trained' }),
      spellLayouts: JSON.stringify({ 'doc-batch': 'list' }),
      quickActions: JSON.stringify({ 'doc-batch': [{ kind: 'action', name: 'Total Defense' }] })
    }));
    const getPropertyMock = jest.fn();

    (global as any).PropertiesService = {
      getUserProperties: () => ({
        getProperties: getPropertiesMock,
        getProperty: getPropertyMock,
        setProperty: jest.fn()
      })
    };

    const first = getCharacterPreferences('doc-batch');
    const second = getCharacterPreferences('doc-batch');

    expect(first).toEqual({
      pinnedSpecialAttack: 'Trip',
      skillFilter: 'trained',
      spellLayout: 'list',
      quickActions: [{ kind: 'action', name: 'Total Defense' }]
    });
    expect(second).toEqual(first);
    expect(getPropertiesMock).toHaveBeenCalledTimes(1);
    expect(getPropertyMock).not.toHaveBeenCalled();
  });
});
