import * as fs from 'fs';
import * as path from 'path';
import { Character } from '../../server/character/character';
import { getCharacterRep } from '../../server/character/character_rep';
import { OnRoundsElapsed, OnUseAction } from '../../server/character/character_manipulation';
import { CharacterError } from '../../server/character/character';

const TEMP_DIR = path.join(__dirname, 'test_character_sheets', 'temp');
const TEMP_FILE = path.join(TEMP_DIR, 'temp_custom_items_test.txt');

function buildSheet(battleGear: string[]): string[] {
  return [
    'TestHero',
    '(Human Fighter 5)',
    'Init: +2; Senses: Listen +0, Spot +0;',
    'BAb: +5; Grapple: +7; Hp: 40/40; Speed: 30 ft.',
    'Attack: +7 Longsword (1d8+2/19-20x2).',
    'AC: 12, Touch 12, Flat-footed 10.',
    'Saves: Fort +4; Ref +3; Will +1.',
    'Str: 14 (+2)',
    'Dex: 14 (+2)',
    'Con: 12 (+1)',
    'Int: 10 (+0)',
    'Wis: 10 (+0)',
    'Cha: 10 (+0)',
    'Statuses:',
    'Feats:',
    'Special Abilities:',
    'Racial Traits:',
    'Bonus Abilities:',
    'Flaws, Traits, Quirks:',
    'Skills:',
    'Tumble (Dex): 5',
    'Battle Gear:',
    ...battleGear,
    'Possessions:',
    'Personal Information'
  ];
}

describe('Minor Circlet of Blasting, Amulet of Natural Armor +1 and Intellect +2, Grey Elf Skirmisher Boots', () => {
  afterAll(() => {
    if (fs.existsSync(TEMP_FILE)) {
      fs.unlinkSync(TEMP_FILE);
    }
  });

  test('Minor circlet of blasting resolves weight 0, Head slot, and no parse warnings', () => {
    const char = new Character(buildSheet(['Minor circlet of blasting']), 'test-circlet');
    char.ParseCharacter();

    const circlet = char.battleGear.find(i => i.name === 'Minor circlet of blasting');
    expect(circlet).toBeDefined();
    expect(circlet!.isWeightKnown).toBe(true);
    expect(circlet!.weight).toBe(0);
    expect(circlet!.bodySlot).toBe('Head');
    expect(char.parseWarnings.some(w => w.includes('Minor circlet of blasting'))).toBe(false);
  });

  test('Amulet of Natural Armor +1 and Intellect +2 grants +1 Natural Armor AC and +2 Enhancement Int', () => {
    const char = new Character(buildSheet(['Amulet of Natural Armor +1 and Intellect +2']), 'test-amulet');
    char.ParseCharacter();

    const amulet = char.battleGear.find(i => i.name === 'Amulet of Natural Armor +1 and Intellect +2');
    expect(amulet).toBeDefined();
    expect(amulet!.bodySlot).toBe('Neck');
    expect(amulet!.isWeightKnown).toBe(true);
    expect(amulet!.weight).toBe(0);

    expect(char.ac.currentArmorClass).toBe(13); // 10 base + 2 Dex + 1 Natural Armor
    expect(char.abilities['Int'].currentScore).toBe(12); // 10 base + 2 Enhancement
  });

  test('Amulet of Natural Armor +1 and Wisdom +2 grants +1 Natural Armor AC and +2 Enhancement Wis', () => {
    const char = new Character(buildSheet(['Amulet of Natural Armor +1 and Wisdom +2']), 'test-amulet-wis');
    char.ParseCharacter();

    const amulet = char.battleGear.find(i => i.name === 'Amulet of Natural Armor +1 and Wisdom +2');
    expect(amulet).toBeDefined();
    expect(amulet!.bodySlot).toBe('Neck');
    expect(amulet!.isWeightKnown).toBe(true);
    expect(amulet!.weight).toBe(0);

    expect(char.ac.currentArmorClass).toBe(13); // 10 base + 2 Dex + 1 Natural Armor
    expect(char.abilities['Wis'].currentScore).toBe(12); // 10 base + 2 Enhancement
  });

  test('Grey Elf Skirmisher Boots grant standard-action Charge 2/day and track daily uses', () => {
    if (!fs.existsSync(TEMP_DIR)) {
      fs.mkdirSync(TEMP_DIR, { recursive: true });
    }
    fs.writeFileSync(TEMP_FILE, buildSheet(['Grey Elf Skirmisher Boots']).join('\n'), 'utf-8');

    const char = new Character(fs.readFileSync(TEMP_FILE, 'utf-8').split('\n'), TEMP_FILE);
    char.ParseCharacter();
    const rep = getCharacterRep(char);

    const boots = char.battleGear.find(i => i.name === 'Grey Elf Skirmisher Boots');
    expect(boots).toBeDefined();
    expect(boots!.bodySlot).toBe('Feet');
    expect(boots!.isWeightKnown).toBe(true);
    expect(boots!.weight).toBe(1);

    const actionMeta = rep.actionsMetadata?.['Charge (Grey Elf Skirmisher Boots)'] as any;
    expect(actionMeta).toBeDefined();
    expect(actionMeta!.actionType).toBe('standard');
    expect(actionMeta!.category).toBe('item');
    expect(actionMeta!.maxUses).toBe(2);
    expect(actionMeta!.usesRemaining).toBe(2);

    // 1st use
    const after1 = OnUseAction(TEMP_FILE, 'Charge (Grey Elf Skirmisher Boots)') as any;
    expect(after1 instanceof CharacterError).toBe(false);
    expect(after1.statuses.some((s: any) => s.name === 'Charge')).toBe(true);
    expect(after1.ac.currentScore).toBe(8); // 10 - 2 from Charge (non-Dex AC)
    expect(after1.actionsMetadata['Charge (Grey Elf Skirmisher Boots)'].usesRemaining).toBe(1);

    // Advance 1 round so Charge expires, then 2nd use
    OnRoundsElapsed(TEMP_FILE, 1);
    const after2 = OnUseAction(TEMP_FILE, 'Charge (Grey Elf Skirmisher Boots)') as any;
    expect(after2 instanceof CharacterError).toBe(false);
    expect(after2.actionsMetadata['Charge (Grey Elf Skirmisher Boots)'].usesRemaining).toBe(0);

    // Advance 1 round, 3rd use should be blocked
    OnRoundsElapsed(TEMP_FILE, 1);
    const after3 = OnUseAction(TEMP_FILE, 'Charge (Grey Elf Skirmisher Boots)');
    expect(after3 instanceof CharacterError).toBe(true);
  });
});
