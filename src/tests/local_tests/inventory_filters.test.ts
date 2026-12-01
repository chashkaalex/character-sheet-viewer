import {
  filterItemsByType,
  INVENTORY_FILTER_GROUPS,
  renderFilterDropdown,
  SLOT_ICONS,
  updateFilterButtonAppearance,
  InventoryLeafFilter
} from '../../client/ts/character/inventory';
import { setCharacterRep } from '../../client/ts/state';
import { Armor, Item } from '../../server/character/gear/items/items';

function createMockElement(tagName: string = 'div'): any {
  const children: any[] = [];
  let _innerHTML = '';
  let _textContent = '';
  const classSet = new Set<string>();
  const el: any = {
    tagName: tagName.toUpperCase(),
    id: '',
    type: '',
    checked: false,
    indeterminate: false,
    className: '',
    title: '',
    style: {},
    dataset: {},
    children,
    classList: {
      add: (...cls: string[]) => cls.forEach(c => classSet.add(c)),
      remove: (...cls: string[]) => cls.forEach(c => classSet.delete(c)),
      contains: (c: string) => classSet.has(c)
    },
    appendChild: (child: any) => {
      children.push(child);
      return child;
    },
    get innerHTML() {
      return _innerHTML;
    },
    set innerHTML(val: string) {
      _innerHTML = val;
      children.length = 0;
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

describe('Battle Gear & Possessions Collapsible Slot-Level Checkbox Filters', () => {
  const originalDocument = (global as any).document;

  afterEach(() => {
    (global as any).document = originalDocument;
  });

  const allLeafFilters = INVENTORY_FILTER_GROUPS.flatMap(g => g.children.map(c => c.id));
  const wearablesLeafFilters = INVENTORY_FILTER_GROUPS.find(g => g.id === 'wearables')!.children.map(c => c.id);
  const consumablesLeafFilters = INVENTORY_FILTER_GROUPS.find(g => g.id === 'consumables')!.children.map(c => c.id);

  const sampleItems = [
    { name: 'Longsword', isWeapon: true, isShield: false, bodySlot: null, isPotion: false, isScroll: false },
    { name: 'Heavy Shield', isWeapon: true, isShield: true, bodySlot: null, isPotion: false, isScroll: false },
    { name: 'Cloak of Resistance +1', isWeapon: false, isShield: false, bodySlot: 'Shoulders', isPotion: false, isScroll: false },
    { name: 'Backpack', isWeapon: false, isShield: false, bodySlot: null, isPotion: false, isScroll: false },
    { name: 'Potion of Cure Light Wounds', isWeapon: false, isShield: false, bodySlot: null, isPotion: true, isScroll: false },
    { name: 'Scroll of Haste', isWeapon: false, isShield: false, bodySlot: null, isPotion: false, isScroll: true }
  ];

  test('Armor.state exposes isShield=true for shields and false for body armor/items', () => {
    const heavyShield = new Armor('Heavy Shield', 1, '');
    const fullPlate = new Armor('Full Plate', 1, '');
    const rope = new Item('Silk Rope', 1, '');

    expect(heavyShield.state.isShield).toBe(true);
    expect(fullPlate.state.isShield).toBe(false);
    expect(rope.state.isShield).toBe(false);
  });

  test('filterItemsByType separates weapons, shields, individual body slots, other, potions, and scrolls', () => {
    expect(filterItemsByType(sampleItems, new Set(allLeafFilters))).toHaveLength(6);

    expect(filterItemsByType(sampleItems, new Set<InventoryLeafFilter>(['shields'])).map(i => i.name)).toEqual([
      'Heavy Shield'
    ]);
    expect(filterItemsByType(sampleItems, new Set<InventoryLeafFilter>(['weapons'])).map(i => i.name)).toEqual([
      'Longsword'
    ]);
    expect(filterItemsByType(sampleItems, new Set<InventoryLeafFilter>(['slot:Shoulders'])).map(i => i.name)).toEqual([
      'Cloak of Resistance +1'
    ]);
    expect(filterItemsByType(sampleItems, new Set<InventoryLeafFilter>(['other'])).map(i => i.name)).toEqual([
      'Backpack'
    ]);
    expect(filterItemsByType(sampleItems, new Set(consumablesLeafFilters)).map(i => i.name)).toEqual([
      'Potion of Cure Light Wounds',
      'Scroll of Haste'
    ]);
    expect(filterItemsByType(sampleItems, new Set(wearablesLeafFilters)).map(i => i.name)).toEqual([
      'Longsword',
      'Heavy Shield',
      'Cloak of Resistance +1',
      'Backpack'
    ]);
  });

  test('updateFilterButtonAppearance reflects all, wearables, consumables, weapons, shields, slots, and custom states', () => {
    const btn = createMockElement('button');
    (global as any).document = {
      getElementById: (id: string) => (id === 'battleGearFilterBtn' ? btn : null)
    };

    updateFilterButtonAppearance('battleGear', new Set(allLeafFilters));
    expect(btn.textContent).toBe('🔽');

    updateFilterButtonAppearance('battleGear', new Set(wearablesLeafFilters));
    expect(btn.textContent).toBe('🧥');

    updateFilterButtonAppearance('battleGear', new Set(consumablesLeafFilters));
    expect(btn.textContent).toBe('⚗️');

    updateFilterButtonAppearance('battleGear', new Set<InventoryLeafFilter>(['shields']));
    expect(btn.textContent).toBe('🛡️');

    updateFilterButtonAppearance('battleGear', new Set<InventoryLeafFilter>(['weapons']));
    expect(btn.textContent).toBe('⚔');

    updateFilterButtonAppearance('battleGear', new Set<InventoryLeafFilter>(['slot:Shoulders']));
    expect(btn.textContent).toBe(SLOT_ICONS['Shoulders']);

    updateFilterButtonAppearance('battleGear', new Set<InventoryLeafFilter>(['weapons', 'potions']));
    expect(btn.textContent).toBe('🔍');
  });

  test('renderFilterDropdown renders All + collapsible Wearables (slots, weapons, shields, other) & Consumables', () => {
    const elements: Record<string, any> = {
      battleGearFilter: createMockElement('div'),
      battleGearFilterBtn: createMockElement('button'),
      battleGearList: createMockElement('div')
    };

    (global as any).document = {
      getElementById: (id: string) => elements[id] || null,
      createElement: (tag: string) => createMockElement(tag),
      createTextNode: (text: string) => ({ textContent: text })
    };

    setCharacterRep({ docId: 'test', battleGear: sampleItems, possessions: [] } as any);
    renderFilterDropdown('battleGear');

    const dropdown = elements.battleGearFilter;
    // Collapsed by default: All row + divider + Wearables group + Consumables group = 4 children
    expect(dropdown.children).toHaveLength(4);
    expect(dropdown.textContent).toContain('📦 All');
    expect(dropdown.textContent).toContain('🧥 Wearables');
    expect(dropdown.textContent).toContain('⚗️ Consumables');

    // Expand Wearables (children[2] is Wearables group row, children[2].children[0] is collapse button)
    const wearablesCollapseBtn = dropdown.children[2].children[0];
    wearablesCollapseBtn.onclick({ stopPropagation: () => {} });

    // Now 15 Wearables sub-rows (Weapons, Shields, 12 body slots, Other) are visible -> 4 + 15 = 19 children
    expect(elements.battleGearFilter.children).toHaveLength(19);
    expect(elements.battleGearFilter.textContent).toContain('⚔ Weapons');
    expect(elements.battleGearFilter.textContent).toContain('🛡️ Shields');
    Object.entries(SLOT_ICONS).forEach(([slotName, icon]) => {
      expect(elements.battleGearFilter.textContent).toContain(`${icon} ${slotName}`);
    });
    expect(elements.battleGearFilter.textContent).toContain('🎒 Other');

    // Uncheck Consumables group checkbox (last child at index 18)
    const consumablesCheckbox = elements.battleGearFilter.children[18].children[1].children[0];
    consumablesCheckbox.onchange();

    // Only Wearables remain selected -> filter button shows 🧥 and All checkbox becomes indeterminate
    expect(elements.battleGearFilterBtn.textContent).toBe('🧥');
    const allCheckbox = elements.battleGearFilter.children[0].children[0].children[0];
    expect(allCheckbox.checked).toBe(false);
    expect(allCheckbox.indeterminate).toBe(true);
  });
});
