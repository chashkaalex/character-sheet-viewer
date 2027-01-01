import * as fs from 'fs';
import * as path from 'path';
import { Character } from '../../server/character/character';
import { getCharacterRep } from '../../server/character/character_rep';
import { setCharacterRep } from '../../client/ts/state';
import {
  onFullAttackToggle,
  onWeaponChange,
  populateWeaponDropdown,
  sortFullAttackElements
} from '../../client/ts/dashboard/weapons';

function createMockElement(id = '', tag = 'div'): any {
  const el: any = {
    id,
    tagName: tag.toUpperCase(),
    value: '',
    innerHTML: '',
    textContent: '',
    className: '',
    style: {},
    dataset: {},
    options: [],
    children: [],
    classList: {
      _set: new Set<string>(),
      add(...cls: string[]) { cls.forEach(c => this._set.add(c)); },
      remove(...cls: string[]) { cls.forEach(c => this._set.delete(c)); },
      toggle(c: string, force?: boolean) {
        if (force === undefined) {
          if (this._set.has(c)) { this._set.delete(c); return false; }
          this._set.add(c); return true;
        }
        if (force) this._set.add(c); else this._set.delete(c);
        return force;
      },
      contains(c: string) { return this._set.has(c); }
    },
    appendChild(child: any) {
      this.children.push(child);
      if (tag === 'select' && child.tagName === 'OPTION') {
        this.options.push(child);
      }
      return child;
    },
    removeAttribute: jest.fn(),
    addEventListener: jest.fn()
  };
  return el;
}

