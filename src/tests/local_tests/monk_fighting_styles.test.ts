import * as path from 'path';
import { Character } from '../../server/character/character';
import { GetCharacterByDocId } from '../../server/character/character_manipulation';
import { OpposedSpecialAttack } from '../../server/character/property';

function buildMonkSheet(opts: {
  monkLevel: number;
  specialAbilities?: string[];
  feats?: string[];
  skills?: string[];
  str?: string;
  dex?: string;
}): string[] {
  return [
    'Monk Tester',
    'A disciplined martial artist',
    '',
    `(Human Monk ${opts.monkLevel})`,
    '',
    'Init: +2; Senses: Listen +0, Spot +0;',
    'BAb: +4; Grapple: +6; Hp: 35/35; Speed: 30 ft.',
    'Attack: +6 Unarmed (1d8+2/X2)',
    'AC: 16 (10 +2 Dex +4 Wis), Touch, Flat-footed',
    'Resistance: none',
    'Saves: Fort +5; Ref +7; Will +9.',
    `Str: ${opts.str || '14 (+2)'}`,
    `Dex: ${opts.dex || '14 (+2)'}`,
    'Con: 12 (+1)',
    'Int: 10 (0)',
    'Wis: 18 (+4)',
    'Cha: 10 (0)',
    'Action Points: 0',
    '',
    'Statuses:',
    '',
    'Feats:',
    ...(opts.feats || []),
    '',
    'Special Abilities:',
    ...(opts.specialAbilities || []),
    '',
    'Racial Traits:',
    '',
    'Bonus Abilities:',
    '',
    'Flaws, Traits, Quirks:',
    '',
    'Skills:',
    ...(opts.skills || ['Balance (Dex): 9', 'Tumble (Dex): 4']),
    '',
    'Personal Information:',
    'Age: 25',
    '',
    'Battle Gear:',
    '',
    'Possessions:',
    ''
  ];
}

