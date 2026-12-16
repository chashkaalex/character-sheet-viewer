import * as path from 'path';
import { Character } from '../../server/character/character';
import { GetCharacterByDocId, GetCharacterRepByDocId } from '../../server/character/character_manipulation';
import { OpposedSpecialAttack } from '../../server/character/property';
import { CharacterRep } from '../../server/character/character_rep';
import { setCharacterRep } from '../../client/ts/state';
import { onSpecialAttackChange, populateSpecialAttackDropdown } from '../../client/ts/dashboard/special_attacks';

function buildCharacterLines(opts: {
  raceAndClass?: string;
  str?: string;
  dex?: string;
  wis?: string;
  cha?: string;
  feats?: string[];
  flaws?: string[];
  skills?: string[];
  gear?: string[];
}): string[] {
  return [
    'Test Hero',
    'A test character',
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
    `Dex: ${opts.dex || '14 (+2)'}`,
    'Con: 12 (+1)',
    'Int: 10 (0)',
    `Wis: ${opts.wis || '12 (+1)'}`,
    `Cha: ${opts.cha || '14 (+2)'}`,
    'Action Points: 0',
    '',
    'Statuses:',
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
    ...(opts.skills || ['Bluff (Cha): 4', 'Sense Motive (Wis): 3']),
    '',
    'Personal Information:',
    'Age: 25',
    '',
    'Battle Gear:',
    ...(opts.gear || []),
    '',
    'Possessions:',
    ''
  ];
}

