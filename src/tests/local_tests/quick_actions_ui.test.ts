import * as fs from 'fs';
import * as path from 'path';
import { setCharacterRep } from '../../client/ts/state';
import {
  getQuickActions,
  resolveQuickActionState,
  toggleQuickAction,
  removeQuickActionAt
} from '../../client/ts/dashboard/quick_actions';

describe('Dashboard Quick Actions UI logic & layout', () => {
  const originalDocument = (global as any).document;
  const originalLocalStorage = (global as any).localStorage;
  const originalGoogle = (global as any).google;
  let storageMap: Record<string, string> = {};
  let setPrefMock: jest.Mock;

  beforeEach(() => {
    storageMap = {};
    setPrefMock = jest.fn();
    (global as any).localStorage = {
      getItem: (k: string) => (k in storageMap ? storageMap[k] : null),
      setItem: (k: string, v: string) => {
        storageMap[k] = v;
      }
    };
    (global as any).google = {
      script: {
        run: {
          SetQuickActionsPreference: setPrefMock
        }
      }
    };
    (global as any).document = {
      getElementById: () => null
    };
  });

  afterEach(() => {
    (global as any).document = originalDocument;
    (global as any).localStorage = originalLocalStorage;
    (global as any).google = originalGoogle;
    setCharacterRep(null as any);
  });

  test('main.html places .dashboard-quick-actions-area between .dashboard-hp-area and .dashboard-combat-area', () => {
    const mainHtml = fs.readFileSync(
      path.resolve(__dirname, '../../client/html/main.html'),
      'utf8'
    );
    const hpIdx = mainHtml.indexOf('class="dashboard-hp-area"');
    const quickIdx = mainHtml.indexOf('class="dashboard-quick-actions-area"');
    const combatIdx = mainHtml.indexOf('class="dashboard-combat-area"');

    expect(hpIdx).toBeGreaterThan(-1);
    expect(quickIdx).toBeGreaterThan(hpIdx);
    expect(combatIdx).toBeGreaterThan(quickIdx);
  });

  test('resolves prepared spell slots dynamically (prefers unused normal slot, falls back to domain, disables at 0)', () => {
    setCharacterRep({
      docId: 'thror-doc',
      actions: ['Move', 'Total Defense'],
      statuses: [],
      spellCasting: {
        classSpellCastingData: [
          {
            className: 'Cleric',
            preparation: 'Prepared',
            preparedSpells: {
              '1': [
                { spell: 'Bless', used: true, isEmpty: false, isValid: true },
                { spell: 'Bless', used: false, isEmpty: false, isValid: true }
              ],
              '1 - domain': [
                { spell: 'Enlarge Person', used: false, isEmpty: false, isValid: true }
              ]
            }
          }
        ]
      }
    } as any);

    const blessState = resolveQuickActionState({
      kind: 'spell',
      casterClass: 'Cleric',
      spellName: 'Bless',
      level: '1'
    });
    expect(blessState.disabled).toBe(false);
    expect(blessState.badge).toBe('×1');
    expect(blessState.uiSlotData?.slot).toBe(1);
    expect(blessState.uiSlotData?.isDomain).toBe(false);

    const domainState = resolveQuickActionState({
      kind: 'spell',
      casterClass: 'Cleric',
      spellName: 'Enlarge Person',
      level: '1'
    });
    expect(domainState.disabled).toBe(false);
    expect(domainState.badge).toBe('×1');
    expect(domainState.uiSlotData?.isDomain).toBe(true);

    const unpreparedState = resolveQuickActionState({
      kind: 'spell',
      casterClass: 'Cleric',
      spellName: 'Shield of Faith',
      level: '1'
    });
    expect(unpreparedState.disabled).toBe(true);
    expect(unpreparedState.badge).toBe('×0');
  });

  test('resolves spontaneous spell slots and disables when level slots are exhausted', () => {
    setCharacterRep({
      docId: 'bess-doc',
      actions: ['Move', 'Total Defense'],
      statuses: [],
      spellCasting: {
        classSpellCastingData: [
          {
            className: 'Bard',
            preparation: 'Spontaneous',
            knownSpells: {
              '1': [{ spellName: 'Grease', isValid: true }],
              '3': [{ spellName: 'Haste', isValid: true }]
            },
            preparedSpells: {
              '1': [{ used: false }, { used: false }, { used: true }],
              '3': [{ used: true }]
            }
          }
        ]
      }
    } as any);

    const greaseState = resolveQuickActionState({
      kind: 'spell',
      casterClass: 'Bard',
      spellName: 'Grease',
      level: '1'
    });
    expect(greaseState.disabled).toBe(false);
    expect(greaseState.badge).toBe('2');
    expect(greaseState.uiSlotData?.preparation).toBe('Spontaneous');

    const hasteState = resolveQuickActionState({
      kind: 'spell',
      casterClass: 'Bard',
      spellName: 'Haste',
      level: '3'
    });
    expect(hasteState.disabled).toBe(true);
    expect(hasteState.badge).toBe('0');
  });

  test('allows removing pre-seeded Move and Total Defense down to [] and persists via RPC', () => {
    setCharacterRep({
      docId: 'dein-doc',
      actions: ['Move', 'Total Defense', 'Power Attack'],
      statuses: []
    } as any);

    expect(getQuickActions()).toEqual([
      { kind: 'action', name: 'Move' },
      { kind: 'action', name: 'Total Defense' }
    ]);

    removeQuickActionAt(0); // Remove Move
    expect(getQuickActions()).toEqual([{ kind: 'action', name: 'Total Defense' }]);

    removeQuickActionAt(0); // Remove Total Defense
    expect(getQuickActions()).toEqual([]);
    expect(setPrefMock).toHaveBeenLastCalledWith('dein-doc', []);

    // Pin Power Attack
    toggleQuickAction({ kind: 'action', name: 'Power Attack' });
    expect(getQuickActions()).toEqual([{ kind: 'action', name: 'Power Attack' }]);
  });
});