describe('Monk Fighting Styles (Unearthed Arcana, p. 52)', () => {
  const THROR_FILE_PATH = path.join(__dirname, 'test_character_sheets', 'thror_test.txt');

  test('Thror (Monk 6, Martial School (Hand and Foot)) gets +2 Balance and +4 Trip/Bull rush Defense stacking with Dwarf Stability', () => {
    const char = GetCharacterByDocId(THROR_FILE_PATH) as Character;
    expect(char.parseSuccess).toBe(true);

    // Balance: 9 ranks + Dex mod + 2 Fighting Style (Hand and Foot) + 2 Tumble synergy
    const balance = char.skills.find(s => s.name === 'Balance')!;
    expect(balance).toBeDefined();
    expect(balance.EffectsString).toContain('+2 (Fighting Style (Hand and Foot))');

    // Trip Defense: max(Str, Dex) + 4 Dwarf Stability + 4 Hand and Foot
    const trip = char.specialAttacks['Trip'] as OpposedSpecialAttack;
    expect(trip.defense.EffectsString).toContain('+4 (Dwarf)');
    expect(trip.defense.EffectsString).toContain('+4 (Hand and Foot)');
    expect(trip.offense.EffectsString).not.toContain('Hand and Foot');

    // Bull rush Defense: Str + 4 Dwarf Stability + 4 Hand and Foot
    const bullRush = char.specialAttacks['Bull rush'] as OpposedSpecialAttack;
    expect(bullRush.defense.EffectsString).toContain('+4 (Dwarf)');
    expect(bullRush.defense.EffectsString).toContain('+4 (Hand and Foot)');
    expect(bullRush.offense.EffectsString).not.toContain('Hand and Foot');

    // Existing feats on Thror's sheet are not duplicated
    const improvedTripCount = char.feats.filter(f => f.some(e => e.status === 'Improved Trip')).length;
    expect(improvedTripCount).toBe(1);
  });

  test('Hand and Foot gates Level 6 defense bonus on Monk level >= 6 and Balance >= 9 & Tumble >= 4', () => {
    // Monk 1: gets +2 Balance and Stunning Fist, NO Level 6 Trip/Bull rush defense bonus
    const monk1 = new Character(buildMonkSheet({
      monkLevel: 1,
      specialAbilities: ['Fighting Style (Hand and Foot)'],
      skills: ['Balance (Dex): 4', 'Tumble (Dex): 4']
    }));
    monk1.ParseCharacter();
    expect(monk1.skills.find(s => s.name === 'Balance')!.EffectsString).toContain('+2 (Fighting Style (Hand and Foot))');
    expect(monk1.HasFeat('Stunning Fist')).toBe(true);
    expect(monk1.HasFeat('Deflect Arrows')).toBe(false);
    expect(monk1.HasFeat('Improved Trip')).toBe(false);
    expect((monk1.specialAttacks['Trip'] as OpposedSpecialAttack).defense.currentScore).toBe(0);

    // Monk 6 with Balance 5 (below 9): gets bonus feats, NO Level 6 defense bonus
    const monk6LowBalance = new Character(buildMonkSheet({
      monkLevel: 6,
      specialAbilities: ['Fighting Style (Hand and Foot)'],
      skills: ['Balance (Dex): 5', 'Tumble (Dex): 4']
    }));
    monk6LowBalance.ParseCharacter();
    expect(monk6LowBalance.HasFeat('Stunning Fist')).toBe(true);
    expect(monk6LowBalance.HasFeat('Deflect Arrows')).toBe(true);
    expect(monk6LowBalance.HasFeat('Improved Trip')).toBe(true);
    expect((monk6LowBalance.specialAttacks['Trip'] as OpposedSpecialAttack).defense.currentScore).toBe(0);
    expect((monk6LowBalance.specialAttacks['Bull rush'] as OpposedSpecialAttack).defense.currentScore).toBe(0);

    // Monk 6 with Balance 9 & Tumble 4: unlocks +4 Trip (Defense) and +4 Bull rush (Defense)
    const monk6Qualified = new Character(buildMonkSheet({
      monkLevel: 6,
      specialAbilities: ['Fighting Style (Hand and Foot)'],
      skills: ['Balance (Dex): 9', 'Tumble (Dex): 4']
    }));
    monk6Qualified.ParseCharacter();
    expect((monk6Qualified.specialAttacks['Trip'] as OpposedSpecialAttack).defense.currentScore).toBe(4);
    expect((monk6Qualified.specialAttacks['Bull rush'] as OpposedSpecialAttack).defense.currentScore).toBe(4);
    // Improved Trip (+4) still applies on Offense only
    expect((monk6Qualified.specialAttacks['Trip'] as OpposedSpecialAttack).offense.currentScore).toBe(4);
  });

  test('Sleeping Tiger grants +2 Hide and virtual Weapon Finesse / Improved Initiative / Improved Sunder by Monk level', () => {
    const monk6 = new Character(buildMonkSheet({
      monkLevel: 6,
      str: '10 (0)',
      dex: '18 (+4)',
      specialAbilities: ['Martial School (Sleeping Tiger)'],
      skills: ['Hide (Dex): 9', 'Move Silently (Dex): 4']
    }));
    monk6.ParseCharacter();

    const hide = monk6.skills.find(s => s.name === 'Hide')!;
    expect(hide.EffectsString).toContain('+2 (Fighting Style (Sleeping Tiger))');
    expect(monk6.HasFeat('Weapon Finesse')).toBe(true);
    expect(monk6.HasFeat('Improved Initiative')).toBe(true);
    expect(monk6.HasFeat('Improved Sunder')).toBe(true);

    // Improved Initiative (+4) applied mechanically: +4 Dex + 4 Improved Initiative = 8
    expect(monk6.InitiativeBonus.currentScore).toBe(4);
    expect(monk6.InitiativeBonus.bonus).toBe(8);
    // Improved Sunder (+4) applied to Sunder Offense only
    const sunder = monk6.specialAttacks['Sunder'] as OpposedSpecialAttack;
    expect(sunder.offense.currentScore).toBe(4);
    expect(sunder.defense.currentScore).toBe(0);
  });
});
