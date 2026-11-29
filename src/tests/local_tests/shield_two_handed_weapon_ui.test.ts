import { Character } from '../../server/character/character';
import { getCharacterRep } from '../../server/character/character_rep';
import { setCharacterRep } from '../../client/ts/state';
import { onWeaponChange, populateWeaponDropdown } from '../../client/ts/dashboard/weapons';

function createMockElement(tagName: string = 'div'): any {
  const children: any[] = [];
  let _innerHTML = '';
  let _textContent = '';
  const classSet = new Set<string>();
  const el: any = {
    tagName: tagName.toUpperCase(),
    id: '',
    value: '',
    style: {},
    dataset: {},
    options: [],
    className: '',
    title: '',
    removeAttribute: () => {},
    addEventListener: () => {},
    classList: {
      add: (...cls: string[]) => cls.forEach(c => classSet.add(c)),
      remove: (...cls: string[]) => cls.forEach(c => classSet.delete(c)),
      contains: (c: string) => classSet.has(c)
    },
    appendChild: (child: any) => {
      children.push(child);
      if (tagName.toLowerCase() === 'select' && child.tagName === 'OPTION') {
        el.options.push(child);
      }
      return child;
    },
    get innerHTML() {
      if (_innerHTML) return _innerHTML;
      return children.map(c => c.textContent || '').join('');
    },
    set innerHTML(val: string) {
      _innerHTML = val;
      children.length = 0;
      if (tagName.toLowerCase() === 'select') {
        el.options = [];
      }
    },
    get textContent() {
      if (_textContent) return _textContent;
      return children.map(c => c.textContent || '').join('');
    },
    set textContent(val: string) {
      _textContent = val;
    }
  };
  return el;
}

describe('Shield vs Bow / Two-Handed Weapon Blocking', () => {
  const originalDocument = (global as any).document;

  afterEach(() => {
    (global as any).document = originalDocument;
  });

  function buildCharWithGear(battleGear: string[]) {
    const lines = [
      'Test Archer',
      '(Human Fighter 5)',
      'Init: +3; Senses: Listen +0, Spot +0;',
      'BAb: +5; Grapple: +7; Hp: 40/40; Speed: 30 ft.',
      'Attack: +7 Longsword (1d8+2/19-20x2).',
      'AC: 13, Touch 13, Flat-footed 10.',
      'Saves: Fort +4; Ref +4; Will +1.',
      'Str: 14 (+2)',
      'Dex: 16 (+3)',
      'Con: 12 (+1)',
      'Int: 10 (+0)',
      'Wis: 10 (+0)',
      'Cha: 10 (+0)',
      'Statuses:',
      'Feats:',
      'Combat Expertise',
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
    const char = new Character(lines, 'test-shield-bow');
    char.ParseCharacter();
    return getCharacterRep(char);
  }

  test('server marks bows and two-handed melee weapons as requiresTwoHands and detects non-buckler shields', () => {
    const repWithHeavyShield = buildCharWithGear([
      'Composite Longbow (+2 Str)',
      'Greatsword',
      'Longsword',
      'Heavy Shield'
    ]);

    expect(repWithHeavyShield.blockingShieldName).toBe('Heavy Shield');
    const bow = repWithHeavyShield.weapons.find(w => w.name.includes('Composite Longbow'));
    const greatsword = repWithHeavyShield.weapons.find(w => w.name === 'Greatsword');
    const longsword = repWithHeavyShield.weapons.find(w => w.name === 'Longsword');

    expect(bow?.requiresTwoHands).toBe(true);
    expect(greatsword?.requiresTwoHands).toBe(true);
    expect(longsword?.requiresTwoHands).toBe(false);
  });

  test('buckler does not set blockingShieldName', () => {
    const repWithBuckler = buildCharWithGear([
      'Longbow',
      'Buckler'
    ]);

    expect(repWithBuckler.blockingShieldName).toBeNull();
    const bow = repWithBuckler.weapons.find(w => w.name === 'Longbow');
    expect(bow?.requiresTwoHands).toBe(true);
  });

  test('client disables attack/damage display and shows explanation when bow or two-handed weapon is selected with a shield', () => {
    const elements: Record<string, any> = {
      weaponSelect: createMockElement('select'),
      offHandSelect: createMockElement('select'),
      offHandRow: createMockElement('div'),
      weaponCombinedStats: createMockElement('div'),
      offHandStats: createMockElement('div'),
      twfToggleRow: createMockElement('div'),
      attacksOfOpportunity: createMockElement('span')
    };

    (global as any).document = {
      getElementById: (id: string) => elements[id] || null,
      createElement: (tag: string) => createMockElement(tag),
      querySelectorAll: () => []
    };

    const rep = buildCharWithGear([
      'Longbow',
      'Greatsword',
      'Longsword',
      'Heavy Shield'
    ]);
    setCharacterRep(rep);
    populateWeaponDropdown();

    const bowIdx = rep.weapons.findIndex(w => w.name === 'Longbow');
    const greatswordIdx = rep.weapons.findIndex(w => w.name === 'Greatsword');
    const longswordIdx = rep.weapons.findIndex(w => w.name === 'Longsword');

    // Select Longbow -> blocked
    elements.weaponSelect.value = String(bowIdx);
    onWeaponChange();
    expect(elements.weaponCombinedStats.textContent).toBe('Cannot use Longbow when Heavy Shield is used.');
    expect(elements.weaponCombinedStats.innerHTML).not.toContain('Attack:');
    expect(elements.attacksOfOpportunity.dataset.rolzRollMessage).toBeUndefined();

    // Select Greatsword -> blocked
    elements.weaponSelect.value = String(greatswordIdx);
    onWeaponChange();
    expect(elements.weaponCombinedStats.textContent).toBe('Cannot use Greatsword when Heavy Shield is used.');
    expect(elements.weaponCombinedStats.innerHTML).not.toContain('Attack:');
    expect(elements.attacksOfOpportunity.dataset.rolzRollMessage).toBeUndefined();

    // Select Longsword -> allowed
    elements.weaponSelect.value = String(longswordIdx);
    onWeaponChange();
    expect(elements.weaponCombinedStats.innerHTML).toContain('Attack:');
    expect(elements.weaponCombinedStats.innerHTML).toContain('Damage:');
  });
});