describe('Full Attack UI Rendering & Roll All', () => {
  test('Thror with Unarmed + Show Full renders multiple .multi-atk-span elements with rolzRollMessage', () => {
    const filePath = path.join(__dirname, 'test_character_sheets', 'thror_test.txt');
    const lines = fs.readFileSync(filePath, 'utf8').split(/\r?\n/);
    const char = new Character(lines, filePath);
    char.ParseCharacter();
    const rep = getCharacterRep(char);
    rep.docId = 'thror_full_attack_ui';
    setCharacterRep(rep);

    const elements = new Map<string, any>();
    const weaponSelect = createMockElement('weaponSelect', 'select');
    const offHandSelect = createMockElement('offHandSelect', 'select');
    const weaponCombinedStats = createMockElement('weaponCombinedStats', 'span');
    const offHandRow = createMockElement('offHandRow', 'div');
    const offHandStats = createMockElement('offHandStats', 'span');
    const twfToggleRow = createMockElement('twfToggleRow', 'div');
    const attacksOfOpportunity = createMockElement('attacksOfOpportunity', 'span');

    [weaponSelect, offHandSelect, weaponCombinedStats, offHandRow, offHandStats, twfToggleRow, attacksOfOpportunity]
      .forEach(e => elements.set(e.id, e));

    // Track dynamically created spans when innerHTML is assigned
    Object.defineProperty(weaponCombinedStats, 'innerHTML', {
      get() { return this._html || ''; },
      set(val: string) {
        this._html = val;
        const matches = [...val.matchAll(/id="(weaponFullAtk\d+|weaponDmgValue|weaponCritValue|weaponWarningBadge)"/g)];
        matches.forEach(m => {
          if (!elements.has(m[1])) {
            elements.set(m[1], createMockElement(m[1], 'span'));
          }
        });
      }
    });

    (global as any).document = {
      getElementById: (id: string) => elements.get(id) ?? null,
      createElement: (tag: string) => createMockElement('', tag),
      body: { contains: () => true }
    };

    try {
      populateWeaponDropdown();
      onFullAttackToggle({ checked: true } as HTMLInputElement);

      const unarmed = rep.weapons.find((w: any) => w.name === 'Unarmed');
      expect(unarmed.fullAttack.normal.attacks.length).toBeGreaterThan(1);

      const atkSpans = Array.from(elements.entries())
        .filter(([id]) => id.startsWith('weaponFullAtk'))
        .map(([, el]) => el);

      expect(atkSpans.length).toBe(unarmed.fullAttack.normal.attacks.length);
      atkSpans.forEach(span => {
        expect(span.dataset.rolzRollMessage).toBeTruthy();
        expect(span.dataset.tooltip).toBeTruthy();
      });
    } finally {
      onFullAttackToggle({ checked: false } as HTMLInputElement);
      delete (global as any).document;
    }
  });

  test('Azim TWF + Show Full keeps both hands visible with pill layout, half-Str off-hand dmg, and descending roll order', () => {
    const filePath = path.join(__dirname, 'test_character_sheets', 'azim_test.txt');
    const lines = fs.readFileSync(filePath, 'utf8').split(/\r?\n/);
    const char = new Character(lines, filePath);
    char.ParseCharacter();
    const rep = getCharacterRep(char);
    rep.docId = 'azim_twf_full_attack_ui';
    setCharacterRep(rep);

    const elements = new Map<string, any>();
    const weaponSelect = createMockElement('weaponSelect', 'select');
    const offHandSelect = createMockElement('offHandSelect', 'select');
    const weaponCombinedStats = createMockElement('weaponCombinedStats', 'span');
    const offHandRow = createMockElement('offHandRow', 'div');
    const offHandStats = createMockElement('offHandStats', 'span');
    const twfToggleRow = createMockElement('twfToggleRow', 'div');
    const attacksOfOpportunity = createMockElement('attacksOfOpportunity', 'span');

    [weaponSelect, offHandSelect, weaponCombinedStats, offHandRow, offHandStats, twfToggleRow, attacksOfOpportunity]
      .forEach(e => elements.set(e.id, e));

    const trackIds = (target: any) => {
      Object.defineProperty(target, 'innerHTML', {
        get() { return this._html || ''; },
        set(val: string) {
          this._html = val;
          const matches = [...val.matchAll(/id="([^"]+)"/g)];
          matches.forEach(m => {
            if (!elements.has(m[1])) {
              elements.set(m[1], createMockElement(m[1], 'span'));
            }
          });
        }
      });
    };
    trackIds(weaponCombinedStats);
    trackIds(offHandStats);

    (global as any).document = {
      getElementById: (id: string) => elements.get(id) ?? null,
      createElement: (tag: string) => createMockElement('', tag),
      body: { contains: () => true }
    };

    try {
      populateWeaponDropdown();
      const ancestralIdx = rep.weapons.findIndex((w: any) => w.name.includes('Ancestral Great Scimitar'));
      expect(ancestralIdx).toBeGreaterThanOrEqual(0);
      weaponSelect.value = String(ancestralIdx);
      onWeaponChange();

      // Auto-selects Great Scimitar +1 as best off-hand for Azim (hasTWF = true)
      const mainWeapon = rep.weapons[parseInt(weaponSelect.value, 10)];
      const offWeapon = rep.weapons[parseInt(offHandSelect.value, 10)];
      expect(mainWeapon.name).toContain('Ancestral Great Scimitar');
      expect(offWeapon.name).toBe('Great Scimitar +1');

      onFullAttackToggle({ checked: true } as HTMLInputElement);

      // Off-hand row stays visible in TWF Full Attack mode (grid display: contents)
      expect(offHandRow.style.display).toBe('contents');

      // Unified high-to-low sorted attack list with MH / OH hand badges in mainStats
      expect(weaponCombinedStats.innerHTML).toContain('twf-unified-atk-group');
      const renderedOrder = [...weaponCombinedStats.innerHTML.matchAll(/id="(twf(?:Main|Off)Atk\d+)"/g)].map(m => m[1]);
      expect(renderedOrder).toEqual([
        'twfMainAtk0',
        'twfOffAtk0',
        'twfMainAtk1',
        'twfOffAtk1',
        'twfMainAtk2'
      ]);
      expect(weaponCombinedStats.innerHTML).toContain('+21<span class="twf-hand-tag twf-hand-mh">MH</span>');
      expect(weaponCombinedStats.innerHTML).toContain('+20<span class="twf-hand-tag twf-hand-oh">OH</span>');
      expect(weaponCombinedStats.innerHTML).toContain('+16<span class="twf-hand-tag twf-hand-mh">MH</span>');
      expect(weaponCombinedStats.innerHTML).toContain('+15<span class="twf-hand-tag twf-hand-oh">OH</span>');
      expect(weaponCombinedStats.innerHTML).toContain('+11<span class="twf-hand-tag twf-hand-mh">MH</span>');

      // Compact Main + Off Damage, Crit, and toggles (show full + Roll All) rendered together in offHandStats
      expect(offHandStats.innerHTML).toContain('1d8 + 13');
      expect(offHandStats.innerHTML).toContain('1d8 + 11');
      expect(offHandStats.innerHTML).toContain('18-20X2');
      expect(offHandStats.innerHTML).toContain('fullAttackToggle');
      expect(offHandStats.innerHTML).toContain('roll-all-attacks-btn');

      // Roll All descending bonus order matches DOM order
      const allAtkSpans = Array.from(elements.entries())
        .filter(([id]) => id.startsWith('twfMainAtk') || id.startsWith('twfOffAtk'))
        .map(([, el]) => el);
      expect(allAtkSpans.length).toBe(5);
      const sorted = sortFullAttackElements(allAtkSpans);
      expect(sorted.map(el => `${el.id}:${el.dataset.attackBonus}`)).toEqual([
        'twfMainAtk0:21',
        'twfOffAtk0:20',
        'twfMainAtk1:16',
        'twfOffAtk1:15',
        'twfMainAtk2:11'
      ]);
    } finally {
      onFullAttackToggle({ checked: false } as HTMLInputElement);
      delete (global as any).document;
    }
  });

  test('Sheet [*] and [**] markers select preferred main-hand and off-hand weapons automatically', () => {
    const filePath = path.join(__dirname, 'test_character_sheets', 'azim_test.txt');
    const lines = fs.readFileSync(filePath, 'utf8').split(/\r?\n/).map(line => {
      if (line.startsWith('Ancestral Great Scimitar +2')) return `[*] ${line}`;
      if (line.startsWith('Eagle\'s Claw')) return `[**] ${line}`;
      return line;
    });
    const char = new Character(lines, filePath);
    char.ParseCharacter();
    const rep = getCharacterRep(char);
    rep.docId = 'azim_sheet_preferred_markers_test';
    setCharacterRep(rep);

    const elements = new Map<string, any>();
    const weaponSelect = createMockElement('weaponSelect', 'select');
    const offHandSelect = createMockElement('offHandSelect', 'select');
    const weaponCombinedStats = createMockElement('weaponCombinedStats', 'span');
    const offHandRow = createMockElement('offHandRow', 'div');
    const offHandStats = createMockElement('offHandStats', 'span');
    const twfToggleRow = createMockElement('twfToggleRow', 'div');
    const attacksOfOpportunity = createMockElement('attacksOfOpportunity', 'span');

    [
      weaponSelect,
      offHandSelect,
      weaponCombinedStats,
      offHandRow,
      offHandStats,
      twfToggleRow,
      attacksOfOpportunity
    ].forEach(e => elements.set(e.id, e));

    (global as any).document = {
      getElementById: (id: string) => elements.get(id) ?? null,
      createElement: (tag: string) => createMockElement('', tag),
      body: { contains: () => true }
    };

    try {
      populateWeaponDropdown();
      const chosenMain = rep.weapons[parseInt(weaponSelect.value, 10)];
      const chosenOff = rep.weapons[parseInt(offHandSelect.value, 10)];
      expect(chosenMain.name).toContain('Ancestral Great Scimitar');
      expect(chosenMain.isPreferred).toBe(true);
      expect(chosenOff.name).toBe('Eagle\'s Claw');
      expect(chosenOff.isPreferredOffHand).toBe(true);
    } finally {
      delete (global as any).document;
    }
  });
});

