import * as fs from 'fs';
import * as path from 'path';
import { Character, CharacterError } from '../../server/character/character';
import { OnUseAction } from '../../server/character/character_manipulation';

const TEMP_DIR = path.resolve(__dirname, 'test_character_sheets', 'temp');

function writeTempSheet(prefix: string, lines: string[]): string {
  if (!fs.existsSync(TEMP_DIR)) {
    fs.mkdirSync(TEMP_DIR, { recursive: true });
  }
  const filePath = path.join(TEMP_DIR, `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 7)}.txt`);
  fs.writeFileSync(filePath, lines.join('\n'), 'utf8');
  return filePath;
}

function buildFeatTestSheet(opts: {
  raceAndClass?: string;
  hp?: string;
  feats: string[];
  skills?: string[];
  weapons?: string[];
}): string[] {
  return [
    'FeatTester',
    `(${opts.raceAndClass || 'Human Fighter 6'})`,
    'Init: +2; Senses: Listen +0, Spot +0;',
    `BAb: +6; Grapple: +8; Hp: ${opts.hp || '50/50'}; Speed: 30 ft.`,
    'Attack: +8 Longsword.',
    'AC: 12, Touch 12, Flat-footed 10.',
    'Saves: Fort +5; Ref +4; Will +2.',
    'Str: 14 (+2)',
    'Dex: 14 (+2)',
    'Con: 12 (+1)',
    'Int: 10 (+0)',
    'Wis: 10 (+0)',
    'Cha: 12 (+1)',
    'Statuses:',
    'Feats:',
    ...opts.feats,
    'Special Abilities:',
    'Racial Traits:',
    'Bonus Abilities:',
    'Flaws, Traits, Quirks:',
    'Skills:',
    ...(opts.skills || ['Concentration (Con): 4', 'Diplomacy (Cha): 4']),
    'Battle Gear:',
    ...(opts.weapons || ['Longsword', 'Longbow']),
    'Possessions:',
    'Personal Information'
  ];
}

