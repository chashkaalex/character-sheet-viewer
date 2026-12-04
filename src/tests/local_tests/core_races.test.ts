import { Character } from '../../server/character/character';
import { RacesData } from '../../server/races_data/races_general_data';
import { calculateSpellSaveDc } from '../../server/character/spells';

function buildMinimalSheet(opts: {
  name: string;
  raceAndClass: string;
  abilities?: { Str?: number; Dex?: number; Con?: number; Int?: number; Wis?: number; Cha?: number };
  skills?: string[];
  weapons?: string[];
  spellsSection?: string[];
}): string[] {
  const ab = { Str: 10, Dex: 14, Con: 12, Int: 12, Wis: 10, Cha: 14, ...(opts.abilities || {}) };
  const mod = (v: number) => {
    const m = Math.floor((v - 10) / 2);
    return m >= 0 ? `+${m}` : `${m}`;
  };
  const lines: string[] = [
    opts.name,
    `(${opts.raceAndClass})`,
    'Init: +2; Senses: Listen +0, Spot +0;',
    'BAb: +0; Grapple: +0; Hp: 10/10; Speed: 30 ft.',
    'Attack: +0 Longsword.',
    'AC: 10, Touch 10, Flat-footed 10.',
    'Saves: Fort +0; Ref +0; Will +0.',
    `Str: ${ab.Str} (${mod(ab.Str)})`,
    `Dex: ${ab.Dex} (${mod(ab.Dex)})`,
    `Con: ${ab.Con} (${mod(ab.Con)})`,
    `Int: ${ab.Int} (${mod(ab.Int)})`,
    `Wis: ${ab.Wis} (${mod(ab.Wis)})`,
    `Cha: ${ab.Cha} (${mod(ab.Cha)})`,
    'Statuses:',
    'Feats:',
    'Special Abilities:',
    'Racial Traits:',
    'Bonus Abilities:',
    'Flaws, Traits, Quirks:',
    ...(opts.spellsSection || []),
    'Skills:',
    ...(opts.skills || []),
    'Battle Gear:',
    ...(opts.weapons || ['Longsword']),
    'Possessions:',
    'Personal Information'
  ];
  return lines;
}

