import * as fs from 'fs';
import * as path from 'path';
import { Character, CharacterError } from '../../server/character/character';
import { ClassesData } from '../../server/classes_data/classes_general_data';
import {
  OnUseAction,
  OnRoundsElapsed,
  RemoveStatusFromCharacter
} from '../../server/character/character_manipulation';
import { CharacterRep, getCharacterRep } from '../../server/character/character_rep';

const TEMP_DIR = path.resolve(__dirname, 'test_character_sheets', 'temp');

function writeTempSheet(prefix: string, lines: string[]): string {
  if (!fs.existsSync(TEMP_DIR)) {
    fs.mkdirSync(TEMP_DIR, { recursive: true });
  }
  const filePath = path.join(TEMP_DIR, `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 7)}.txt`);
  fs.writeFileSync(filePath, lines.join('\n'), 'utf8');
  return filePath;
}

function buildClassTestSheet(opts: {
  name: string;
  raceAndClass: string;
  hp?: string;
  abilities?: { Str?: number; Dex?: number; Con?: number; Int?: number; Wis?: number; Cha?: number };
  specialAbilities?: string[];
  skills?: string[];
  battleGear?: string[];
  preparedSpells?: string[];
}): string[] {
  const ab = { Str: 16, Dex: 14, Con: 14, Int: 10, Wis: 12, Cha: 10, ...(opts.abilities || {}) };
  const mod = (v: number) => {
    const m = Math.floor((v - 10) / 2);
    return m >= 0 ? `+${m}` : `${m}`;
  };
  return [
    opts.name,
    `(${opts.raceAndClass})`,
    'Init: +2; Senses: Listen +0, Spot +0;',
    `BAb: +4; Grapple: +7; Hp: ${opts.hp || '40/40'}; Speed: 30 ft.`,
    'Attack: +7 Greatsword.',
    'AC: 15, Touch 12, Flat-footed 13.',
    'Saves: Fort +6; Ref +3; Will +2.',
    `Str: ${ab.Str} (${mod(ab.Str)})`,
    `Dex: ${ab.Dex} (${mod(ab.Dex)})`,
    `Con: ${ab.Con} (${mod(ab.Con)})`,
    `Int: ${ab.Int} (${mod(ab.Int)})`,
    `Wis: ${ab.Wis} (${mod(ab.Wis)})`,
    `Cha: ${ab.Cha} (${mod(ab.Cha)})`,
    'Statuses:',
    'Feats:',
    'Special Abilities:',
    ...(opts.specialAbilities || []),
    'Racial Traits:',
    'Bonus Abilities:',
    'Flaws, Traits, Quirks:',
    ...(opts.preparedSpells ? ['Prepared Spells:', ...opts.preparedSpells] : []),
    'Skills:',
    ...(opts.skills || ['Listen (Wis): 4', 'Spot (Wis): 4', 'Survival (Wis): 4', 'Bluff (Cha): 2', 'Sense Motive (Wis): 2']),
    'Battle Gear:',
    ...(opts.battleGear || ['Greatsword']),
    'Possessions:',
    'Personal Information'
  ];
}