describe('Step 7.1: SRD Feats Audit & Mechanical Activation', () => {
  const tempFiles: string[] = [];

  afterEach(() => {
    while (tempFiles.length > 0) {
      const f = tempFiles.pop()!;
      if (fs.existsSync(f)) fs.unlinkSync(f);
    }
  });

  test('1. Lightning Reflexes (+2 Ref) and Improved Bull Rush (+4 Bull rush) apply with zero parse warnings', () => {
    const baseChar = new Character(buildFeatTestSheet({ feats: [] }));
    baseChar.ParseCharacter();

    const featChar = new Character(buildFeatTestSheet({
      feats: ['Lightning Reflexes,', 'Improved Bull Rush,']
    }));
    featChar.ParseCharacter();

    expect(featChar.saves.Ref.currentScore).toBe(baseChar.saves.Ref.currentScore + 2);
    expect((featChar.specialAttacks['Bull rush'] as any).bonus).toBe((baseChar.specialAttacks['Bull rush'] as any).bonus + 4);
    expect(featChar.parseWarnings).toEqual([]);
  });

  test('2. Parameterized Skill Focus (Concentration) and Skill Focus: Diplomacy each grant +3 Generic with zero warnings', () => {
    const baseChar = new Character(buildFeatTestSheet({ feats: [] }));
    baseChar.ParseCharacter();

    const featChar = new Character(buildFeatTestSheet({
      feats: ['Skill Focus (Concentration),', 'Skill Focus: Diplomacy,']
    }));
    featChar.ParseCharacter();

    const getSkill = (c: Character, name: string) => c.skills.find(s => s.name === name)!;
    expect(getSkill(featChar, 'Concentration').bonus).toBe(getSkill(baseChar, 'Concentration').bonus + 3);
    expect(getSkill(featChar, 'Diplomacy').bonus).toBe(getSkill(baseChar, 'Diplomacy').bonus + 3);
    expect(featChar.parseWarnings).toEqual([]);
  });

  test('3. Toughness (+3 HP, stackable) and Improved Toughness (+HD HP) increase hp.max with zero warnings', () => {
    const featChar = new Character(buildFeatTestSheet({
      raceAndClass: 'Human Fighter 5',
      hp: '40/40',
      feats: ['Toughness,', 'Toughness,', 'Improved Toughness,']
    }));
    featChar.ParseCharacter();

    // Base 40 + 3 (Toughness) + 3 (Toughness) + 5 (Improved Toughness at 5 HD) = 51
    expect(featChar.hp.max).toBe(51);
    expect(featChar.parseWarnings).toEqual([]);
  });

  test('4. Point Blank Shot and Dodge register toggleable free actions that buff ranged attacks/damage and Dodge AC', () => {
    const sheetPath = writeTempSheet('pbs_dodge', buildFeatTestSheet({
      feats: ['Point Blank Shot,', 'Dodge,', 'Mobility,', 'Manyshot,'],
      weapons: ['Longsword', 'Longbow']
    }));
    tempFiles.push(sheetPath);

    const char = new Character(fs.readFileSync(sheetPath, 'utf8').split('\n'), sheetPath);
    char.ParseCharacter();
    expect(char.parseWarnings).toEqual([]);
    expect(char.actions).toContain('Point Blank Shot (< 30 ft.)');
    expect(char.actions).toContain('Dodge (+1 AC vs Target)');
    expect(char.actions).toContain('Manyshot');

    const baseBow = char.weapons.find(w => w.name === 'Longbow')!;
    const baseSword = char.weapons.find(w => w.name === 'Longsword')!;
    const baseAc = char.ac.currentArmorClass;

    // Activate Point Blank Shot (< 30 ft.)
    const pbsRes = OnUseAction(sheetPath, 'Point Blank Shot (< 30 ft.)');
    expect(pbsRes instanceof CharacterError).toBe(false);
    if (pbsRes instanceof CharacterError) return;
    const pbsBow = pbsRes.weapons.find(w => w.name === 'Longbow')!;
    const pbsSword = pbsRes.weapons.find(w => w.name === 'Longsword')!;
    expect(pbsBow.attackBonus.bonus).toBe(baseBow.attackBonus.bonus + 1);
    expect(pbsBow.damageBonus.bonus).toBe(baseBow.damageBonus.bonus + 1);
    expect(pbsSword.attackBonus.bonus).toBe(baseSword.attackBonus.bonus);

    // Activate Dodge (+1 AC vs Target)
    const dodgeRes = OnUseAction(sheetPath, 'Dodge (+1 AC vs Target)');
    expect(dodgeRes instanceof CharacterError).toBe(false);
    if (dodgeRes instanceof CharacterError) return;
    expect(dodgeRes.ac.bonus).toBe(baseAc + 1);
  });

  test('5. Manyshot applies -4 ranged attack penalty at BAB +6 (2 arrows)', () => {
    const sheetPath = writeTempSheet('manyshot', buildFeatTestSheet({
      raceAndClass: 'Human Fighter 6',
      feats: ['Manyshot,'],
      weapons: ['Longbow']
    }));
    tempFiles.push(sheetPath);

    const char = new Character(fs.readFileSync(sheetPath, 'utf8').split('\n'), sheetPath);
    char.ParseCharacter();
    const baseBowAtk = char.weapons.find(w => w.name === 'Longbow')!.attackBonus.bonus;

    const msRes = OnUseAction(sheetPath, 'Manyshot');
    expect(msRes instanceof CharacterError).toBe(false);
    if (msRes instanceof CharacterError) return;
    const msBowAtk = msRes.weapons.find(w => w.name === 'Longbow')!.attackBonus.bonus;
    expect(msBowAtk).toBe(baseBowAtk - 4);
  });
});