describe('Step 6.1: Core PHB Races (Gnome, Halfling, Half-Orc)', () => {
  test('RacesData registers Gnome, Halfling, and Half-Orc', () => {
    expect(RacesData.has('Gnome')).toBe(true);
    expect(RacesData.has('Halfling')).toBe(true);
    expect(RacesData.has('Half-Orc')).toBe(true);
  });

  test('Halfling Rogue gets Small size scaling, speed 20, +1 Racial saves, and +2 Racial Climb/Jump/Move Silently/Listen', () => {
    const lines = buildMinimalSheet({
      name: 'Milo Tealeaf',
      raceAndClass: 'Halfling Rogue 1',
      abilities: { Str: 10, Dex: 16, Con: 12, Int: 12, Wis: 10, Cha: 10 },
      skills: [
        'Climb (Str): 2',
        'Jump (Str): 2',
        'Move Silently (Dex): 4',
        'Listen (Wis): 2',
        'Hide (Dex): 4'
      ],
      weapons: ['Longsword']
    });

    const char = new Character(lines, 'test-halfling');
    char.ParseCharacter();
    expect(char.race).toBe('Halfling');
    expect(char.size.currentSize.name).toBe('Small');
    expect(char.speed.currentScore).toBe(20);

    // AC: 10 base + 3 Dex + 1 Small size = 14
    expect(char.ac.currentArmorClass).toBe(14);

    // Saves: Rogue 1 base (0/2/0) + ability (1 Con, 3 Dex, 0 Wis) + 1 Racial all saves
    expect(char.saves.Fort.bonus).toBe(2);
    expect(char.saves.Ref.bonus).toBe(6);
    expect(char.saves.Will.bonus).toBe(1);

    // Grapple: 0 BAB + 0 Str - 4 Small size = -4
    expect((char.specialAttacks['Grapple'] as any).bonus).toBe(-4);

    // Weapon: Small Longsword steps down from 1d8 -> 1d6, +1 size to attack
    const longsword = char.weapons.find(w => w.name === 'Longsword');
    expect(longsword).toBeDefined();
    expect(longsword!.damage).toBe('1d6');
    expect(longsword!.attackBonus.bonus).toBe(1);

    // Skills: +2 Racial to Climb, Jump, Move Silently, Listen; +4 Size to Hide
    const getSkill = (n: string) => char.skills.find(s => s.name === n)!;
    expect(getSkill('Climb').bonus).toBe(2 + 0 + 2);
    expect(getSkill('Jump').bonus).toBe(2 + 0 + 2);
    expect(getSkill('Move Silently').bonus).toBe(4 + 3 + 2);
    expect(getSkill('Listen').bonus).toBe(2 + 0 + 2);
    expect(getSkill('Hide').bonus).toBe(4 + 3 + 4);
  });

  test('Gnome Bard gets Small size scaling, speed 20, +2 Listen, +2 Craft (alchemy), and +1 Illusion Save DC', () => {
    const lines = buildMinimalSheet({
      name: 'Boddynock',
      raceAndClass: 'Gnome Bard 2',
      abilities: { Str: 10, Dex: 14, Con: 14, Int: 14, Wis: 10, Cha: 16 },
      skills: [
        'Listen (Wis): 2',
        'Craft (alchemy) (Int): 3',
        'Hide (Dex): 2'
      ],
      spellsSection: [
        'Prepared Spells:',
        'Bard',
        'level 0: 3/3',
        'level 1: 1/1',
        'Spells Known:',
        'Bard',
        'level 1:',
        'Silent Image',
        'Grease'
      ]
    });

    const char = new Character(lines, 'test-gnome');
    char.ParseCharacter();
    expect(char.race).toBe('Gnome');
    expect(char.size.currentSize.name).toBe('Small');
    expect(char.speed.currentScore).toBe(20);

    const getSkill = (n: string) => char.skills.find(s => s.name === n)!;
    expect(getSkill('Listen').bonus).toBe(2 + 0 + 2);
    expect(getSkill('Craft (alchemy)').bonus).toBe(3 + 2 + 2);
    expect(getSkill('Hide').bonus).toBe(2 + 2 + 4);

    // Illusion spell Save DC gets +1 Racial bonus (10 + 1 lvl + 3 Cha + 1 Gnome = 15)
    // Non-illusion spell (Grease, Conjuration) stays 10 + 1 + 3 = 14
    const bardData = char.spellCasting.GetSpellCasterClassData('Bard')!;
    const illusionDc = calculateSpellSaveDc(char, bardData, 1, 'Silent Image');
    const conjurationDc = calculateSpellSaveDc(char, bardData, 1, 'Grease');
    expect(illusionDc.saveDc).toBe(15);
    expect(conjurationDc.saveDc).toBe(14);
  });

  test('Gnome without Craft (alchemy) in skills parses with zero warnings', () => {
    const lines = buildMinimalSheet({
      name: 'Nim',
      raceAndClass: 'Gnome Rogue 1',
      skills: ['Listen (Wis): 1']
    });
    const char = new Character(lines, 'test-gnome-no-craft');
    char.ParseCharacter();
    expect(char.race).toBe('Gnome');
    expect(char.parseWarnings).toEqual([]);
  });

  test('Half-Orc Fighter gets Medium size, speed 30, Darkvision 60 ft., and Orc Blood with zero warnings', () => {
    const lines = buildMinimalSheet({
      name: 'Krusk',
      raceAndClass: 'Half-Orc Fighter 1',
      abilities: { Str: 18, Dex: 12, Con: 14, Int: 8, Wis: 10, Cha: 8 },
      weapons: ['Greataxe']
    });

    const char = new Character(lines, 'test-half-orc');
    char.ParseCharacter();
    expect(char.race).toBe('Half-Orc');
    expect(char.size.currentSize.name).toBe('Medium');
    expect(char.speed.currentScore).toBe(30);
    expect(char.parseWarnings).toEqual([]);

    const specialTexts = char.Special.list.map((p: any) => String(p.description || '').toLowerCase());
    expect(specialTexts.some(d => d.includes('darkvision') && d.includes('60'))).toBe(true);
    expect(specialTexts.some(d => d.includes('orc blood'))).toBe(true);
  });
});