describe('Special Attacks: D&D 3.5e Offensive vs. Defensive Mechanics', () => {
  const DEIN_FILE_PATH = path.join(__dirname, 'test_character_sheets', 'dein_test.txt');

  test('Dein: Improved Trip is offense-only, Improved Grapple is both, Shield Ward/Stability/Stout are defense-only', () => {
    const char = GetCharacterByDocId(DEIN_FILE_PATH) as Character;
    expect(char.parseSuccess).toBe(true);

    const trip = char.specialAttacks['Trip'] as OpposedSpecialAttack;
    const grapple = char.specialAttacks['Grapple'] as OpposedSpecialAttack;
    const bullRush = char.specialAttacks['Bull rush'] as OpposedSpecialAttack;
    const overrun = char.specialAttacks['Overrun'] as OpposedSpecialAttack;
    const disarm = char.specialAttacks['Disarm'] as OpposedSpecialAttack;

    // Trip: Offense = +6 Str + 4 Improved Trip = 10
    // Defense = +6 max(Str, Dex) + 4 Dwarf Stability + 7 Shield Ward = 17 (no Improved Trip!)
    expect(trip.bonus).toBe(10);
    expect(trip.offense.EffectsString).toContain('+4 (Improved Trip)');
    expect(trip.offense.EffectsString).not.toContain('Shield Ward');
    expect(trip.offense.EffectsString).not.toContain('Dwarf');
    expect(trip.defense.EffectsString).toContain('+4 (Dwarf)');
    expect(trip.defense.EffectsString).toContain('+7 (Shield Ward)');
    expect(trip.defense.EffectsString).not.toContain('Improved Trip');
    expect(trip.defenseBonus).toBe(17);

    // Grapple: Offense = BAB(9) - Tower Shield(2) + Str(6) + Improved Grapple(4) = 17
    // Defense = 17 + 7 Shield Ward = 24
    expect(grapple.bonus).toBe(17);
    expect(grapple.offense.EffectsString).toContain('+4 (Improved Grapple)');
    expect(grapple.offense.EffectsString).not.toContain('Shield Ward');
    expect(grapple.defense.EffectsString).toContain('+4 (Improved Grapple)');
    expect(grapple.defense.EffectsString).toContain('+7 (Shield Ward)');
    expect(grapple.defenseBonus).toBe(24);

    // Bull rush: Offense = +6 Str = 6; Defense = +6 Str + 4 Dwarf Stability + 2 Stout + 7 Shield Ward = 19
    expect(bullRush.bonus).toBe(6);
    expect(bullRush.defense.EffectsString).toContain('+4 (Dwarf)');
    expect(bullRush.defense.EffectsString).toContain('+2 (Stout)');
    expect(bullRush.defense.EffectsString).toContain('+7 (Shield Ward)');
    expect(bullRush.defenseBonus).toBe(19);

    // Overrun: Offense = +6 Str = 6; Defense = +6 Str + 2 Stout + 7 Shield Ward = 15 (Dwarf Stability does NOT apply to Overrun)
    expect(overrun.bonus).toBe(6);
    expect(overrun.defense.EffectsString).toContain('+2 (Stout)');
    expect(overrun.defense.EffectsString).toContain('+7 (Shield Ward)');
    expect(overrun.defense.EffectsString).not.toContain('Dwarf');
    expect(overrun.defenseBonus).toBe(15);

    // Disarm: Offense = 0; Defense = +7 Shield Ward = 7
    expect(disarm.bonus).toBe(0);
    expect(disarm.defenseBonus).toBe(7);
  });

  test('Trip and Overrun defense use max(Str, Dex) per PHB pp. 157-158', () => {
    const char = new Character(buildCharacterLines({
      raceAndClass: 'Elf Rogue 4',
      str: '8 (-1)',
      dex: '18 (+4)'
    }));
    char.ParseCharacter();
    expect(char.parseSuccess).toBe(true);

    const trip = char.specialAttacks['Trip'] as OpposedSpecialAttack;
    const overrun = char.specialAttacks['Overrun'] as OpposedSpecialAttack;
    const bullRush = char.specialAttacks['Bull rush'] as OpposedSpecialAttack;

    // Offense uses Str (-1), Defense for Trip & Overrun uses Dex (+4)
    expect(trip.bonus).toBe(-1);
    expect(trip.defenseBonus).toBe(4);
    expect(trip.defense.string).toContain('Dex');

    expect(overrun.bonus).toBe(-1);
    expect(overrun.defenseBonus).toBe(4);

    // Bull rush always uses Str on both offense and defense
    expect(bullRush.bonus).toBe(-1);
    expect(bullRush.defenseBonus).toBe(-1);
  });

  test('Lightweight flaw penalizes defense only (-4 to resist Bull rush, Grapple, Overrun, Trip) and Improved Sunder buffs offense only', () => {
    const char = new Character(buildCharacterLines({
      feats: ['Improved Sunder'],
      flaws: ['Lightweight']
    }));
    char.ParseCharacter();
    expect(char.parseSuccess).toBe(true);

    const trip = char.specialAttacks['Trip'] as OpposedSpecialAttack;
    const bullRush = char.specialAttacks['Bull rush'] as OpposedSpecialAttack;
    const overrun = char.specialAttacks['Overrun'] as OpposedSpecialAttack;
    const grapple = char.specialAttacks['Grapple'] as OpposedSpecialAttack;
    const sunder = char.specialAttacks['Sunder'] as OpposedSpecialAttack;

    expect(trip.bonus).toBe(2);
    expect(trip.defenseBonus).toBe(-2);
    expect(bullRush.bonus).toBe(2);
    expect(bullRush.defenseBonus).toBe(-2);
    expect(overrun.bonus).toBe(2);
    expect(overrun.defenseBonus).toBe(-2);
    expect(grapple.bonus).toBe(6); // BAB 4 + Str 2
    expect(grapple.defenseBonus).toBe(2); // 6 - 4 Lightweight

    expect(sunder.bonus).toBe(4);
    expect(sunder.defenseBonus).toBe(0);
  });

  test('Feint computes Bluff (Offense) vs Sense Motive + BAB (Defense)', () => {
    const char = new Character(buildCharacterLines({
      raceAndClass: 'Human Fighter 4',
      wis: '12 (+1)',
      cha: '14 (+2)',
      skills: ['Bluff (Cha): 5', 'Sense Motive (Wis): 3']
    }));
    char.ParseCharacter();
    expect(char.parseSuccess).toBe(true);

    const feint = char.specialAttacks['Feint'] as OpposedSpecialAttack;
    // Bluff = 5 ranks + 2 Cha = 7
    expect(feint.bonus).toBe(7);
    // Sense Motive (3 ranks + 1 Wis = 4) + BAB (4) = 8
    expect(feint.defenseBonus).toBe(8);
  });

  test('Dashboard UI renders ATTACK and RESIST pills for opposed special attacks and single BONUS pill for non-opposed ones', () => {
    const makeEl = (tag: string, id?: string) => {
      const attrs: Record<string, string> = {};
      const classes = new Set<string>();
      const el: any = {
        tagName: tag.toUpperCase(),
        id: id || '',
        value: '',
        textContent: '',
        innerHTML: '',
        title: '',
        style: {} as Record<string, string>,
        dataset: {} as Record<string, string>,
        options: [] as any[],
        selectedIndex: 0,
        children: [] as any[],
        appendChild(child: any) {
          this.children.push(child);
          if (child.tagName === 'OPTION') this.options.push(child);
          return child;
        },
        setAttribute(k: string, v: string) { attrs[k] = v; },
        getAttribute(k: string) { return attrs[k] ?? null; },
        removeAttribute(k: string) { delete attrs[k]; },
        addEventListener() { /* noop */ },
        classList: {
          toggle(c: string, force?: boolean) {
            if (force === undefined) {
              if (classes.has(c)) classes.delete(c); else classes.add(c);
            } else if (force) {
              classes.add(c);
            } else {
              classes.delete(c);
            }
          },
          contains(c: string) { return classes.has(c); }
        }
      };
      return el;
    };

    const elements: Record<string, any> = {
      specialAttackSelect: makeEl('select', 'specialAttackSelect'),
      pinSpecialAttackBtn: makeEl('button', 'pinSpecialAttackBtn'),
      specialAttackBonusLabel: makeEl('label', 'specialAttackBonusLabel'),
      specialAttackBonus: makeEl('span', 'specialAttackBonus'),
      specialAttackDefenseItem: makeEl('div', 'specialAttackDefenseItem'),
      specialAttackDefenseBonus: makeEl('span', 'specialAttackDefenseBonus')
    };
    elements.specialAttackBonusLabel.textContent = 'BONUS';
    elements.specialAttackDefenseItem.style.display = 'none';

    const origDocument = (global as any).document;
    (global as any).document = {
      getElementById: (id: string) => elements[id] || null,
      createElement: (tag: string) => makeEl(tag),
      body: null
    };

    try {
      const rep = GetCharacterRepByDocId(DEIN_FILE_PATH) as CharacterRep;
      setCharacterRep(rep);
      populateSpecialAttackDropdown();

      // Select Trip (opposed)
      elements.specialAttackSelect.value = 'Trip';
      onSpecialAttackChange();
      expect(elements.specialAttackBonusLabel.textContent).toBe('ATTACK');
      expect(String(elements.specialAttackBonus.innerHTML)).toBe('10');
      expect(elements.specialAttackDefenseItem.style.display).not.toBe('none');
      expect(String(elements.specialAttackDefenseBonus.innerHTML)).toBe(String(rep.specialAttacks.Trip.defense.bonus));
      expect(elements.specialAttackBonus.dataset.rolzRollMessage).toContain('#Trip (Offense)');
      expect(elements.specialAttackDefenseBonus.dataset.rolzRollMessage).toContain('#Trip (Defense)');

      // Select Aid another (non-opposed)
      elements.specialAttackSelect.value = 'Aid another';
      onSpecialAttackChange();
      expect(elements.specialAttackBonusLabel.textContent).toBe('BONUS');
      expect(elements.specialAttackDefenseItem.style.display).toBe('none');
    } finally {
      (global as any).document = origDocument;
    }
  });
});
