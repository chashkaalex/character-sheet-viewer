import { Character } from '../../server/character/character';
import { getCharacterRep } from '../../server/character/character_rep';
import { setCharacterRep } from '../../client/ts/state';
import { updateTouchAttackDisplays } from '../../client/ts/dashboard/special_attacks';

function buildSheet(opts: {
  raceAndClass?: string;
  str?: string;
  dex?: string;
  statuses?: string[];
  feats?: string[];
  flaws?: string[];
}): string[] {
  return [
    'Touch Tester',
    'Testing touch attacks',
    '',
    `(${opts.raceAndClass || 'Human Fighter 4'})`,
    '',
    'Init: +2; Senses: Listen +0, Spot +0;',
    'BAb: +4; Grapple: +6; Hp: 30/30; Speed: 30 ft.',
    'Attack: +6 Longsword (1d8+2/19-20)',
    'AC: 15 (10 +2 Dex +3 Armor), Touch, Flat-footed',
    'Resistance: none',
    'Saves: Fort +4; Ref +2; Will +1.',
    `Str: ${opts.str || '14 (+2)'}`,
    `Dex: ${opts.dex || '16 (+3)'}`,
    'Con: 12 (+1)',
    'Int: 10 (0)',
    'Wis: 12 (+1)',
    'Cha: 10 (0)',
    'Action Points: 0',
    '',
    'Statuses:',
    ...(opts.statuses || []),
    '',
    'Feats:',
    ...(opts.feats || []),
    '',
    'Special Abilities:',
    '',
    'Racial Traits:',
    '',
    'Bonus Abilities:',
    '',
    'Flaws, Traits, Quirks:',
    ...(opts.flaws || []),
    '',
    'Skills:',
    'Concentration (Con): 4',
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

describe('Touch Attack Calculations (Melee Touch & Ranged Touch)', () => {
  test('computes base Melee Touch (BAB + Str + Size) and Ranged Touch (BAB + Dex + Size)', () => {
    const char = new Character(buildSheet({
      raceAndClass: 'Human Fighter 4', // BAB +4
      str: '16 (+3)',
      dex: '12 (+1)'
    }));
    char.ParseCharacter();
    expect(char.parseSuccess).toBe(true);

    expect(char.meleeTouchAttack.bonus).toBe(7); // 4 BAB + 3 Str
    expect(char.rangedTouchAttack.bonus).toBe(5); // 4 BAB + 1 Dex
    expect(char.meleeTouchAttack.state.rolzRollMessage).toBe('#d20+7 #Melee Touch');
    expect(char.rangedTouchAttack.state.rolzRollMessage).toBe('#d20+5 #Ranged Touch');
  });

  test('Weapon Finesse uses Dex for Melee Touch when Dex > Str', () => {
    const withoutFinesse = new Character(buildSheet({
      raceAndClass: 'Human Rogue 4', // BAB +3
      str: '10 (0)',
      dex: '18 (+4)'
    }));
    withoutFinesse.ParseCharacter();
    expect(withoutFinesse.meleeTouchAttack.bonus).toBe(3); // 3 BAB + 0 Str

    const withFinesse = new Character(buildSheet({
      raceAndClass: 'Human Rogue 4', // BAB +3
      str: '10 (0)',
      dex: '18 (+4)',
      feats: ['Weapon Finesse']
    }));
    withFinesse.ParseCharacter();
    expect(withFinesse.meleeTouchAttack.bonus).toBe(7); // 3 BAB + 4 Dex
    expect(withFinesse.meleeTouchAttack.string).toContain('Dex');
    expect(withFinesse.rangedTouchAttack.bonus).toBe(7); // 3 BAB + 4 Dex
  });

  test('applies Size attack modifier (+1 Small, -1 Large) rather than Grapple size bonus', () => {
    const halfling = new Character(buildSheet({
      raceAndClass: 'Halfling Wizard 4', // BAB +2, Small (+1 atk)
      str: '10 (0)',
      dex: '14 (+2)'
    }));
    halfling.ParseCharacter();
    expect(halfling.meleeTouchAttack.bonus).toBe(3); // 2 BAB + 0 Str + 1 Small
    expect(halfling.rangedTouchAttack.bonus).toBe(5); // 2 BAB + 2 Dex + 1 Small

    const enlarged = new Character(buildSheet({
      raceAndClass: 'Human Fighter 4', // BAB +4
      str: '14 (+2)', // Enlarge Person: +2 Str -> 16 (+3), -2 Dex -> 14 (+2), Large (-1 atk)
      dex: '16 (+3)',
      statuses: ['Enlarge Person: 1 rounds/10 rounds']
    }));
    enlarged.ParseCharacter();
    expect(enlarged.meleeTouchAttack.bonus).toBe(6); // 4 BAB + 3 Str - 1 Large
    expect(enlarged.rangedTouchAttack.bonus).toBe(5); // 4 BAB + 2 Dex - 1 Large
  });

  test('isolates global (Prayer), melee-only (Flanking), and ranged-only (Shaky) attack modifiers', () => {
    const char = new Character(buildSheet({
      raceAndClass: 'Human Fighter 4', // BAB +4
      str: '14 (+2)',
      dex: '16 (+3)',
      statuses: [
        'Prayer: 1 rounds/10 rounds',      // +1 attackBonus (both)
        'Flanking: 1 rounds/-1 rounds'     // +2 meleeAttackBonus (melee touch only)
      ],
      flaws: ['Shaky']                     // -2 rangedAttackBonus (ranged touch only)
    }));
    char.ParseCharacter();

    // Melee Touch: 4 BAB + 2 Str + 1 Prayer + 2 Flanking = 9
    expect(char.meleeTouchAttack.bonus).toBe(9);
    // Ranged Touch: 4 BAB + 3 Dex + 1 Prayer - 2 Shaky = 6
    expect(char.rangedTouchAttack.bonus).toBe(6);
  });

  test('Dashboard UI renders MELEE TOUCH and RANGED TOUCH pills with tooltips and Rolz rolls', () => {
    const makeEl = (id: string) => ({
      id,
      innerHTML: '',
      style: {} as Record<string, string>,
      dataset: {} as Record<string, string>,
      removeAttribute() { /* noop */ },
      addEventListener() { /* noop */ }
    });
    const elements: Record<string, any> = {
      meleeTouchBonus: makeEl('meleeTouchBonus'),
      rangedTouchBonus: makeEl('rangedTouchBonus')
    };

    const origDocument = (global as any).document;
    (global as any).document = {
      getElementById: (id: string) => elements[id] || null
    };

    try {
      const char = new Character(buildSheet({
        raceAndClass: 'Human Fighter 4',
        str: '16 (+3)',
        dex: '12 (+1)'
      }));
      char.ParseCharacter();
      const rep = getCharacterRep(char);
      setCharacterRep(rep);

      updateTouchAttackDisplays();

      expect(String(elements.meleeTouchBonus.innerHTML)).toBe('7');
      expect(elements.meleeTouchBonus.dataset.rolzRollMessage).toBe('#d20+7 #Melee Touch');
      expect(elements.meleeTouchBonus.dataset.tooltip).toContain('4 BAB');

      expect(String(elements.rangedTouchBonus.innerHTML)).toBe('5');
      expect(elements.rangedTouchBonus.dataset.rolzRollMessage).toBe('#d20+5 #Ranged Touch');
      expect(elements.rangedTouchBonus.dataset.tooltip).toContain('4 BAB');
    } finally {
      (global as any).document = origDocument;
    }
  });
});
