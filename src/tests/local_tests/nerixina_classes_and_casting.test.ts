import * as fs from 'fs';
import * as path from 'path';
import { Character, CharacterError } from '../../server/character/character';
import { getCharacterRep } from '../../server/character/character_rep';
import { AddStatusToCharacter, GetCharacterByDocId, GetCharacterRepByDocId, OnLongRest, OnUseAction } from '../../server/character/character_manipulation';
import { ParsePreparedSpellsStructure } from '../../server/character/parsers/doc_parser';
import { ExtractAndValidateSpell, GetSpellData } from '../../server/character/spells';

function buildNerixinaPhase1Lines(): string[] {
  return [
    'Nerixina Amalahr',
    '(Gray Elf Wizard 5/Master Specialist 3/Mage of the Arcane Order 5)',
    'Hp: 66/66; Speed: 30 ft.',
    'Attack: +5 Dagger (1d4/19-20)',
    'Str: 10 (0)',
    'Dex: 18 (+4)',
    'Con: 15 (+2)',
    'Int: 24 (+7)',
    'Wis: 16 (+3)',
    'Cha: 12 (+1)',
    'Statuses:',
    'Feats:',
    'Improved Initiative',
    'Skill Focus (Spellcraft)',
    'Spell Focus (Conjuration)',
    'Greater Spell Focus (Conjuration)',
    'Spell Focus (Transmutation)',
    'Extend Spell',
    'Special Abilities:',
    'Generalist Wizardry,',
    'Immediate Magic (Conjuration),',
    'Focused Specialist (Conjuration),',
    'Scribe Scroll.',
    'Racial Traits:',
    'Immunity to sleep,',
    'Low-light vision.',
    'Bonus Abilities:',
    'Alertness (with familiar on board),',
    'Obtain Familiar, +4 familiar on Listen and Spot (Lemming),',
    'Empathic Link (Brin),',
    'Natural Link (Brin),',
    '+1 Skill Point (Quest Reward, used).',
    'Skills:',
    'Concentration (Con): 16',
    'Knowledge (Arcana) (Int): 16',
    'Spellcraft (Int): 16',
    'Battle Gear:',
    'Headband of Intellect +4',
    'Gloves of Dexterity +2',
    'Amulet of Natural Armor +2',
    'Ring of Protection +1',
    'Dagger (1d4/19-20)',
    'Prepared Spells:',
    'Wizard',
    'level 1',
    'Shield',
    'level 1 - conjuration',
    'Grease',
    'Sheet Settings:',
    'Party: TeamD20_T&E'
  ];
}

