import * as fs from 'fs';
import * as path from 'path';
import { CharacterError } from '../../server/character/character';
import { CharacterRep } from '../../server/character/character_rep';
import { ComputeManeuverPrefixEdit } from '../../server/character/maneuvers';
import {
  GetCharacterByDocId,
  OnToggleReadyManeuver,
  OnStartCombat,
  OnEndCombat,
  OnUseManeuver,
  OnRecoverManeuvers,
  OnRoundsElapsed
} from '../../server/character/character_manipulation';
import { adapter } from '../../server/character/adapter_selector';

const SHEETS_DIR = path.resolve(__dirname, 'test_character_sheets');
const TEMP_DIR = path.resolve(SHEETS_DIR, 'temp');

function writeTempSheet(prefix: string, content: string): string {
  if (!fs.existsSync(TEMP_DIR)) {
    fs.mkdirSync(TEMP_DIR, { recursive: true });
  }
  const filePath = path.join(TEMP_DIR, `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 7)}.txt`);
  fs.writeFileSync(filePath, content, 'utf8');
  return filePath;
}

describe('Maneuvers Combat Lifecycle: Inline [R]/[A]/[X] Tags & Combat Callbacks', () => {
  const tempFiles: string[] = [];

  afterEach(() => {
    jest.restoreAllMocks();
    while (tempFiles.length > 0) {
      const f = tempFiles.pop()!;
      if (fs.existsSync(f)) fs.unlinkSync(f);
    }
  });

  test('1. Pre-combat OnToggleReadyManeuver writes [R] inline, enforces Crusader maxReadied (5 at lvl 9), and does not bloat Statuses', () => {
    const naethanSrc = fs.readFileSync(path.join(SHEETS_DIR, 'naethan_test.txt'), 'utf8');
    const sheetPath = writeTempSheet('naethan_ready', naethanSrc);
    tempFiles.push(sheetPath);

    const char0 = GetCharacterByDocId(sheetPath);
    expect(char0 instanceof CharacterError).toBe(false);
    if (char0 instanceof CharacterError) return;
    expect(char0.maneuverLimits).toEqual({ maxReadied: 5, initialGranted: 3 });

    const toReady = [
      'Crusader\'s Strike',
      'Charging Minotaur',
      'Foehammer',
      'Mountain Hammer',
      'White Raven Tactics'
    ];
    let lastRep: CharacterRep | CharacterError = char0 as any;
    for (const m of toReady) {
      lastRep = OnToggleReadyManeuver(sheetPath, m);
      expect(lastRep instanceof CharacterError).toBe(false);
    }

    const rep = lastRep as CharacterRep;
    expect(rep.maneuvers!.filter(m => m.isReadied)).toHaveLength(5);
    // Zero maneuver entries in Statuses
    expect(rep.statuses.some(s => s.name.includes('Readied') || s.name.includes('Granted') || s.name.includes('Expended'))).toBe(false);

    // Inline [R] written directly in Stances and Maneuvers section
    const fileText = fs.readFileSync(sheetPath, 'utf8');
    expect(fileText).toContain('[R] Crusader\'s Strike (Strike)');
    expect(fileText).toContain('[R] White Raven Tactics (Boost)');

    // 6th ready attempt fails with maxReadied error
    const sixthRes = OnToggleReadyManeuver(sheetPath, 'Revitalizing Strike');
    expect(sixthRes instanceof CharacterError).toBe(true);

    // Toggling an already readied maneuver un-readies it
    const unreadyRes = OnToggleReadyManeuver(sheetPath, 'Charging Minotaur') as CharacterRep;
    expect(unreadyRes instanceof CharacterError).toBe(false);
    expect(unreadyRes.maneuvers!.filter(m => m.isReadied)).toHaveLength(4);
  });

  test('2. Crusader OnStartCombat rolls 3 of 5 readied via Rolz, grants 1/round on OnRoundsElapsed, auto-recovers, and OnEndCombat resets to [R]', () => {
    const naethanSrc = fs.readFileSync(path.join(SHEETS_DIR, 'naethan_test.txt'), 'utf8')
      .replace('Crusader\'s Strike (Strike),', '[R] Crusader\'s Strike (Strike),')
      .replace('Charging Minotaur (Strike),', '[R] Charging Minotaur (Strike),')
      .replace('Foehammer (Strike),', '[R] Foehammer (Strike),')
      .replace('Mountain Hammer (Strike),', '[R] Mountain Hammer (Strike),')
      .replace('White Raven Tactics (Boost),', '[R] White Raven Tactics (Boost),');
    const sheetPath = writeTempSheet('naethan_combat', naethanSrc);
    tempFiles.push(sheetPath);

    // Mock Rolz to always return roll result = 1 (deterministically picks first remaining withheld maneuver)
    const rolzSpy = jest.spyOn(adapter, 'PostRollToRolz').mockImplementation((_room, text) => {
      const m = text.match(/\[1d(\d+)\]/);
      const die = m ? m[1] : '1';
      return JSON.stringify({
        message: {
          content: {
            items: [{ type: 'dicemsg', result: 1, details: `1d${die} = 1` }]
          }
        }
      });
    });

    // Start combat -> Crusader callback rolls 1d5, 1d4, 1d3 and marks 3 as [R][A]
    const startRes = OnStartCombat(sheetPath);
    expect(startRes instanceof CharacterError).toBe(false);
    if (startRes instanceof CharacterError) return;

    const granted = startRes.maneuvers!.filter(m => m.isAvailable);
    const withheld = startRes.maneuvers!.filter(m => m.isReadied && !m.isAvailable && !m.isExpended);
    expect(granted).toHaveLength(3);
    expect(withheld).toHaveLength(2);
    expect(rolzSpy).toHaveBeenCalledWith('1jgtoswkc0', expect.stringContaining('[1d5]'), expect.any(String));
    expect(rolzSpy).toHaveBeenCalledWith('1jgtoswkc0', expect.stringContaining('[1d4]'), expect.any(String));
    expect(rolzSpy).toHaveBeenCalledWith('1jgtoswkc0', expect.stringContaining('[1d3]'), expect.any(String));
    // Verify inline [R][A] in file and zero maneuver statuses
    const fileAfterStart = fs.readFileSync(sheetPath, 'utf8');
    expect(fileAfterStart).toContain('[R][A]');
    expect(startRes.statuses.some(s => s.name.includes('Granted') || s.name.includes('Readied'))).toBe(false);

    // Cannot expend a Withheld maneuver
    const badUse = OnUseManeuver(sheetPath, withheld[0].name);
    expect(badUse instanceof CharacterError).toBe(true);

    // Can expend an Available maneuver -> becomes [R][X]
    const goodUse = OnUseManeuver(sheetPath, granted[0].name);
    expect(goodUse instanceof CharacterError).toBe(false);
    if (goodUse instanceof CharacterError) return;
    expect(goodUse.maneuvers!.find(m => m.name === granted[0].name)).toMatchObject({
      isReadied: true,
      isAvailable: false,
      isExpended: true
    });

    // Round 2: grants 1 of 2 remaining withheld (1d2) -> 1 withheld left
    const r2 = OnRoundsElapsed(sheetPath, 1) as CharacterRep;
    expect(r2.maneuvers!.filter(m => m.isReadied && !m.isAvailable && !m.isExpended)).toHaveLength(1);

    // Round 3: grants the final withheld maneuver -> 0 withheld left
    const r3 = OnRoundsElapsed(sheetPath, 1) as CharacterRep;
    expect(r3.maneuvers!.filter(m => m.isReadied && !m.isAvailable && !m.isExpended)).toHaveLength(0);

    // Round 4: withheld was empty -> auto-recovery resets all and draws fresh 3 granted, 2 withheld, 0 expended
    const r4 = OnRoundsElapsed(sheetPath, 1) as CharacterRep;
    expect(r4.maneuvers!.filter(m => m.isAvailable)).toHaveLength(3);
    expect(r4.maneuvers!.filter(m => m.isReadied && !m.isAvailable && !m.isExpended)).toHaveLength(2);
    expect(r4.maneuvers!.filter(m => m.isExpended)).toHaveLength(0);

    // Manual Recover Maneuvers on Crusader must also draw a fresh initialGranted hand (3 of 5), never making all 5 available
    const firstAvailR4 = r4.maneuvers!.find(m => m.isAvailable)!;
    OnUseManeuver(sheetPath, firstAvailR4.name);
    const manualRec = OnRecoverManeuvers(sheetPath) as CharacterRep;
    expect(manualRec.maneuvers!.filter(m => m.isAvailable)).toHaveLength(3);
    expect(manualRec.maneuvers!.filter(m => m.isReadied && !m.isAvailable && !m.isExpended)).toHaveLength(2);
    expect(manualRec.maneuvers!.filter(m => m.isExpended)).toHaveLength(0);

    // End battle -> clears [A] and [X], keeps all 5 [R] Readied intact!
    const endRes = OnEndCombat(sheetPath);
    expect(endRes instanceof CharacterError).toBe(false);
    if (endRes instanceof CharacterError) return;
    expect(endRes.maneuvers!.filter(m => m.isReadied)).toHaveLength(5);
    expect(endRes.maneuvers!.filter(m => m.isAvailable)).toHaveLength(0);
    expect(endRes.maneuvers!.filter(m => m.isExpended)).toHaveLength(0);
  });

  test('3. Warblade OnStartCombat marks all [R] maneuvers Available immediately, OnRecoverManeuvers restores [X] -> [A], and OnEndCombat resets to [R]', () => {
    const wbSheet = [
      'Reshar',
      '(Human Warblade 5)',
      'Init: +2; Senses: Listen +0, Spot +0;',
      'BAb: +5; Grapple: +8; Hp: 50/50; Speed: 30 ft.',
      'Attack: +8 Longsword.',
      'AC: 12, Touch 12, Flat-footed 10.',
      'Saves: Fort +4; Ref +2; Will +1.',
      'Str: 16 (+3)',
      'Dex: 14 (+2)',
      'Con: 14 (+2)',
      'Int: 14 (+2)',
      'Wis: 10 (+0)',
      'Cha: 10 (+0)',
      'Statuses:',
      'Feats:',
      'Special Abilities:',
      'Stances and Maneuvers:',
      '[R] Steel Wind (Strike),',
      '[R] Sudden Leap (Boost),',
      'Wall of Blades (Counter).',
      'Racial Traits:',
      'Bonus Abilities:',
      'Flaws, Traits, Quirks:',
      'Skills:',
      'Concentration (Con): 5',
      'Battle Gear:',
      'Longsword',
      'Possessions:',
      'Personal Information'
    ].join('\n');
    const sheetPath = writeTempSheet('warblade_combat', wbSheet);
    tempFiles.push(sheetPath);

    const startRes = OnStartCombat(sheetPath) as CharacterRep;
    expect(startRes instanceof CharacterError).toBe(false);
    expect(startRes.maneuvers!.find(m => m.name === 'Steel Wind')).toMatchObject({ isReadied: true, isAvailable: true, isExpended: false });
    expect(startRes.maneuvers!.find(m => m.name === 'Sudden Leap')).toMatchObject({ isReadied: true, isAvailable: true, isExpended: false });
    expect(startRes.maneuvers!.find(m => m.name === 'Wall of Blades')).toMatchObject({ isReadied: false, isAvailable: false, isExpended: false });

    const usedRes = OnUseManeuver(sheetPath, 'Steel Wind') as CharacterRep;
    expect(usedRes.maneuvers!.find(m => m.name === 'Steel Wind')).toMatchObject({ isReadied: true, isAvailable: false, isExpended: true });

    const recRes = OnRecoverManeuvers(sheetPath) as CharacterRep;
    expect(recRes.maneuvers!.find(m => m.name === 'Steel Wind')).toMatchObject({ isReadied: true, isAvailable: true, isExpended: false });

    const endRes = OnEndCombat(sheetPath) as CharacterRep;
    expect(endRes.maneuvers!.filter(m => m.isReadied)).toHaveLength(2);
    expect(endRes.maneuvers!.filter(m => m.isAvailable)).toHaveLength(0);
    expect(endRes.maneuvers!.filter(m => m.isExpended)).toHaveLength(0);
  });

  test('4. Client Rolz initiative roll routes through beginCombatWithInitiative so OnStartCombat fires', () => {
    const tooltipSrc = fs.readFileSync(
      path.join(__dirname, '../../client/ts/character/tooltip_rolz.ts'),
      'utf8'
    );
    const combatSrc = fs.readFileSync(
      path.join(__dirname, '../../client/ts/dashboard/combat.ts'),
      'utf8'
    );
    expect(tooltipSrc).toContain('beginCombatWithInitiative(');
    expect(tooltipSrc).not.toContain('enterCombat(');
    expect(combatSrc).toContain('export function beginCombatWithInitiative');
    expect(combatSrc).toContain('.OnStartCombat(characterRep.docId)');
  });

  test('5. ComputeManeuverPrefixEdit surgically updates only the leading tag prefix without touching the maneuver name', () => {
    const applyPrefixEdit = (raw: string, state: { isReadied: boolean; isAvailable: boolean; isExpended: boolean }) => {
      const edit = ComputeManeuverPrefixEdit(raw, state);
      if (!edit.changed) return raw;
      let text = raw;
      if (edit.deleteStart >= 0 && edit.deleteEndInclusive >= edit.deleteStart) {
        text = text.slice(0, edit.deleteStart) + text.slice(edit.deleteEndInclusive + 1);
      }
      if (edit.insertText) {
        text = text.slice(0, edit.insertIndex) + edit.insertText + text.slice(edit.insertIndex);
      }
      return text;
    };

    // Unmarked -> [R]
    expect(applyPrefixEdit('Foehammer (Strike),', { isReadied: true, isAvailable: false, isExpended: false }))
      .toBe('[R] Foehammer (Strike),');
    // [R] -> [R][A]
    expect(applyPrefixEdit('[R] Foehammer (Strike),', { isReadied: true, isAvailable: true, isExpended: false }))
      .toBe('[R][A] Foehammer (Strike),');
    // [R][A] -> [R][X]
    expect(applyPrefixEdit('[R][A] Foehammer (Strike),', { isReadied: true, isAvailable: false, isExpended: true }))
      .toBe('[R][X] Foehammer (Strike),');
    // [R][X] -> [R]
    expect(applyPrefixEdit('[R][X] Foehammer (Strike),', { isReadied: true, isAvailable: false, isExpended: false }))
      .toBe('[R] Foehammer (Strike),');
    // [R] -> unmarked
    expect(applyPrefixEdit('[R] Foehammer (Strike),', { isReadied: false, isAvailable: false, isExpended: false }))
      .toBe('Foehammer (Strike),');
    // No-op when unchanged
    expect(ComputeManeuverPrefixEdit('[R][A] Foehammer (Strike),', { isReadied: true, isAvailable: true, isExpended: false }).changed)
      .toBe(false);
  });
});