describe('Step 6.2: Core Martial & Half-Caster Classes (Barbarian, Paladin, Ranger)', () => {
  const tempFiles: string[] = [];

  afterEach(() => {
    while (tempFiles.length > 0) {
      const f = tempFiles.pop()!;
      if (fs.existsSync(f)) fs.unlinkSync(f);
    }
  });

  test('ClassesData registers Barbarian, Paladin, and Ranger', () => {
    expect(ClassesData.has('Barbarian')).toBe(true);
    expect(ClassesData.has('Paladin')).toBe(true);
    expect(ClassesData.has('Ranger')).toBe(true);
  });

  describe('Barbarian', () => {
    test('Fast Movement grants +10 speed in Medium armor (not Heavy) and DR scales at lvl 7+', () => {
      // Level 4 Barbarian in Breastplate (Medium armor: 30 base - 10 armor + 10 Fast Movement = 30;
      // wait: in Light armor or unarmored: 30 + 10 = 40!)
      const unarmored = new Character(buildClassTestSheet({
        name: 'Krusk',
        raceAndClass: 'Human Barbarian 4',
        battleGear: ['Greataxe']
      }));
      unarmored.ParseCharacter();
      expect(unarmored.speed.currentScore).toBe(40);
      expect(unarmored.bab.currentScore).toBe(4);
      expect(unarmored.dr.currentScore).toBe(0);

      // In Heavy armor (Full Plate): Fast Movement does NOT apply (30 - 10 = 20)
      const heavy = new Character(buildClassTestSheet({
        name: 'Krusk Heavy',
        raceAndClass: 'Human Barbarian 4',
        battleGear: ['Full Plate', 'Greataxe']
      }));
      heavy.ParseCharacter();
      expect(heavy.speed.currentScore).toBe(20);

      // Level 10 Barbarian gets DR 2/-
      const lvl10 = new Character(buildClassTestSheet({
        name: 'Krusk 10',
        raceAndClass: 'Human Barbarian 10',
        battleGear: ['Greataxe']
      }));
      lvl10.ParseCharacter();
      expect(lvl10.dr.currentScore).toBe(2);
    });

    test('Rage applies +4 Str, +4 Con (+2 HP/HD), +2 Will, -2 AC for 3 + improved Con mod rounds, and applies Fatigued on expiration', () => {
      const sheetPath = writeTempSheet('barb_rage', buildClassTestSheet({
        name: 'Grog',
        raceAndClass: 'Human Barbarian 4',
        hp: '40/40',
        abilities: { Str: 16, Dex: 14, Con: 14, Int: 10, Wis: 10, Cha: 10 },
        battleGear: ['Greataxe']
      }));
      tempFiles.push(sheetPath);

      const rageRes = OnUseAction(sheetPath, 'Rage');
      expect(rageRes instanceof CharacterError).toBe(false);
      if (rageRes instanceof CharacterError) return;

      const rep = rageRes as CharacterRep;
      expect(rep.abilities.Str.currentScore).toBe(20); // 16 + 4
      expect(rep.abilities.Con.currentScore).toBe(18); // 14 + 4
      expect(rep.hp.current).toBe(48); // 40 + 2 * 4 HD
      expect(rep.hp.max).toBe(48);
      // Will: base 1 + 0 Wis + 2 Rage Morale = 3
      expect(rep.saves.Will.bonus).toBe(3);
      // AC: 10 + 2 Dex - 2 Rage = 10
      expect(rep.ac.bonus).toBe(10);

      // Duration: 3 + newly improved Con modifier (+4) = 7 rounds
      const rageStatus = rep.statuses.find(s => s.name === 'Rage');
      expect(rageStatus).toBeDefined();
      expect(rageStatus!.duration).toBe(7);

      // Advance 7 rounds -> Rage expires, HP reverts to 40/40, Fatigued is auto-applied!
      const afterExpire = OnRoundsElapsed(sheetPath, 7);
      expect(afterExpire instanceof CharacterError).toBe(false);
      if (afterExpire instanceof CharacterError) return;

      expect(afterExpire.statuses.some(s => s.name === 'Rage')).toBe(false);
      expect(afterExpire.statuses.some(s => s.name === 'Fatigued')).toBe(true);
      expect(afterExpire.hp.current).toBe(40);
      expect(afterExpire.hp.max).toBe(40);
      // Fatigued applies -2 Str and -2 Dex
      expect(afterExpire.abilities.Str.currentScore).toBe(14);
      expect(afterExpire.abilities.Dex.currentScore).toBe(12);
    });

    test('Level 17 Barbarian (Tireless Rage) does NOT become Fatigued when Rage ends', () => {
      const sheetPath = writeTempSheet('barb_tireless', buildClassTestSheet({
        name: 'Grog 17',
        raceAndClass: 'Human Barbarian 17',
        hp: '170/170',
        abilities: { Str: 18, Dex: 14, Con: 14, Int: 10, Wis: 10, Cha: 10 },
        battleGear: ['Greataxe']
      }));
      tempFiles.push(sheetPath);

      const rageRes = OnUseAction(sheetPath, 'Rage');
      expect(rageRes instanceof CharacterError).toBe(false);
      if (rageRes instanceof CharacterError) return;
      // Greater Rage at lvl 17: +6 Str, +6 Con
      expect(rageRes.abilities.Str.currentScore).toBe(24);
      expect(rageRes.abilities.Con.currentScore).toBe(20);

      const afterRemove = RemoveStatusFromCharacter(sheetPath, 'Rage');
      expect(afterRemove instanceof CharacterError).toBe(false);
      if (afterRemove instanceof CharacterError) return;
      expect(afterRemove.statuses.some(s => s.name === 'Fatigued')).toBe(false);
    });
  });

  describe('Paladin', () => {
    test('Divine Grace adds Cha mod to all saves, half-caster CL = level/2 at lvl 4+, and Smite Evil works', () => {
      const sheetPath = writeTempSheet('paladin6', buildClassTestSheet({
        name: 'Alhandra',
        raceAndClass: 'Human Paladin 6',
        abilities: { Str: 16, Dex: 12, Con: 14, Int: 10, Wis: 14, Cha: 16 },
        battleGear: ['Longsword']
      }));
      tempFiles.push(sheetPath);

      const char = new Character(fs.readFileSync(sheetPath, 'utf8').split('\n'), sheetPath);
      char.ParseCharacter();

      expect(char.bab.currentScore).toBe(6);
      // Saves: Paladin 6 base (5/2/2) + ability (2 Con / 1 Dex / 2 Wis) + 3 Cha Divine Grace
      expect(char.saves.Fort.bonus).toBe(10);
      expect(char.saves.Ref.bonus).toBe(6);
      expect(char.saves.Will.bonus).toBe(7);

      // Half-caster: CL = floor(6/2) = 3; Level 1 slots = 1 base + 1 Wis bonus = 2
      const palSpellData = char.spellCasting.GetSpellCasterClassData('Paladin');
      expect(palSpellData).not.toBeNull();
      expect(palSpellData!.level.currentScore).toBe(3);
      expect(palSpellData!.spellSlots[1]).toBe(2);

      // Smite Evil action adds +Cha (+3) melee attack and +Paladin level (+6) melee damage
      expect(char.actions).toContain('Smite Evil');
      expect(char.actions).toContain('Turn Undead');

      const smiteRes = OnUseAction(sheetPath, 'Smite Evil');
      expect(smiteRes instanceof CharacterError).toBe(false);
      if (smiteRes instanceof CharacterError) return;
      const longsword = smiteRes.weapons.find(w => w.name === 'Longsword')!;
      // Base: +6 BAB + 3 Str = +9; with Smite Evil: +9 + 3 Cha = +12
      expect(longsword.attackBonus.bonus).toBe(12);
      // Base dmg: +3 Str; with Smite Evil: +3 + 6 Paladin lvl = +9
      expect(longsword.damageBonus.bonus).toBe(9);
    });
  });

  describe('Ranger', () => {
    test('Level 6 Ranger gets virtual TWF + Improved TWF (2 off-hand attacks) without Dex 17, half-caster CL 3, and Favored Enemy toggle', () => {
      const sheetPath = writeTempSheet('ranger6', buildClassTestSheet({
        name: 'Soveliss',
        raceAndClass: 'Human Ranger 6',
        abilities: { Str: 16, Dex: 12, Con: 14, Int: 10, Wis: 14, Cha: 10 },
        battleGear: ['Longsword', 'Dagger']
      }));
      tempFiles.push(sheetPath);

      const char = new Character(fs.readFileSync(sheetPath, 'utf8').split('\n'), sheetPath);
      char.ParseCharacter();

      expect(char.bab.currentScore).toBe(6);
      expect(char.HasFeat('Two-Weapon Fighting')).toBe(true);
      expect(char.HasFeat('Improved Two-Weapon Fighting')).toBe(true);
      expect(char.HasFeat('Endurance')).toBe(true);
      expect(char.HasFeat('Track')).toBe(true);

      // TWF penalties with light off-hand (Dagger) should be -2/-2 and 2 off-hand attacks (Improved TWF)
      const rep = getCharacterRep(char);
      expect(rep.twf).not.toBeNull();
      expect(rep.twf!.hasTWF).toBe(true);
      expect(rep.twf!.hasImprovedTWF).toBe(true);
      const combo = rep.twf!.combinations.find(c =>
        rep.weapons[c.mainWeaponIndex].name === 'Longsword' &&
        rep.weapons[c.offWeaponIndex].name === 'Dagger'
      );
      expect(combo).toBeDefined();
      expect(combo!.mainPenalty).toBe(-2);
      expect(combo!.offPenalty).toBe(-2);
      const offSeq = rep.weapons[combo!.offWeaponIndex].fullAttack?.twfOff?.[combo!.mainWeaponIndex];
      expect(offSeq).toBeDefined();
      expect(offSeq!.attacks).toHaveLength(2);

      // Half-caster: CL = 3, Level 1 slots = 2 (1 base + 1 Wis)
      const rangerSpells = char.spellCasting.GetSpellCasterClassData('Ranger');
      expect(rangerSpells).not.toBeNull();
      expect(rangerSpells!.level.currentScore).toBe(3);
      expect(rangerSpells!.spellSlots[1]).toBe(2);

      // Favored Enemy toggle action (+4 at Ranger 6)
      expect(char.actions).toContain('Favored Enemy');
      const feRes = OnUseAction(sheetPath, 'Favored Enemy');
      expect(feRes instanceof CharacterError).toBe(false);
      if (feRes instanceof CharacterError) return;
      const longsword = feRes.weapons.find(w => w.name === 'Longsword')!;
      // Base +3 Str + 4 Favored Enemy = +7
      expect(longsword.damageBonus.bonus).toBe(7);
      const spotSkill = feRes.skills['Spot'];
      // 4 ranks + 2 Wis + 4 Favored Enemy = 10
      expect(spotSkill.bonus).toBe(10);
    });
  });
});