describe('Vector 1B Phase 1 — Master Specialist, Mage of the Arcane Order, Focused Specialist & Abrupt Jaunt', () => {
  const TEMP_DIR = path.join(__dirname, 'test_character_sheets', 'temp');
  let tempSheetPath: string;

  beforeEach(() => {
    if (!fs.existsSync(TEMP_DIR)) {
      fs.mkdirSync(TEMP_DIR, { recursive: true });
    }
    tempSheetPath = path.join(TEMP_DIR, `temp_neri_p1_${Date.now()}_${Math.random().toString(36).slice(2, 6)}.txt`);
    fs.writeFileSync(tempSheetPath, buildNerixinaPhase1Lines().join('\n'), 'utf8');
  });

  afterEach(() => {
    if (fs.existsSync(tempSheetPath)) {
      fs.unlinkSync(tempSheetPath);
    }
  });

  test('1. Parses Gray Elf Wizard 5 / Master Specialist 3 / Mage of the Arcane Order 5 with exact BAB, saves, CL 13, and zero warnings', () => {
    const rep = GetCharacterRepByDocId(tempSheetPath);
    expect(rep instanceof CharacterError).toBe(false);
    if (rep instanceof CharacterError) return;

    expect(rep.parseSuccess).toBe(true);
    expect(rep.parseErrors).toEqual([]);
    expect(rep.parseWarnings).toEqual([]);
    expect(rep.race).toBe('Elf');
    expect(rep.classes).toEqual([
      { name: 'Wizard', level: 5 },
      { name: 'Master Specialist', level: 3 },
      { name: 'Mage of the Arcane Order', level: 5 }
    ]);

    // BAB: Wizard 5 (+2) + Master Specialist 3 (+1) + MotAO 5 (+2) = +5
    expect(rep.meleeTouchAttack.bonus).toBe(5); // +5 BAB + 0 Str
    expect(rep.rangedTouchAttack.bonus).toBe(10); // +5 BAB + 5 Dex (18+2 Gloves)
    // Saves (without Robe/Passionate yet): Fort 3+2=5, Ref 3+5=8, Will 11+3=14
    expect(rep.saves.Fort.bonus).toBe(5);
    expect(rep.saves.Ref.bonus).toBe(8);
    expect(rep.saves.Will.bonus).toBe(14);
    // Init: +5 Dex (18+2 Gloves) + 4 Improved Initiative = +9
    expect(rep.initBonus.bonus).toBe(9);
    // AC: 10 + 5 Dex + 2 Nat Armor + 1 Deflection = 18
    expect(rep.ac.bonus).toBe(18);
    expect(rep.ac.touch.bonus).toBe(16);
    expect(rep.ac.flatFooted.bonus).toBe(13);

    // Wizard SpellCasting: CL 13 (5 + 3 + 5), Focused Specialist (Conjuration)
    const wizardData = rep.spellCasting.classSpellCastingData.find((c: any) => c.className === 'Wizard');
    expect(wizardData).toBeDefined();
    expect(wizardData.level).toBe(13);
    expect(wizardData.subtitle).toBe('Focused Specialist: Conjuration');
    expect(wizardData.facets?.specialistSchool).toBe('Conjuration');
    // Int 28 (+9): Base Wizard 13 [4,4,4,4,4,3,2,1] + Int bonus [0,3,2,2,2,2,1,1] - 1 general = [3,6,5,5,5,4,2,1]
    expect(wizardData.spellSlots.slice(0, 8)).toEqual([3, 6, 5, 5, 5, 4, 2, 1]);
    expect(wizardData.bonusSlots?.conjuration?.slice(0, 8)).toEqual([3, 3, 3, 3, 3, 3, 3, 3]);

    // Class features & bonus abilities present in Special
    const char = GetCharacterByDocId(tempSheetPath) as Character;
    const specialStatuses = char.Special.list.map(s => s.status);
    expect(specialStatuses).toContain('Expanded Spellbook');
    expect(specialStatuses).toContain('Spellpool II');
    expect(specialStatuses).toContain('Alertness (Familiar)');
    expect(specialStatuses).toContain('Obtain Familiar');
  });

  test('2. Immediate Magic (Conjuration) registers Abrupt Jaunt (9/day at Int 28), tracks usage, and resets on Long Rest', () => {
    const rep = GetCharacterRepByDocId(tempSheetPath);
    expect(rep instanceof CharacterError).toBe(false);
    if (rep instanceof CharacterError) return;

    expect(rep.actions).toContain('Abrupt Jaunt');
    const meta = rep.actionsMetadata['Abrupt Jaunt'];
    expect(meta).toBeDefined();
    expect(meta.actionType).toBe('immediate');
    expect(meta.maxUses).toBe(9);
    expect(meta.usesRemaining).toBe(9);

    const afterUse = OnUseAction(tempSheetPath, 'Abrupt Jaunt');
    expect(afterUse instanceof CharacterError).toBe(false);
    if (afterUse instanceof CharacterError) return;
    expect(afterUse.actionsMetadata['Abrupt Jaunt'].usesRemaining).toBe(8);

    const afterRest = OnLongRest(tempSheetPath);
    expect(afterRest instanceof CharacterError).toBe(false);
    if (afterRest instanceof CharacterError) return;
    expect(afterRest.actionsMetadata['Abrupt Jaunt'].usesRemaining).toBe(9);
  });

  test('3. Specialist prepared slot headers (level N - conjuration) parse and validate school matching', () => {
    const parsed = ParsePreparedSpellsStructure(
      [
        { text: 'Wizard', isStrikeThrough: false },
        { text: 'level 1', isStrikeThrough: false },
        { text: 'Shield', isStrikeThrough: false },
        { text: 'level 1 - conjuration', isStrikeThrough: false },
        { text: 'Grease', isStrikeThrough: false },
        { text: 'Shield', isStrikeThrough: false }
      ],
      [],
      (cls, lvl, lvlName, text, doms) => ExtractAndValidateSpell(cls, lvl, lvlName, text, doms).isValid
    );

    expect(parsed['Wizard']['1'][0]).toMatchObject({ spellName: 'Shield', isValid: true });
    expect(parsed['Wizard']['1 - conjuration'][0]).toMatchObject({ spellName: 'Grease', isValid: true });
    expect(parsed['Wizard']['1 - conjuration'][1]).toMatchObject({ spellName: 'Shield', isValid: false });
  });

  test('4. Parse-order independence: reversed booking order yields identical CharacterRep', () => {
    const lines = buildNerixinaPhase1Lines();
    const canonical = new Character(lines);
    const stepNames = canonical.getBookingSteps().map(s => s.name);
    canonical.ParseCharacter();

    const reversed = new Character(lines);
    reversed.ParseCharacter([...stepNames].reverse());

    expect(getCharacterRep(reversed)).toEqual(getCharacterRep(canonical));
  });

  test('5. Phase 2 Feats & Flaws: Cooperative/Sculpt Spell, Metamagic School Focus (3/day), Cloudy Conjuration, Dragonhunter, Noncombatant, Passionate & Banned Schools', () => {
    const p2Lines = [
      ...buildNerixinaPhase1Lines().map(line => {
        if (line === 'Extend Spell') {
          return [
            'Extend Spell',
            'Cooperative Spell',
            'Sculpt Spell',
            'Cloudy Conjuration',
            'Metamagic School Focus (Conjuration)',
            'Dragon Hunter',
            'Dragonfoe',
            'Point Blank Shot'
          ].join('\n');
        }
        return line;
      }),
      'Flaws, Traits, Quirks:',
      'Banned Schools (Enhancement, Evocation, Necromancy),',
      'Noncombatant (-2 on melee rolls),',
      'Passionate (+1 Fort, -1 Will).'
    ];
    fs.writeFileSync(tempSheetPath, p2Lines.join('\n'), 'utf8');

    const rep = GetCharacterRepByDocId(tempSheetPath);
    expect(rep instanceof CharacterError).toBe(false);
    if (rep instanceof CharacterError) return;

    expect(rep.parseSuccess).toBe(true);
    expect(rep.parseErrors).toEqual([]);
    expect(rep.parseWarnings).toEqual([]);

    // Passionate (+1 Fort, -1 Will): Fort 3+2+1=6, Ref 3+5=8, Will 11+3-1=13
    expect(rep.saves.Fort.bonus).toBe(6);
    expect(rep.saves.Ref.bonus).toBe(8);
    expect(rep.saves.Will.bonus).toBe(13);

    // Noncombatant (-2 melee attack only): Dagger melee +5 BAB + 0 Str - 2 = +3; Ranged Touch stays +10
    const dagger = rep.weapons.find((w: any) => w.name === 'Dagger');
    expect(dagger).toBeDefined();
    expect(dagger.attackBonus.bonus).toBe(3);
    expect(rep.meleeTouchAttack.bonus).toBe(3);
    expect(rep.rangedTouchAttack.bonus).toBe(10);

    // Metamagic feats: Extended (+1), Cooperative (+0), Sculpted (+1)
    const metaTags = rep.spellCasting.availableMetamagic.map((m: any) => m.tag);
    expect(metaTags).toEqual(expect.arrayContaining(['Cooperative', 'Extended', 'Sculpted']));
    expect(ExtractAndValidateSpell('Wizard', 1, '1', '[Cooperative] Grease', []).isValid).toBe(true);
    expect(ExtractAndValidateSpell('Wizard', 2, '2', '[Sculpted] Grease', []).isValid).toBe(true);
    expect(ExtractAndValidateSpell('Wizard', 1, '1', '[Sculpted] Grease', []).isValid).toBe(false);

    // Banned Schools facet normalized on Wizard
    const wizardData = rep.spellCasting.classSpellCastingData.find((c: any) => c.className === 'Wizard');
    expect(wizardData.facets?.bannedSchools).toEqual(['Enchantment', 'Evocation', 'Necromancy']);

    // Metamagic School Focus (3/day) tracked action + Long Rest
    expect(rep.actions).toContain('Metamagic School Focus');
    expect(rep.actionsMetadata['Metamagic School Focus'].maxUses).toBe(3);
    expect(rep.actionsMetadata['Metamagic School Focus'].usesRemaining).toBe(3);

    const afterUse = OnUseAction(tempSheetPath, 'Metamagic School Focus');
    expect(afterUse instanceof CharacterError).toBe(false);
    if (afterUse instanceof CharacterError) return;
    expect(afterUse.actionsMetadata['Metamagic School Focus'].usesRemaining).toBe(2);

    const afterRest = OnLongRest(tempSheetPath);
    expect(afterRest instanceof CharacterError).toBe(false);
    if (afterRest instanceof CharacterError) return;
    expect(afterRest.actionsMetadata['Metamagic School Focus'].usesRemaining).toBe(3);
  });

  test('6. Phase 3 Weapons & Gear: Elvencraft Longbow (+13 / 1d8+1), Greater Bracers of Archery, Robe of Greater Resistance +2 overriding Cloak +1, Boots of Long Stepping (3/day), Pearl of Power (1/day)', () => {
    const p3Lines = [
      ...buildNerixinaPhase1Lines().map(line => {
        if (line === 'Dagger (1d4/19-20)') {
          return [
            'Dagger (1d4/19-20)',
            'Masterwork Composite Elvencraft Longbow',
            'Bracers of Archery Greater',
            'Cloak of Resistance +1',
            'Robe of Greater Resistance (Abj.) +2',
            'Boots of Long Stepping',
            'Magic Pearl of Power (1st level)',
            'Quiver of Ehlonna',
            'Behir Horn (vibrates 1 mile from dragon)',
            'Dargidin\'s Sphere',
            'Blessed Bandage',
            'Flame arrow (oil)',
            'Hellhound Sulfur',
            'Pearl with a Red Spider on it',
            'Arrows (64)'
          ].join('\n');
        }
        return line;
      }),
      'Flaws, Traits, Quirks:',
      'Noncombatant (-2 on melee rolls),',
      'Passionate (+1 Fort, -1 Will).'
    ];
    fs.writeFileSync(tempSheetPath, p3Lines.join('\n'), 'utf8');

    const rep = GetCharacterRepByDocId(tempSheetPath);
    expect(rep instanceof CharacterError).toBe(false);
    if (rep instanceof CharacterError) return;

    expect(rep.parseSuccess).toBe(true);
    expect(rep.parseErrors).toEqual([]);
    expect(rep.parseWarnings).toEqual([]);

    // Robe of Greater Resistance +2 overrides Cloak of Resistance +1 (non-stacking Resistance):
    // Fort: 3 base + 2 Con + 2 Res + 1 Passionate = +8
    // Ref:  3 base + 5 Dex + 2 Res = +10
    // Will: 11 base + 3 Wis + 2 Res - 1 Passionate = +15
    expect(rep.saves.Fort.bonus).toBe(8);
    expect(rep.saves.Ref.bonus).toBe(10);
    expect(rep.saves.Will.bonus).toBe(15);

    // Masterwork Composite Elvencraft Longbow + Bracers of Archery Greater (by the book):
    // Attack: +5 BAB + 5 Dex + 1 Masterwork + 2 Competence = +13
    // Damage: 1d8 + 1 Competence (Str 10 = +0)
    const bow = rep.weapons.find((w: any) => w.name.includes('Elvencraft Longbow'));
    expect(bow).toBeDefined();
    expect(bow.attackBonus.bonus).toBe(13);
    expect(bow.dmgValue).toBe('1d8 + 1');

    // Dagger gets Noncombatant (-2) and NOT Greater Bracers of Archery: +5 BAB + 0 Str - 2 = +3
    const dagger = rep.weapons.find((w: any) => w.name === 'Dagger');
    expect(dagger).toBeDefined();
    expect(dagger.attackBonus.bonus).toBe(3);

    // Tracked item actions: Boots of Long Stepping (3/day) & Pearl of Power (1/day)
    expect(rep.actions).toContain('Boots of Long Stepping');
    expect(rep.actionsMetadata['Boots of Long Stepping'].maxUses).toBe(3);
    expect(rep.actionsMetadata['Boots of Long Stepping'].usesRemaining).toBe(3);
    expect(rep.actions).toContain('Pearl of Power');
    expect(rep.actionsMetadata['Pearl of Power'].maxUses).toBe(1);
    expect(rep.actionsMetadata['Pearl of Power'].usesRemaining).toBe(1);

    const afterBoots = OnUseAction(tempSheetPath, 'Boots of Long Stepping');
    expect(afterBoots instanceof CharacterError).toBe(false);
    if (afterBoots instanceof CharacterError) return;
    expect(afterBoots.actionsMetadata['Boots of Long Stepping'].usesRemaining).toBe(2);

    const afterPearl = OnUseAction(tempSheetPath, 'Pearl of Power');
    expect(afterPearl instanceof CharacterError).toBe(false);
    if (afterPearl instanceof CharacterError) return;
    expect(afterPearl.actionsMetadata['Pearl of Power'].usesRemaining).toBe(0);

    const afterRest = OnLongRest(tempSheetPath);
    expect(afterRest instanceof CharacterError).toBe(false);
    if (afterRest instanceof CharacterError) return;
    expect(afterRest.actionsMetadata['Boots of Long Stepping'].usesRemaining).toBe(3);
    expect(afterRest.actionsMetadata['Pearl of Power'].usesRemaining).toBe(1);
  });

  test('7. Phase 4 Spellbook: All 58 Spell Compendium / PHB II spells resolve, Mage Armor Greater (+6 AC), Nerveskitter (+5 Init), and School Save DCs', () => {
    const spellsByLevel: Array<[number, string]> = [
      [0, 'Caltrops'], [0, 'Silent Portal'], [0, 'Amanuensis'], [0, 'Launch Bolt'],
      [0, 'Launch Item'], [0, 'Repair Minor Damage'], [0, 'Stick'],
      [1, 'Orb of Acid, Lesser'], [1, 'Seething Eyebane'], [1, 'Wall of Smoke'], [1, 'Blockade'],
      [1, 'Corrosive Grasp'], [1, 'Benign Transposition'], [1, 'True Casting'], [1, 'Nerveskitter'],
      [1, 'Familiar Pocket'],
      [2, 'Cloud of Bewilderment'], [2, 'Cloud of Knives'], [2, 'Baleful Transposition'],
      [2, 'Ashstar'], [2, 'Acid Arrow'], [2, 'Heroics'],
      [3, 'Anticipate Teleportation'], [3, 'Bands of Steel'], [3, 'Corpse Candle'],
      [3, 'Dimension Step'], [3, 'Mage Armor, Greater'], [3, 'Mestil\'s Acid Breath'],
      [3, 'Melf\'s Unicorn Arrow'], [3, 'Alter Fortune'],
      [4, 'Solid Fog'], [4, 'Dimension Door'], [4, 'Black Tentacles'], [4, 'Bloodstar'],
      [4, 'Wall of Sand'], [4, 'Assay Spell Resistance'], [4, 'Celerity'],
      [5, 'Wall of Good'], [5, 'Cloudkill'], [5, 'Teleport'], [5, 'Wall of Stone'],
      [5, 'Evacuation Rune'], [5, 'Telepathic Bond'], [5, 'Contact Other Plane'],
      [5, 'Friend to Foe'], [5, 'Shadow Evocation'], [5, 'Overland Flight'],
      [5, 'Transmute Rock to Mud'],
      [6, 'Antimagic Field'], [6, 'Dispel Magic, Greater'], [6, 'True Seeing'],
      [6, 'Tunnel Swallow'], [6, 'Freezing Fog'], [6, 'Acid Fog'], [6, 'Disintegrate'],
      [7, 'Choking Cobwebs'], [7, 'Stun Ray'], [7, 'Reverse Gravity']
    ];

    for (const [lvl, name] of spellsByLevel) {
      expect(GetSpellData(name)).not.toBeNull();
      const validation = ExtractAndValidateSpell('Wizard', lvl, String(lvl), name, []);
      expect(validation.isValid).toBe(true);
      expect(validation.extractedName).toBe(name);
    }

    // Active buffs: Mage Armor, Greater (+6 Armor AC => 18 + 6 = 24) and Nerveskitter (+5 Init => 9 + 5 = 14)
    const afterArmor = AddStatusToCharacter(tempSheetPath, 'Mage Armor, Greater', 780);
    expect(afterArmor instanceof CharacterError).toBe(false);
    if (afterArmor instanceof CharacterError) return;
    expect(afterArmor.ac.bonus).toBe(24);
    expect(afterArmor.ac.touch.bonus).toBe(16);

    const afterNerve = AddStatusToCharacter(tempSheetPath, 'Nerveskitter', 1);
    expect(afterNerve instanceof CharacterError).toBe(false);
    if (afterNerve instanceof CharacterError) return;
    expect(afterNerve.initBonus.bonus).toBe(14);

    // Conjuration Save DC (10 + 1 + 9 Int + 1 SF + 1 GSF = 22 for Grease)
    const wizardData = afterNerve.spellCasting.classSpellCastingData.find((c: any) => c.className === 'Wizard');
    const greaseSlot = wizardData.preparedSpells['1 - conjuration']?.[0];
    expect(greaseSlot).toBeDefined();
    expect(greaseSlot.saveDc).toBe(22);
  });
});
